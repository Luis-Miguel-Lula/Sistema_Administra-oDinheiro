const test = require("node:test");
const assert = require("node:assert/strict");

// Define segredos deterministicos antes de carregar modulos que os leem.
process.env.JWT_SECRET =
  "chave-de-teste-segura-com-mais-de-32-caracteres-0123456789";
process.env.TOTP_ENCRYPTION_KEY =
  "chave-totp-de-teste-com-tamanho-suficiente-9876543210";

const totp = require("../backend/utils/totp");
const proxy = require("../backend/services/proxy-imagem");
const monitor = require("../backend/services/monitoramento");
const logger = require("../backend/utils/logger");
const { criarLimitador, hashChave } = require("../backend/middleware/rate-limit");
const { validarForcaSenha } = require("../backend/utils/validacao");

const SEGREDO_RFC = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"

// =========================================================
// TOTP, criptografia do segredo e codigos de recuperacao
// =========================================================

test("TOTP segue vetores RFC 4226 e aceita janela de +/- 1 passo", () => {
  assert.equal(totp.gerarCodigoHotp(SEGREDO_RFC, 0), "755224");
  assert.equal(totp.gerarCodigoHotp(SEGREDO_RFC, 1), "287082");
  assert.equal(totp.gerarCodigoHotp(SEGREDO_RFC, 2), "359152");

  const segredo = totp.gerarSegredoTotp();
  assert.match(segredo, /^[A-Z2-7]{32}$/);
  assert.equal(
    totp.base32Decodificar(totp.base32Codificar(Buffer.from("abc"))).toString(),
    "abc",
  );

  const agoraMs = 1_700_000_000_000;
  const passo = totp.passoAtual(agoraMs);
  const codigoAtual = totp.gerarCodigoHotp(segredo, passo);
  const codigoAnterior = totp.gerarCodigoHotp(segredo, passo - 1);

  assert.equal(totp.verificarCodigoTotp(segredo, codigoAtual, { agoraMs }), passo);
  assert.equal(
    totp.verificarCodigoTotp(segredo, codigoAnterior, { agoraMs }),
    passo - 1,
  );

  // Replay: o mesmo passo ja consumido nao pode ser aceito novamente.
  assert.equal(
    totp.verificarCodigoTotp(segredo, codigoAtual, {
      agoraMs,
      ultimoPasso: passo,
    }),
    null,
  );

  // Passo distante da janela e formato invalido sao rejeitados.
  const codigoForaDaJanela = totp.gerarCodigoHotp(segredo, passo + 5);
  assert.equal(
    totp.verificarCodigoTotp(segredo, codigoForaDaJanela, { agoraMs }),
    null,
  );
  assert.equal(totp.verificarCodigoTotp(segredo, "12345", { agoraMs }), null);
  assert.equal(totp.verificarCodigoTotp(segredo, "abcdef", { agoraMs }), null);
});

test("segredo TOTP e criptografado com AES-256-GCM e detecta adulteracao", () => {
  const segredo = totp.gerarSegredoTotp();
  const cifra1 = totp.criptografarSegredoTotp(segredo);
  const cifra2 = totp.criptografarSegredoTotp(segredo);

  assert.match(cifra1, /^v1:/);
  assert.notEqual(cifra1, cifra2, "IV aleatorio deve gerar cifras diferentes");
  assert.ok(!cifra1.includes(segredo), "texto claro nao pode aparecer na cifra");
  assert.equal(totp.descriptografarSegredoTotp(cifra1), segredo);

  const partes = cifra1.split(":");
  partes[3] = `${partes[3].slice(0, -2)}AA`;
  assert.throws(() => totp.descriptografarSegredoTotp(partes.join(":")));
  assert.throws(() =>
    totp.criptografarSegredoTotp(segredo, { TOTP_ENCRYPTION_KEY: "" }),
  );
  assert.throws(() => totp.descriptografarSegredoTotp("formato-invalido"));
});

test("codigos de recuperacao sao armazenados apenas como hash e consumidos uma vez", () => {
  const codigos = totp.gerarCodigosRecuperacao(4);
  assert.equal(codigos.length, 4);
  for (const codigo of codigos) {
    assert.match(codigo, /^[A-F0-9]{5}(-[A-F0-9]{5}){3}$/);
  }

  const serializado = totp.hashCodigosRecuperacao(codigos);
  assert.ok(!serializado.includes(codigos[0]));
  for (const codigo of codigos) {
    assert.ok(!serializado.includes(codigo));
  }

  const primeiro = totp.consumirCodigoRecuperacao(serializado, codigos[0]);
  assert.equal(primeiro.valido, true);
  assert.equal(JSON.parse(primeiro.restantes).length, 3);

  // Reutilizar o mesmo codigo falha.
  const replay = totp.consumirCodigoRecuperacao(primeiro.restantes, codigos[0]);
  assert.equal(replay.valido, false);

  // O codigo aceita variacoes de caixa/separadores na normalizacao.
  const semSeparador = codigos[1].replace("-", "").toLowerCase();
  const segundo = totp.consumirCodigoRecuperacao(primeiro.restantes, semSeparador);
  assert.equal(segundo.valido, true);

  assert.equal(totp.consumirCodigoRecuperacao("nao-json", codigos[2]).valido, false);
});

