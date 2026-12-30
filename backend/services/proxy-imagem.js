// Proxy de imagens de noticias.
// Objetivo: o navegador do usuario nunca conecta diretamente ao servidor de
// imagens de terceiros (nao expoe o IP do usuario). Tambem bloqueia SSRF:
// apenas http(s), portas padrao, DNS publico, sem IPs privados/reservados,
// redirecionamentos revalidados, limite de tamanho e content-type de imagem.

const dns = require("dns");
const http = require("http");
const https = require("https");
const net = require("net");

const LIMITE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 6000;
const MAX_REDIRECIONAMENTOS = 2;
const TIPOS_PERMITIDOS = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
]);

function ipv4Privado(ip) {
  const partes = String(ip).split(".").map(Number);

  if (partes.length !== 4 || partes.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }

  const [a, b, c] = partes;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function normalizarHost(hostname) {
  return String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

// Expande um IPv6 (inclusive com IPv4 embutido) em 8 grupos de 16 bits.
// Retorna null quando o formato nao e reconhecido.
function expandirIpv6(ip) {
  let texto = normalizarHost(String(ip || "").split("%")[0]);

  if (!texto) {
    return null;
  }

  const ultimoDoisPontos = texto.lastIndexOf(":");
  const caudaBruta = ultimoDoisPontos >= 0 ? texto.slice(ultimoDoisPontos + 1) : "";

  if (caudaBruta.includes(".")) {
    const partesIpv4 = caudaBruta.split(".").map(Number);

    if (
      partesIpv4.length !== 4 ||
      partesIpv4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
    ) {
      return null;
    }

    const hexA = ((partesIpv4[0] << 8) | partesIpv4[1]).toString(16);
    const hexB = ((partesIpv4[2] << 8) | partesIpv4[3]).toString(16);
    texto = `${texto.slice(0, ultimoDoisPontos + 1)}${hexA}:${hexB}`;
  }

  const pedacos = texto.split("::");

  if (pedacos.length > 2) {
    return null;
  }

  const cabeca = pedacos[0] ? pedacos[0].split(":") : [];
  const cauda =
    pedacos.length === 2 && pedacos[1] ? pedacos[1].split(":") : [];
  const total = cabeca.length + cauda.length;

  if (pedacos.length === 1 ? total !== 8 : total >= 8) {
    return null;
  }

  const gruposTexto =
    pedacos.length === 2
      ? [...cabeca, ...new Array(8 - total).fill("0"), ...cauda]
      : cabeca;

  if (gruposTexto.length !== 8) {
    return null;
  }

  const grupos = gruposTexto.map((grupo) => {
    if (!/^[0-9a-f]{1,4}$/.test(grupo)) {
      return NaN;
    }
    return parseInt(grupo, 16);
  });

  return grupos.some((n) => !Number.isFinite(n)) ? null : grupos;
}

function ipv4EmbutidoPrivado(grupoAlto, grupoBaixo) {
  const ipv4 = [
    (grupoAlto >> 8) & 0xff,
    grupoAlto & 0xff,
    (grupoBaixo >> 8) & 0xff,
    grupoBaixo & 0xff,
  ].join(".");

  return ipv4Privado(ipv4);
}

function ipv6Privado(ip) {
  const grupos = expandirIpv6(ip);

  if (!grupos) {
    return true;
  }

  const [g0, g1, g2, g3, g4, g5, g6, g7] = grupos;

  // :: (unspecified) e ::1 (loopback)
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0 &&
    g6 === 0 &&
    g7 <= 1
  ) {
    return true;
  }

  // IPv4 mapeado (::ffff:a.b.c.d), IPv4 compativel (::a.b.c.d) e IPv4
  // traduzido (::ffff:0:a.b.c.d): bloqueia enderecos privados e reservados.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0) {
    if (g4 === 0 && (g5 === 0 || g5 === 0xffff)) {
      return ipv4EmbutidoPrivado(g6, g7);
    }
    if (g4 === 0xffff && g5 === 0) {
      return ipv4EmbutidoPrivado(g6, g7);
    }
  }

  // Demais enderecos na faixa ::/96 sao reservados/obsoletos.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return true;
  }

  // NAT64 (64:ff9b::/96) e 6to4 (2002::/16): valida o IPv4 embutido.
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return ipv4EmbutidoPrivado(g6, g7);
  }
  if (g0 === 0x2002) {
    return ipv4EmbutidoPrivado(g1, g2);
  }

  // Teredo (2001::/32), benchmarking (2001:2::/48), documentacao
  // (2001:db8::/32) e discard (100::/64).
  if (g0 === 0x2001 && g1 === 0x0000) return true;
  if (g0 === 0x2001 && g1 === 0x0002 && g2 === 0) return true;
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;

  // fc00::/7 (unique local), fe80::/10 (link-local), fec0::/10 (site-local),
  // ff00::/8 (multicast).
  if ((g0 & 0xfe00) === 0xfc00) return true;
  if ((g0 & 0xffc0) === 0xfe80) return true;
  if ((g0 & 0xffc0) === 0xfec0) return true;
  if ((g0 & 0xff00) === 0xff00) return true;

  return false;
}

function ipPrivado(ip) {
  const texto = normalizarHost(ip);
  const versao = net.isIP(texto);
  if (versao === 4) return ipv4Privado(texto);
  if (versao === 6) return ipv6Privado(texto);
  return true;
}

