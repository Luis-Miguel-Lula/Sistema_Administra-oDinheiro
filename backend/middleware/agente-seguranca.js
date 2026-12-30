// =========================================================
// Leon$ — Agente de Segurança (runtime)
// Camada ativa de proteção contra vazamentos e varreduras:
//   1. bloqueia métodos, caminhos e agentes típicos de ataque
//      antes de chegar às rotas ou aos arquivos estáticos;
//   2. impede que segredos de ambiente ou campos sensíveis
//      apareçam em respostas JSON/texto mesmo por erro futuro
//      em alguma rota;
//   3. registra eventos de segurança sem gravar valores sensíveis.
// =========================================================

const METODOS_PERMITIDOS = new Set([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);

const AGENTES_SUSPEITOS =
  /(?:sqlmap|nikto|nmap|masscan|zmap|dirbuster|gobuster|ffuf|wpscan|nuclei|acunetix|nessus|openvas|havij|zgrab|whatweb|hydra|metasploit|arachni|w3af|skipfish)/i;

const DIRETORIOS_INTERNOS =
  /(?:^|\/)(?:backend|migrations|scripts|test|tests-e2e|docs|node_modules)(?:\/|$)/i;

const EXTENSOES_SENSIVEIS =
  /\.(?:env|sql|bak|old|orig|swp|swo|tmp|log|ini|conf|config|pem|key|p12|pfx|zip|tar|gz|tgz|rar|7z|map)$/i;

const PADROES_CAMINHO_BLOQUEADOS = [
  // Arquivos e diretórios ocultos (.env, .git, .svn, .hg etc.).
  /(?:^|\/)\.(?!well-known(?:\/|$))[^/]*(?:\/|$)/i,
  // Painéis, scripts e arquivos comuns de varredura.
  /(?:^|\/)(?:wp-admin|wp-login\.php|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|pma|adminer|myadmin|phpinfo\.php|cgi-bin|server-status|actuator|manager\/html)(?:\/|$)/i,
  /(?:^|\/)(?:database\.sql|dump\.sql|backup\.sql|backup\.zip|backup\.tar|backup\.gz|package\.json|package-lock\.json|composer\.json|composer\.lock|docker-compose\.ya?ml|Dockerfile)(?:\/|$)/i,
  /(?:^|\/)vendor\/(?:phpunit|autoload\.php)/i,
  DIRETORIOS_INTERNOS,
  EXTENSOES_SENSIVEIS,
];

const PADROES_ATAQUE_NA_URL =
  /(?:union\s+(?:all\s+)?select|information_schema|sleep\s*\(|benchmark\s*\(|load_file\s*\(|into\s+outfile|<\s*script\b|javascript\s*:|on(?:error|load)\s*=|\b(?:drop|truncate)\s+(?:table|database)\b|;\s*(?:delete|update|insert)\s+)/i;

const PALAVRAS_CHAVE_SENSIVEIS =
  /(?:senha|password|passwd|secret|segredo|token|apikey|authorization|cookie|credential|privatekey|jwt)/;

const VARIAVEIS_SEGREDAS = [
  "JWT_SECRET",
  "TOTP_ENCRYPTION_KEY",
  "DB_PASSWORD",
  "RESEND_API_KEY",
  "NEWSDATA_API_KEY",
  "ALERT_WEBHOOK_URL",
  "MYSQL_ROOT_PASSWORD",
  "MYSQLPASSWORD",
  "MYSQL_PASSWORD",
  "SESSION_SECRET",
  "APP_SECRET",
];

const PADRAO_NOME_SEGREDO =
  /(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|APIKEY|PRIVATE_KEY|DATABASE_URL|DB_URL|CREDENTIAL|WEBHOOK_URL|(?:^|_)KEY(?:_|$))/i;

let totalEventos = 0;

function registrarEvento(req, evento, detalhe) {
  totalEventos += 1;

  const limparCampo = (valor, limite) =>
    redigirSegredos(String(valor).replace(/[\r\n\t]+/g, " ")).slice(0, limite);

  const rota = limparCampo((req && req.path) || "/", 160);
  const sufixo = detalhe ? ` detalhe=${limparCampo(detalhe, 120)}` : "";

  console.warn(
    `[agente-seguranca] evento=${evento} metodo=${req && req.method ? req.method : "?"} rota=${rota}${sufixo}`,
  );
}

function chaveSensivel(chave) {
  if (typeof chave !== "string" || !chave.trim()) {
    return false;
  }

  const normalizada = chave
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  return PALAVRAS_CHAVE_SENSIVEIS.test(normalizada);
}

function obterSegredosAmbiente() {
  const segredos = new Set();

  for (const nome of VARIAVEIS_SEGREDAS) {
    const valor = process.env[nome];
    if (typeof valor === "string" && valor.trim().length >= 8) {
      segredos.add(valor.trim());
    }
  }

  for (const [nome, valor] of Object.entries(process.env)) {
    if (
      PADRAO_NOME_SEGREDO.test(nome) &&
      typeof valor === "string" &&
      valor.trim().length >= 8
    ) {
      segredos.add(valor.trim());
    }
  }

  return Array.from(segredos);
}

function contemSegredo(texto, segredos) {
  if (typeof texto !== "string" || !texto) {
    return false;
  }

  return segredos.some((segredo) => texto.includes(segredo));
}

function redigirTexto(texto, segredos) {
  let resultado = texto;

  for (const segredo of segredos) {
    if (resultado.includes(segredo)) {
      resultado = resultado
        .split(segredo)
        .join("[conteúdo sensível removido]");
    }
  }

  return resultado;
}

function redigirSegredos(texto) {
  if (typeof texto !== "string" || !texto) {
    return texto;
  }

  return redigirTexto(texto, obterSegredosAmbiente());
}

function limparDados(dados, segredos, estado, pilha) {
  if (typeof dados === "string") {
    if (contemSegredo(dados, segredos)) {
      estado.valorRedigido = true;
      return redigirTexto(dados, segredos);
    }
    return dados;
  }

  if (
    dados === null ||
    dados === undefined ||
    typeof dados === "number" ||
    typeof dados === "boolean" ||
    typeof dados === "bigint"
  ) {
    return dados;
  }

  if (dados instanceof Date || Buffer.isBuffer(dados)) {
    return dados;
  }

  if (typeof dados !== "object") {
    return dados;
  }

  if (pilha.has(dados)) {
    return null;
  }

  pilha.add(dados);

  try {
    if (Array.isArray(dados)) {
      return dados.map((item) => limparDados(item, segredos, estado, pilha));
    }

    const limpo = {};

    for (const chave of Object.keys(dados)) {
      if (chaveSensivel(chave)) {
        estado.campoRemovido = true;
        estado.campos.push(chave);
        continue;
      }

      limpo[chave] = limparDados(dados[chave], segredos, estado, pilha);
    }

    return limpo;
  } finally {
    pilha.delete(dados);
  }
}

function responderErroSeguro(req, res, evento) {
  registrarEvento(req, evento);

  if (res.headersSent) {
    try {
      res.end();
    } catch (erro) {
      // Conexão já encerrada.
    }
    return res;
  }

  return res.status(500).json({
    erro: "Erro interno do servidor.",
  });
}

function aplicarGuardaDeRespostas(req, res) {
  if (!res || res.__agenteSegurancaAplicado) {
    return;
  }

  res.__agenteSegurancaAplicado = true;

  const jsonOriginal = res.json;
  const sendOriginal = res.send;

  res.json = function jsonProtegido(dados) {
    try {
      const segredos = obterSegredosAmbiente();
      const estado = { campoRemovido: false, valorRedigido: false, campos: [] };
      const limpo = limparDados(dados, segredos, estado, new WeakSet());

      if (estado.campoRemovido || estado.valorRedigido) {
        registrarEvento(
          req,
          "resposta_redigida",
          estado.campos.length > 0
            ? `campos=${estado.campos.join(",")}`
            : "valor-secreto",
        );
      }

      return jsonOriginal.call(this, limpo);
    } catch (erro) {
      return responderErroSeguro(req, this, "falha-guarda-resposta");
    }
  };

  res.send = function sendProtegido(corpo) {
    try {
      const segredos = obterSegredosAmbiente();

      if (typeof corpo === "string" && contemSegredo(corpo, segredos)) {
        return responderErroSeguro(req, this, "vazamento_bloqueado");
      }

      if (Buffer.isBuffer(corpo) && segredos.length > 0) {
        const texto = corpo.toString("utf8");
        if (contemSegredo(texto, segredos)) {
          return responderErroSeguro(req, this, "vazamento_bloqueado");
        }
      }

      return sendOriginal.call(this, corpo);
    } catch (erro) {
      return responderErroSeguro(req, this, "falha-guarda-resposta");
    }
  };
}

function decodificarCaminho(caminho) {
  let atual = caminho;

  // Duas decodificações cobrem tentativas de dupla codificação (%252e).
  for (let i = 0; i < 2; i += 1) {
    const decodificado = decodeURIComponent(atual);
    if (decodificado === atual) {
      break;
    }
    atual = decodificado;
  }

  return atual;
}

function agenteSeguranca(req, res, next) {
  aplicarGuardaDeRespostas(req, res);

  if (!METODOS_PERMITIDOS.has(req.method)) {
    registrarEvento(req, "metodo_bloqueado");
    res.setHeader("Allow", Array.from(METODOS_PERMITIDOS).join(", "));
    return res.status(405).json({
      erro: "Método não permitido.",
    });
  }

  const urlOriginal = String(req.originalUrl || req.url || "/");
  const caminhoBruto = urlOriginal.split("?")[0];

  let caminhoDecodificado;

  try {
    caminhoDecodificado = decodificarCaminho(caminhoBruto);
  } catch (erro) {
    registrarEvento(req, "url_malformada");
    return res.status(400).json({
      erro: "Requisição inválida.",
    });
  }

  if (
    caminhoDecodificado.includes("\0") ||
    caminhoDecodificado.includes("\\") ||
    /(?:^|\/)\.\.(?:\/|$)/.test(caminhoDecodificado)
  ) {
    registrarEvento(req, "traversal_bloqueado");
    return res.status(404).json({
      erro: "Rota não encontrada.",
    });
  }

  for (const padrao of PADROES_CAMINHO_BLOQUEADOS) {
    if (padrao.test(caminhoDecodificado)) {
      registrarEvento(req, "varredura_bloqueada");
      return res.status(404).json({
        erro: "Rota não encontrada.",
      });
    }
  }

  const userAgent = String(req.get("user-agent") || "");

  if (AGENTES_SUSPEITOS.test(userAgent)) {
    registrarEvento(req, "agente_suspeito");
    return res.status(403).json({
      erro: "Acesso não permitido.",
    });
  }

  let urlDecodificada = urlOriginal;

  try {
    urlDecodificada = decodeURIComponent(urlOriginal);
  } catch (erro) {
    urlDecodificada = caminhoDecodificado;
  }

  if (PADROES_ATAQUE_NA_URL.test(urlDecodificada)) {
    registrarEvento(req, "assinatura_ataque");
    return res.status(403).json({
      erro: "Acesso não permitido.",
    });
  }

  return next();
}

function obterEstatisticasAgente() {
  return { totalEventos };
}

module.exports = {
  agenteSeguranca,
  limparDados,
  obterEstatisticasAgente,
  obterSegredosAmbiente,
  redigirSegredos,
};