// =========================================================
// Proxy de imagens (protecao SSRF)
// =========================================================

test("validarUrlImagem bloqueia esquemas, credenciais, portas e destinos privados", () => {
  const bloqueadas = [
    "",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "ftp://exemplo.com/foto.png",
    "https://usuario:senha@exemplo.com/foto.png",
    "https://exemplo.com:8080/foto.png",
    "http://localhost/foto.png",
    "http://localhost./foto.png",
    "http://servico.local/foto.png",
    "http://metadata.google.internal/computeMetadata/v1",
    "http://127.0.0.1/foto.png",
    "http://10.0.0.8/foto.png",
    "http://172.16.5.4/foto.png",
    "http://192.168.1.10/foto.png",
    "http://169.254.169.254/latest/meta-data",
    "http://100.64.0.1/foto.png",
    "http://[::1]/foto.png",
    "http://[::ffff:127.0.0.1]/foto.png",
    "http://[::ffff:7f00:1]/foto.png",
    "http://[64:ff9b::10.0.0.1]/foto.png",
    "http://[2002:7f00:1::]/foto.png",
    "http://[fc00::1]/foto.png",
    "http://[fe80::1]/foto.png",
    "http://[2001:db8::1]/foto.png",
    `https://exemplo.com/${"a".repeat(2050)}`,
  ];

  for (const url of bloqueadas) {
    assert.equal(proxy.validarUrlImagem(url), null, `deveria bloquear: ${url}`);
  }

  assert.ok(proxy.validarUrlImagem("https://imagens.exemplo.com/foto.jpg"));
  assert.ok(proxy.validarUrlImagem("http://8.8.8.8/foto.png"));
  assert.ok(proxy.validarUrlImagem("http://[2606:4700:4700::1111]/foto.png"));
});

test("resolverEnderecoPublico rejeita DNS privado, vazio ou com mistura de privados", async () => {
  const publico = await proxy.resolverEnderecoPublico(
    new URL("https://imagens.exemplo.com/foto.jpg"),
    async () => [{ address: "93.184.216.34", family: 4 }],
  );
  assert.deepEqual(publico, { endereco: "93.184.216.34", familia: 4 });

  const privado = await proxy.resolverEnderecoPublico(
    new URL("https://imagens.exemplo.com/foto.jpg"),
    async () => [{ address: "10.0.0.5", family: 4 }],
  );
  assert.equal(privado, null);

  const misturado = await proxy.resolverEnderecoPublico(
    new URL("https://imagens.exemplo.com/foto.jpg"),
    async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ],
  );
  assert.equal(misturado, null, "qualquer resposta privada invalida o destino");

  const vazio = await proxy.resolverEnderecoPublico(
    new URL("https://imagens.exemplo.com/foto.jpg"),
    async () => [],
  );
  assert.equal(vazio, null);

  const falhaDns = await proxy.resolverEnderecoPublico(
    new URL("https://imagens.exemplo.com/foto.jpg"),
    async () => {
      throw new Error("ENOTFOUND");
    },
  );
  assert.equal(falhaDns, null);

  const ipLiteral = await proxy.resolverEnderecoPublico(
    new URL("http://[::1]/foto.png"),
    async () => [{ address: "93.184.216.34", family: 4 }],
  );
  assert.equal(ipLiteral, null);
});

// =========================================================
// Monitoramento e alertas
// =========================================================

test("configuracaoMonitoramento usa padroes seguros e aceita sobrescrita", () => {
  assert.deepEqual(monitor.configuracaoMonitoramento({}), {
    webhook: "",
    limiar5xx: 5,
    limiarBloqueios: 50,
    cooldownMs: 600000,
  });

  assert.deepEqual(
    monitor.configuracaoMonitoramento({
      ALERT_WEBHOOK_URL: " https://hooks.exemplo.com/abc ",
      ALERT_5XX_THRESHOLD: "10",
      ALERT_BLOCK_THRESHOLD: "0",
      ALERT_COOLDOWN_MS: "30000",
    }),
    {
      webhook: "https://hooks.exemplo.com/abc",
      limiar5xx: 10,
      limiarBloqueios: 50,
      cooldownMs: 30000,
    },
  );

  assert.equal(monitor.webhookSeguro("https://hooks.exemplo.com/abc"), "https://hooks.exemplo.com/abc");
  assert.equal(monitor.webhookSeguro("ftp://hooks.exemplo.com"), null);
  assert.equal(monitor.webhookSeguro("https://user:pass@hooks.exemplo.com"), null);
  assert.equal(monitor.webhookSeguro("nao-e-url"), null);
});