function hostnameBloqueado(hostname) {
  const host = normalizarHost(hostname);

  return (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "metadata.google.internal"
  );
}

function validarUrlImagem(valor) {
  if (typeof valor !== "string" || !valor.trim() || valor.length > 2048) {
    return null;
  }

  try {
    const url = new URL(valor.trim());

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    if (url.port && !["80", "443"].includes(url.port)) {
      return null;
    }

    const host = normalizarHost(url.hostname);

    if (hostnameBloqueado(host)) {
      return null;
    }

    if (net.isIP(host) && ipPrivado(host)) {
      return null;
    }

    return url;
  } catch (erro) {
    return null;
  }
}

async function resolverEnderecoPublico(url, lookup = dns.promises.lookup) {
  const host = normalizarHost(url.hostname);

  if (net.isIP(host)) {
    return ipPrivado(host) ? null : { endereco: host, familia: net.isIP(host) };
  }

  let enderecos;
  try {
    enderecos = await lookup(host, { all: true, verbatim: true });
  } catch (erro) {
    return null;
  }

  if (!Array.isArray(enderecos) || enderecos.length === 0) {
    return null;
  }

  if (enderecos.some((item) => !item || ipPrivado(item.address))) {
    return null;
  }

  const escolhido = enderecos[0];

  return { endereco: escolhido.address, familia: escolhido.family };
}

function requisitarImagem(url, destino, redirecionamentosRestantes) {
  return new Promise((resolve, reject) => {
    const biblioteca = url.protocol === "https:" ? https : http;
    const opcoes = {
      protocol: url.protocol,
      hostname: normalizarHost(url.hostname),
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: "GET",
      headers: {
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
        "User-Agent": "Leon-ImageProxy/1.0",
      },
      timeout: TIMEOUT_MS,
      lookup: (hostname, opcoesLookup, callback) => {
        if (opcoesLookup && opcoesLookup.all) {
          callback(null, [{ address: destino.endereco, family: destino.familia }]);
          return;
        }
        callback(null, destino.endereco, destino.familia);
      },
    };

    const requisicao = biblioteca.request(opcoes, (resposta) => {
      const status = Number(resposta.statusCode) || 0;

      if ([301, 302, 303, 307, 308].includes(status)) {
        resposta.resume();

        if (redirecionamentosRestantes <= 0) {
          reject(new Error("Muitos redirecionamentos."));
          return;
        }

        const local = resposta.headers.location;
        if (!local) {
          reject(new Error("Redirecionamento sem destino."));
          return;
        }

        let proxima;
        try {
          proxima = validarUrlImagem(new URL(local, url).href);
        } catch (erro) {
          proxima = null;
        }

        if (!proxima) {
          reject(new Error("Redirecionamento nao permitido."));
          return;
        }

        resolverEnderecoPublico(proxima)
          .then((novoDestino) => {
            if (!novoDestino) {
              throw new Error("Destino do redirecionamento nao permitido.");
            }
            return requisitarImagem(
              proxima,
              novoDestino,
              redirecionamentosRestantes - 1,
            );
          })
          .then(resolve, reject);
        return;
      }

      if (status !== 200) {
        resposta.resume();
        reject(new Error(`Resposta HTTP ${status} da imagem.`));
        return;
      }

      const tipo = String(resposta.headers["content-type"] || "")
        .split(";")[0]
        .trim()
        .toLowerCase();

      if (!TIPOS_PERMITIDOS.has(tipo)) {
        resposta.resume();
        reject(new Error("Tipo de conteudo nao permitido."));
        return;
      }

      const tamanhoDeclarado = Number(resposta.headers["content-length"] || 0);
      if (tamanhoDeclarado > LIMITE_BYTES) {
        resposta.destroy();
        reject(new Error("Imagem acima do limite."));
        return;
      }

      const partes = [];
      let total = 0;

      resposta.on("data", (parte) => {
        total += parte.length;

        if (total > LIMITE_BYTES) {
          resposta.destroy();
          reject(new Error("Imagem acima do limite."));
          return;
        }

        partes.push(parte);
      });

      resposta.on("end", () => {
        if (total === 0) {
          reject(new Error("Imagem vazia."));
          return;
        }

        resolve({ buffer: Buffer.concat(partes), contentType: tipo });
      });

      resposta.on("error", reject);
    });

    requisicao.on("timeout", () => {
      requisicao.destroy(new Error("Tempo esgotado ao buscar imagem."));
    });
    requisicao.on("error", reject);
    requisicao.end();
  });
}

async function buscarImagemSegura(valorUrl, opcoes = {}) {
  const url = validarUrlImagem(valorUrl);

  if (!url) {
    throw new Error("URL de imagem invalida.");
  }

  const destino = await resolverEnderecoPublico(
    url,
    opcoes.lookup || dns.promises.lookup,
  );

  if (!destino) {
    throw new Error("Destino de imagem nao permitido.");
  }

  return requisitarImagem(url, destino, MAX_REDIRECIONAMENTOS);
}

module.exports = {
  LIMITE_BYTES,
  TIPOS_PERMITIDOS,
  ipPrivado,
  hostnameBloqueado,
  validarUrlImagem,
  resolverEnderecoPublico,
  buscarImagemSegura,
};