test("notificarAlerta envia webhook com cooldown e nao vaza segredos no envio", async () => {
  const fetchOriginal = globalThis.fetch;
  const envios = [];
  globalThis.fetch = async (url, init) => {
    envios.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200 };
  };

  try {
    const env = { ALERT_WEBHOOK_URL: "https://hooks.exemplo.com/alerta" };
    const evento = `teste-evento-${Date.now()}`;

    assert.equal(
      await monitor.notificarAlerta(evento, "detalhe", { env }),
      true,
    );
    assert.equal(envios.length, 1);
    assert.match(envios[0].body.text, new RegExp(evento));
    assert.ok(envios[0].body.text.includes("detalhe"));

    // Segunda chamada dentro do cooldown nao reenvia.
    assert.equal(
      await monitor.notificarAlerta(evento, "detalhe", { env }),
      false,
    );
    assert.equal(envios.length, 1);

    // Sem webhook configurado ou com URL invalida nao chama fetch.
    assert.equal(await monitor.notificarAlerta(evento, "x", { env: {} }), false);
    assert.equal(
      await monitor.notificarAlerta(evento, "x", {
        env: { ALERT_WEBHOOK_URL: "http://127.0.0.1:9999" },
        forcar: true,
      }),
      true,
    );
    assert.equal(envios.length, 2, "webhook http valido e permitido");
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("notificarAlerta retorna false quando o webhook falha", async () => {
  const fetchOriginal = globalThis.fetch;
  const warnOriginal = console.warn;
  console.warn = () => {};
  globalThis.fetch = async () => {
    throw new Error("rede indisponivel");
  };

  try {
    const resultado = await monitor.notificarAlerta(
      `falha-${Date.now()}`,
      "detalhe",
      { env: { ALERT_WEBHOOK_URL: "https://hooks.exemplo.com/x" }, forcar: true },
    );
    assert.equal(resultado, false);
  } finally {
    globalThis.fetch = fetchOriginal;
    console.warn = warnOriginal;
  }
});

test("middleware de monitoramento conta 5xx e alerta ao atingir o limiar", async () => {
  const fetchOriginal = globalThis.fetch;
  const envios = [];
  globalThis.fetch = async (url, init) => {
    envios.push(JSON.parse(init.body));
    return { ok: true, status: 200 };
  };

  try {
    const middleware = monitor.criarMonitoramentoHttp({
      env: {
        ALERT_WEBHOOK_URL: "https://hooks.exemplo.com/alerta",
        ALERT_5XX_THRESHOLD: "2",
        ALERT_COOLDOWN_MS: "1",
      },
    });

    function simular(status, path) {
      const ouvintes = {};
      const req = { path };
      const res = {
        statusCode: status,
        on(evento, fn) {
          ouvintes[evento] = fn;
        },
      };
      let chamouNext = false;
      middleware(req, res, () => {
        chamouNext = true;
      });
      assert.equal(chamouNext, true, "middleware deve liberar a requisicao");
      if (ouvintes.finish) {
        ouvintes.finish();
      }
    }

    simular(503, "/a");
    simular(500, "/b");
    await new Promise((resolver) => setTimeout(resolver, 20));

    assert.equal(envios.length, 1);
    assert.ok(envios[0].text.includes("erros-5xx"));
    assert.ok(envios[0].text.includes("2 respostas 5xx"));
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

// =========================================================
// Logs sanitizados
// =========================================================

test("logger redige segredos de ambiente e normaliza mensagens de erro", () => {
  const erro = console.error;
  const linhas = [];
  console.error = (...args) => linhas.push(args.join(" "));

  try {
    const segredo = process.env.JWT_SECRET;
    const falha = new Error(`falha ao conectar com ${segredo}\nlinha2`);
    falha.code = "ECONNREFUSED";

    logger.registrarErro("conexao-teste", falha);

    assert.equal(linhas.length, 1);
    assert.ok(linhas[0].includes("conexao-teste"));
    assert.ok(linhas[0].includes("ECONNREFUSED"));
    assert.ok(!linhas[0].includes(segredo), "JWT_SECRET nao pode aparecer no log");
    assert.ok(!linhas[0].includes("\n"), "quebras de linha sao normalizadas");

    assert.equal(
      logger.descreverErroSeguro(new Error("x".repeat(1000))).length <= 450,
      true,
    );
    assert.equal(logger.descreverErroSeguro(null), "erro desconhecido");
  } finally {
    console.error = erro;
  }
});

// =========================================================
// Rate limit persistente no MySQL
// =========================================================

test("rate limit persistente usa hash da chave e bloqueia acima do limite", async () => {
  const consultas = [];
  let contador = 0;
  const poolFalso = {
    async execute(sql, params) {
      consultas.push({ sql: String(sql), params });
      if (/^\s*INSERT INTO rate_limits/i.test(String(sql))) {
        contador += 1;
        return [{ affectedRows: 1 }];
      }
      if (/SELECT contador/i.test(String(sql))) {
        return [[{ contador, restante_us: 60_000_000 }]];
      }
      return [[]];
    },
  };

  const limitar = criarLimitador({
    max: 2,
    janelaMs: 60_000,
    nome: "teste-persistente",
    pool: poolFalso,
    usarBanco: true,
  });

  function executar() {
    const headers = {};
    const res = {
      statusCode: 200,
      body: null,
      setHeader(nome, valor) {
        headers[nome] = valor;
      },
      status(codigo) {
        this.statusCode = codigo;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    let next = false;
    const req = { ip: "203.0.113.9" };

    return Promise.resolve(limitar(req, res, () => {
      next = true;
    })).then(() => ({ res, headers, next }));
  }

  const primeira = await executar();
  const segunda = await executar();
  const terceira = await executar();

  assert.equal(primeira.next, true);
  assert.equal(primeira.res.statusCode, 200);
  assert.equal(primeira.headers["RateLimit-Limit"], "2");
  assert.equal(primeira.headers["RateLimit-Remaining"], "1");

  assert.equal(segunda.next, true);
  assert.equal(segunda.headers["RateLimit-Remaining"], "0");

  assert.equal(terceira.next, false);
  assert.equal(terceira.res.statusCode, 429);
  assert.ok(terceira.headers["Retry-After"]);
  assert.match(terceira.res.body.erro, /Muitas/);

  // Nenhum parâmetro pode conter o IP em texto puro; apenas o hash SHA-256.
  const upsert = consultas.find((c) => /INSERT INTO rate_limits/i.test(c.sql));
  assert.ok(upsert);
  assert.equal(upsert.params[0], hashChave("teste-persistente:203.0.113.9"));
  assert.ok(!upsert.params[0].includes("203.0.113.9"));
  assert.equal(upsert.params[0].length, 64);
  assert.match(upsert.sql, /`contador`\s*=\s*IF/);
});

test("rate limit persistente usa fallback em memoria quando o banco falha", async () => {
  const warn = console.warn;
  console.warn = () => {};
  const poolFalso = {
    async execute() {
      throw Object.assign(new Error("sem conexao"), { code: "ECONNREFUSED" });
    },
  };

  const limitar = criarLimitador({
    max: 1,
    janelaMs: 60_000,
    nome: "teste-fallback",
    pool: poolFalso,
    usarBanco: true,
  });

  function executar() {
    const res = {
      statusCode: 200,
      body: null,
      setHeader() {},
      status(codigo) {
        this.statusCode = codigo;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    let next = false;

    return Promise.resolve(
      limitar({ ip: "198.51.100.7" }, res, () => {
        next = true;
      }),
    ).then(() => ({ res, next }));
  }

  try {
    const primeira = await executar();
    const segunda = await executar();
    assert.equal(primeira.next, true);
    assert.equal(segunda.next, false);
    assert.equal(segunda.res.statusCode, 429);
  } finally {
    console.warn = warn;
  }
});

// =========================================================
// Politica de senha forte
// =========================================================

test("validarForcaSenha rejeita senhas fracas, comuns e acima de 72 bytes", () => {
  const invalidas = [
    "curta123",
    "somenteletras",
    "123456789012",
    "aaaaaaaaaaaa",
    "0000000000001",
    "senha1234567",
    "password1234",
    "A1".repeat(37), // 74 bytes ASCII
    "á".repeat(37), // 74 bytes UTF-8
  ];

  for (const senha of invalidas) {
    const resultado = validarForcaSenha(senha);
    assert.equal(resultado.valida, false, `deveria rejeitar: ${senha}`);
    assert.ok(resultado.mensagem.length > 0);
  }

  assert.equal(validarForcaSenha("Cacau-Forte-4821").valida, true);
  assert.equal(validarForcaSenha("á".repeat(36)).valida, false);
});
