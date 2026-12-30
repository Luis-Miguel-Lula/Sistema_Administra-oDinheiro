const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

// Garante um segredo forte e determinístico antes de carregar os módulos.
process.env.JWT_SECRET = "chave-de-teste-segura-com-mais-de-32-caracteres-0123456789";
process.env.APP_URL = "http://localhost:3000";
process.env.NODE_ENV = "test";

const os = require("node:os");
const { criarApp } = require("../backend/app");
const {
  pool,
  validarConfiguracaoBanco,
  obterConfiguracaoBanco,
  obterSslBanco,
} = require("../backend/database");
const { verificarSessao } = require("../backend/routes/auth");
const { VERSAO_TERMOS } = require("../backend/config/legal");
const { verificarOrigem } = require("../backend/middleware/seguranca-http");
const { criarLimitador } = require("../backend/middleware/rate-limit");
const {
  normalizarUrlAplicacao,
  interpretarTrustProxy,
} = require("../backend/config/seguranca");
const { escaparHtml } = require("../backend/utils/html");
const {
  senhaValida,
  senhaDentroDoLimite,
} = require("../backend/utils/validacao");

const RAIZ = path.join(__dirname, "..");
const JWT_SECRET = process.env.JWT_SECRET;
const SENHA_HASH = bcrypt.hashSync("Cacau-Forte-4821", 4);

function gerarImpressao(senhaHash, segredo = JWT_SECRET) {
  return crypto
    .createHmac("sha256", segredo)
    .update(String(senhaHash))
    .digest("hex");
}

function gerarTokenSessao({
  idUsuario = 1,
  senhaHash = SENHA_HASH,
  segredo = JWT_SECRET,
  algorithm = "HS256",
  expiresIn = "1h",
  payloadExtra = {},
} = {}) {
  return jwt.sign(
    {
      id_usuario: idUsuario,
      imp: gerarImpressao(senhaHash, segredo),
      finalidade: "sessao",
      ...payloadExtra,
    },
    segredo,
    { algorithm, expiresIn },
  );
}

const SESSAO_TERMOS_ACEITOS = {
  status: "ativo",
  senha_hash: SENHA_HASH,
  sessao_versao: 0,
  termos_aceitos_em: "2026-12-29 12:00:00",
  termos_versao: VERSAO_TERMOS,
};

function instalarPoolFalso({
  sessao = SESSAO_TERMOS_ACEITOS,
  aoExecutar = null,
  aoQuery = null,
  aoConexao = null,
} = {}) {
  const original = {
    execute: pool.execute,
    query: pool.query,
    getConnection: pool.getConnection,
  };
  const chamadas = [];

  pool.execute = async (sql, params) => {
    if (/SELECT status,\s*senha_hash,\s*sessao_versao/i.test(String(sql))) {
      return [sessao ? [sessao] : []];
    }

    chamadas.push({ tipo: "execute", sql, params });

    if (aoExecutar) {
      return aoExecutar(sql, params);
    }

    throw new Error("Acesso inesperado ao banco em pool.execute");
  };

  pool.query = async (sql, params) => {
    chamadas.push({ tipo: "query", sql, params });

    if (aoQuery) {
      return aoQuery(sql, params);
    }

    throw new Error("Acesso inesperado ao banco em pool.query");
  };

  pool.getConnection = async () => {
    chamadas.push({ tipo: "getConnection" });

    if (aoConexao) {
      return aoConexao();
    }

    throw new Error("Acesso inesperado ao banco em pool.getConnection");
  };

  return {
    chamadas,
    restaurar() {
      pool.execute = original.execute;
      pool.query = original.query;
      pool.getConnection = original.getConnection;
    },
  };
}

async function semLogsDeErro(callback) {
  const original = console.error;
  console.error = () => {};

  try {
    return await callback();
  } finally {
    console.error = original;
  }
}

async function comApp(callback) {
  const app = criarApp();
  const servidor = http.createServer(app);

  await new Promise((resolver) => servidor.listen(0, "127.0.0.1", resolver));
  const { port } = servidor.address();
  const url = `http://127.0.0.1:${port}`;

  try {
    return await callback(url);
  } finally {
    await new Promise((resolver) => {
      servidor.closeAllConnections();
      servidor.close(resolver);
    });
  }
}

function respostaFalsa() {
  return {
    statusCode: 200,
    body: null,
    setHeader() {},
    status(codigo) {
      this.statusCode = codigo;
      return this;
    },
    json(conteudo) {
      this.body = conteudo;
      return this;
    },
  };
}

async function executarVerificarSessao(token) {
  const req = { cookies: token ? { sessao: token } : {} };
  const res = respostaFalsa();
  let chamouNext = false;
  let erroNext = null;

  await verificarSessao(req, res, (erro) => {
    chamouNext = true;
    erroNext = erro || null;
  });

  return { req, res, chamouNext, erroNext };
}

function requisicaoFalsa({ method = "POST", headers = {}, protocol = "http" } = {}) {
  const normalizados = Object.fromEntries(
    Object.entries(headers).map(([chave, valor]) => [chave.toLowerCase(), valor]),
  );

  return {
    method,
    protocol,
    get(nome) {
      return normalizados[String(nome).toLowerCase()];
    },
  };
}

function listarArquivos(diretorio, extensao) {
  const resultados = [];

  for (const entrada of fs.readdirSync(path.join(RAIZ, diretorio), {
    withFileTypes: true,
  })) {
    const relativo = path.join(diretorio, entrada.name);

    if (entrada.isDirectory()) {
      resultados.push(...listarArquivos(relativo, extensao));
    } else if (entrada.name.endsWith(extensao)) {
      resultados.push(relativo);
    }
  }

  return resultados;
}

function removerComentarios(codigo) {
  return codigo
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

// =========================================================
// JWT E SESSÃO
// =========================================================

test("verificarSessao rejeita token ausente, expirado, adulterado e algoritmo inválido", async () => {
  const semToken = await executarVerificarSessao(null);
  assert.equal(semToken.res.statusCode, 401);
  assert.equal(semToken.chamouNext, false);

  const restaurador = instalarPoolFalso();

  try {
    const tokenHS256 = gerarTokenSessao();

    const expirado = jwt.sign(
      { id_usuario: 1, imp: gerarImpressao(SENHA_HASH), exp: 1 },
      JWT_SECRET,
      { algorithm: "HS256" },
    );

    const outroAlgoritmo = gerarTokenSessao({ algorithm: "HS384" });

    const headerNone = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" }))
      .toString("base64url");
    const payloadNone = Buffer.from(
      JSON.stringify({ id_usuario: 1, imp: gerarImpressao(SENHA_HASH) }),
    ).toString("base64url");
    const tokenNone = `${headerNone}.${payloadNone}.`;

    const adulterado = `${tokenHS256.slice(0, -1)}${tokenHS256.endsWith("a") ? "b" : "a"}`;

    for (const [rotulo, token] of [
      ["expirado", expirado],
      ["algoritmo diferente de HS256", outroAlgoritmo],
      ["alg none", tokenNone],
      ["assinatura adulterada", adulterado],
    ]) {
      const resultado = await executarVerificarSessao(token);
      assert.equal(resultado.res.statusCode, 401, rotulo);
      assert.equal(resultado.chamouNext, false, rotulo);
    }

    // Nenhuma consulta ao banco deve ocorrer para tokens inválidos.
    assert.equal(restaurador.chamadas.length, 0);
  } finally {
    restaurador.restaurar();
  }
});

test("verificarSessao aceita token HS256 válido e consulta usuário de forma parametrizada", async () => {
  const original = pool.execute;
  const consultas = [];

  pool.execute = async (sql, params) => {
    consultas.push({ sql: String(sql), params });

    if (/SELECT status,\s*senha_hash,\s*sessao_versao/i.test(String(sql))) {
      return [[SESSAO_TERMOS_ACEITOS]];
    }

    throw new Error("SQL inesperado");
  };

  try {
    const token = gerarTokenSessao({ idUsuario: 42 });
    const resultado = await executarVerificarSessao(token);

    assert.equal(resultado.res.statusCode, 200);
    assert.equal(resultado.chamouNext, true);
    assert.equal(resultado.erroNext, null);
    assert.deepEqual(resultado.req.usuario, { id_usuario: 42 });
    assert.equal(resultado.req.sessao.termosAceitos, true);
    assert.equal(consultas.length, 1);
    assert.deepEqual(consultas[0].params, [42]);
    assert.match(consultas[0].sql, /id_usuario = \?/);
  } finally {
    pool.execute = original;
  }
});

test("verificarSessao bloqueia rotas protegidas quando os termos estão pendentes", async () => {
  const restaurador = instalarPoolFalso({
    sessao: {
      ...SESSAO_TERMOS_ACEITOS,
      termos_aceitos_em: null,
      termos_versao: null,
    },
  });

  try {
    const resultado = await executarVerificarSessao(gerarTokenSessao());

    assert.equal(resultado.res.statusCode, 403);
    assert.equal(resultado.res.body.codigo, "TERMOS_PENDENTES");
    assert.equal(resultado.chamouNext, false);
  } finally {
    restaurador.restaurar();
  }
});

test("verificarSessao invalida sessão após troca de senha e para usuário inativo", async () => {
  const tokenAntigo = gerarTokenSessao({ senhaHash: SENHA_HASH });

  const outroHash = bcrypt.hashSync("OutraSenha456", 4);
  let restaurador = instalarPoolFalso({
    sessao: { status: "ativo", senha_hash: outroHash },
  });

  try {
    const aposTroca = await executarVerificarSessao(tokenAntigo);
    assert.equal(aposTroca.res.statusCode, 401);
    assert.equal(aposTroca.chamouNext, false);
  } finally {
    restaurador.restaurar();
  }

  restaurador = instalarPoolFalso({
    sessao: { status: "inativo", senha_hash: SENHA_HASH },
  });

  try {
    const inativo = await executarVerificarSessao(tokenAntigo);
    assert.equal(inativo.res.statusCode, 401);
    assert.equal(inativo.chamouNext, false);
  } finally {
    restaurador.restaurar();
  }

  restaurador = instalarPoolFalso({ sessao: null });

  try {
    const removido = await executarVerificarSessao(tokenAntigo);
    assert.equal(removido.res.statusCode, 401);
    assert.equal(removido.chamouNext, false);
  } finally {
    restaurador.restaurar();
  }
});

test("verificarSessao rejeita desafio 2FA e token sem finalidade de sessão", async () => {
  const restaurador = instalarPoolFalso();

  try {
    const desafio2fa = jwt.sign(
      {
        id_usuario: 1,
        imp: gerarImpressao(SENHA_HASH),
        versao: 0,
        finalidade: "2fa",
      },
      JWT_SECRET,
      { algorithm: "HS256", expiresIn: "5m" },
    );
    const semFinalidade = jwt.sign(
      {
        id_usuario: 1,
        imp: gerarImpressao(SENHA_HASH),
        versao: 0,
      },
      JWT_SECRET,
      { algorithm: "HS256", expiresIn: "1h" },
    );

    for (const [rotulo, token] of [
      ["desafio de 2FA", desafio2fa],
      ["token sem finalidade", semFinalidade],
    ]) {
      const resultado = await executarVerificarSessao(token);
      assert.equal(resultado.res.statusCode, 401, rotulo);
      assert.equal(resultado.chamouNext, false, rotulo);
    }

    assert.equal(restaurador.chamadas.length, 0);
  } finally {
    restaurador.restaurar();
  }
});

test("verificarSessao rejeita payload sem id_usuario ou impressão válidos", async () => {
  const restaurador = instalarPoolFalso();

  try {
    const semImpressao = jwt.sign({ id_usuario: 1 }, JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const idInvalido = gerarTokenSessao({ idUsuario: 0 });

    const a = await executarVerificarSessao(semImpressao);
    const b = await executarVerificarSessao(idInvalido);

    assert.equal(a.res.statusCode, 401);
    assert.equal(b.res.statusCode, 401);
    assert.equal(restaurador.chamadas.length, 0);
  } finally {
    restaurador.restaurar();
  }
});

// =========================================================
// CSRF / ORIGEM
// =========================================================

test("verificarOrigem bloqueia Origem externa e Sec-Fetch-Site cross-site", () => {
  function simular(requisicao) {
    const res = respostaFalsa();
    let chamouNext = false;

    verificarOrigem(requisicao, res, () => {
      chamouNext = true;
    });

    return { res, chamouNext };
  }

  const mesmaOrigem = simular(
    requisicaoFalsa({
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000" },
    }),
  );
  assert.equal(mesmaOrigem.chamouNext, true);

  const externa = simular(
    requisicaoFalsa({
      method: "POST",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    }),
  );
  assert.equal(externa.chamouNext, false);
  assert.equal(externa.res.statusCode, 403);

  const origemNula = simular(
    requisicaoFalsa({
      method: "POST",
      headers: { host: "localhost:3000", origin: "null" },
    }),
  );
  assert.equal(origemNula.chamouNext, false);
  assert.equal(origemNula.res.statusCode, 403);

  const crossSite = simular(
    requisicaoFalsa({
      method: "POST",
      headers: { host: "localhost:3000", "sec-fetch-site": "cross-site" },
    }),
  );
  assert.equal(crossSite.chamouNext, false);
  assert.equal(crossSite.res.statusCode, 403);

  const sameOriginFetch = simular(
    requisicaoFalsa({
      method: "POST",
      headers: { host: "localhost:3000", "sec-fetch-site": "same-origin" },
    }),
  );
  assert.equal(sameOriginFetch.chamouNext, true);

  const semCabecalhos = simular(
    requisicaoFalsa({ method: "POST", headers: { host: "localhost:3000" } }),
  );
  assert.equal(semCabecalhos.chamouNext, true);

  const metodoSeguro = simular(
    requisicaoFalsa({
      method: "GET",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    }),
  );
  assert.equal(metodoSeguro.chamouNext, true);
});

test("middleware de origem aceita APP_URL configurada e rejeita origin malformada", () => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://financas.exemplo.com/app";

  try {
    const resValida = respostaFalsa();
    let nextValida = false;

    verificarOrigem(
      requisicaoFalsa({
        method: "POST",
        protocol: "https",
        headers: {
          host: "interno:3000",
          origin: "https://financas.exemplo.com",
        },
      }),
      resValida,
      () => {
        nextValida = true;
      },
    );

    assert.equal(nextValida, true);

    const resInvalida = respostaFalsa();
    let nextInvalida = false;

    verificarOrigem(
      requisicaoFalsa({
        method: "POST",
        headers: { host: "localhost:3000", origin: "nao-e-url" },
      }),
      resInvalida,
      () => {
        nextInvalida = true;
      },
    );

    assert.equal(nextInvalida, false);
    assert.equal(resInvalida.statusCode, 403);
  } finally {
    process.env.APP_URL = originalAppUrl;
  }
});

test("aplicação bloqueia POST com Origem externa na rota de logout", async () => {
  await comApp(async (url) => {
    const bloqueada = await fetch(`${url}/api/auth/logout`, {
      method: "POST",
      headers: { Origin: "https://evil.example" },
    });

    assert.equal(bloqueada.status, 403);
    const corpo = await bloqueada.json();
    assert.match(corpo.erro, /Origem/i);

    const permitida = await fetch(`${url}/api/auth/logout`, {
      method: "POST",
      headers: { Origin: url },
    });

    assert.equal(permitida.status, 200);
  });
});

// =========================================================
// HEADERS, CSP E COOKIES
// =========================================================

test("respostas API e páginas recebem headers de segurança e CSP restritiva", async () => {
  await comApp(async (url) => {
    const api = await fetch(`${url}/api/status`);

    assert.equal(api.status, 200);
    assert.match(api.headers.get("x-content-type-options"), /nosniff/i);
    assert.match(api.headers.get("referrer-policy"), /no-referrer/i);
    assert.match(api.headers.get("cache-control"), /no-store/i);

    const csp = api.headers.get("content-security-policy");
    assert.ok(csp);
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /base-uri 'self'/);
    assert.doesNotMatch(csp, /cdn\.jsdelivr\.net/);
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);

    const pagina = await fetch(`${url}/relatorios.html`);
    assert.equal(pagina.status, 200);
    assert.ok(pagina.headers.get("content-security-policy"));
    const html = await pagina.text();
    assert.match(html, /src="vendor\/chart\.umd\.min\.js"/);
    assert.doesNotMatch(html, /cdn\.jsdelivr\.net/);

    const chart = await fetch(`${url}/vendor/chart.umd.min.js`);
    assert.equal(chart.status, 200);
    const conteudoChart = await chart.text();
    assert.ok(conteudoChart.length > 100000);
  });
});

test("login define cookie de sessão HttpOnly/SameSite=Strict e não expõe hash ou token", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";

  const hash = bcrypt.hashSync("Cacau-Forte-4821", 4);
  const restaurador = instalarPoolFalso({
    aoExecutar: async (sql) => {
      if (/FROM usuarios\s+WHERE email = \?/i.test(String(sql))) {
        return [
          [
            {
              id_usuario: 7,
              nome: "Maria",
              email: "maria@exemplo.com",
              senha_hash: hash,
            },
          ],
        ];
      }

      throw new Error("SQL inesperado no login");
    },
  });

  try {
    await comApp(async (url) => {
      const resposta = await fetch(`${url}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: url },
        body: JSON.stringify({
          email: "maria@exemplo.com",
          senha: "Cacau-Forte-4821",
        }),
      });

      assert.equal(resposta.status, 200);
      const corpo = await resposta.json();
      const serializado = JSON.stringify(corpo);
      assert.equal(corpo.usuario.id_usuario, 7);
      assert.doesNotMatch(serializado, /senha_hash/);
      assert.doesNotMatch(serializado, /sessao=/);
      assert.doesNotMatch(serializado, /eyJ/);

      const setCookie = resposta.headers.getSetCookie
        ? resposta.headers.getSetCookie()
        : [resposta.headers.get("set-cookie")];
      const cookieSessao = setCookie.find((valor) =>
        String(valor).startsWith("sessao="),
      );
      assert.ok(cookieSessao);
      assert.match(cookieSessao, /HttpOnly/i);
      assert.match(cookieSessao, /SameSite=Strict/i);
      assert.match(cookieSessao, /Path=\//i);
      assert.match(cookieSessao, /Max-Age=86400/i);

      const token = cookieSessao
        .split(";")[0]
        .slice("sessao=".length);
      const payload = jwt.verify(token, JWT_SECRET, {
        algorithms: ["HS256"],
      });
      assert.equal(payload.id_usuario, 7);
      assert.equal(payload.imp, gerarImpressao(hash));
      assert.equal(payload.imp.length, 64);
    });
  } finally {
    restaurador.restaurar();
    process.env.NODE_ENV = originalNodeEnv;
  }
});

test("cadastro exige aceite explícito dos termos antes de acessar o banco", async () => {
  const restaurador = instalarPoolFalso({
    aoConexao: async () => {
      throw new Error("O banco não deveria ser acessado sem aceite");
    },
  });

  try {
    await comApp(async (url) => {
      const semAceite = await fetch(`${url}/api/auth/cadastro`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: url },
        body: JSON.stringify({
          nome: "Maria Silva",
          email: "maria@exemplo.com",
          senha: "Cacau-Forte-4821",
        }),
      });

      assert.equal(semAceite.status, 400);
      assert.match((await semAceite.json()).erro, /Termos de Uso/);
    });

    assert.equal(restaurador.chamadas.length, 0);
  } finally {
    restaurador.restaurar();
  }
});

test("cadastro com aceite registra a versão dos termos no banco e cria sessão", async () => {
  const operacoes = [];

  const conexaoFalsa = {
    async beginTransaction() {},
    async commit() {
      operacoes.push({ sql: "COMMIT", params: [] });
    },
    async rollback() {},
    release() {},
    async execute(sql, params) {
      const texto = String(sql);

      if (/SELECT id_usuario FROM usuarios WHERE email = \?/i.test(texto)) {
        return [[]];
      }

      if (/INSERT INTO usuarios/i.test(texto)) {
        operacoes.push({ sql: texto, params });
        return [{ insertId: 99 }];
      }

      if (/INSERT INTO categorias/i.test(texto)) {
        operacoes.push({ sql: texto, params });
        return [{ affectedRows: 1 }];
      }

      if (/INSERT INTO tokens_verificacao_email/i.test(texto)) {
        operacoes.push({ sql: texto, params });
        return [{ affectedRows: 1 }];
      }

      throw new Error("SQL inesperado no cadastro");
    },
  };

  const restaurador = instalarPoolFalso({
    aoConexao: async () => conexaoFalsa,
  });

  try {
    await comApp(async (url) => {
      const resposta = await fetch(`${url}/api/auth/cadastro`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: url },
        body: JSON.stringify({
          nome: "Maria Silva",
          email: "Maria@Exemplo.com",
          senha: "Cacau-Forte-4821",
          aceiteTermos: true,
        }),
      });

      assert.equal(resposta.status, 201);
      const corpo = await resposta.json();
      assert.equal(corpo.usuario.id_usuario, 99);
      assert.equal(corpo.usuario.email, "maria@exemplo.com");

      const insertUsuario = operacoes.find((op) =>
        /INSERT INTO usuarios/i.test(op.sql),
      );
      assert.ok(insertUsuario);
      assert.match(insertUsuario.sql, /termos_aceitos_em/);
      assert.match(insertUsuario.sql, /termos_versao/);
      assert.match(insertUsuario.sql, /NOW\(\)/);
      assert.deepEqual(insertUsuario.params, [
        "Maria Silva",
        "maria@exemplo.com",
        insertUsuario.params[2],
        VERSAO_TERMOS,
      ]);
      assert.match(insertUsuario.params[2], /^\$2[aby]\$12\$/);
      assert.notEqual(insertUsuario.params[2], "Cacau-Forte-4821");

      const cookieSessao = resposta.headers
        .getSetCookie()
        .find((valor) => String(valor).startsWith("sessao="));
      assert.ok(cookieSessao);
      assert.match(cookieSessao, /HttpOnly/i);
    });
  } finally {
    restaurador.restaurar();
  }
});

test("usuario logado aceita termos pendentes e logout revoga a sessão no banco", async () => {
  const token = gerarTokenSessao({ idUsuario: 7 });
  const atualizacoes = [];
  let termosAceitos = false;
  let versaoSessao = 0;

  const restaurador = instalarPoolFalso({
    sessao: {
      ...SESSAO_TERMOS_ACEITOS,
      status: "ativo",
      senha_hash: SENHA_HASH,
      sessao_versao: 0,
      termos_aceitos_em: null,
      termos_versao: null,
    },
    aoExecutar: async (sql, params) => {
      const texto = String(sql);

      if (/UPDATE usuarios\s+SET termos_aceitos_em = NOW\(\)/i.test(texto)) {
        atualizacoes.push({ sql: texto, params });
        termosAceitos = true;
        return [{ affectedRows: 1 }];
      }

      if (/SELECT termos_aceitos_em, termos_versao/i.test(texto)) {
        return [
          [
            {
              termos_aceitos_em: termosAceitos
                ? "2026-12-29 12:00:00"
                : null,
              termos_versao: termosAceitos ? VERSAO_TERMOS : null,
            },
          ],
        ];
      }

      if (/UPDATE usuarios\s+SET sessao_versao = sessao_versao \+ 1/i.test(texto)) {
        atualizacoes.push({ sql: texto, params });
        versaoSessao += 1;
        return [{ affectedRows: 1 }];
      }

      throw new Error("SQL inesperado nos termos/logout");
    },
  });

  try {
    await comApp(async (url) => {
      const semAceite = await fetch(`${url}/api/auth/aceitar-termos`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `sessao=${token}`,
          Origin: url,
        },
        body: JSON.stringify({ aceiteTermos: false }),
      });
      assert.equal(semAceite.status, 400);

      const aceite = await fetch(`${url}/api/auth/aceitar-termos`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `sessao=${token}`,
          Origin: url,
        },
        body: JSON.stringify({ aceiteTermos: true }),
      });

      assert.equal(aceite.status, 200);
      const corpoAceite = await aceite.json();
      assert.equal(corpoAceite.termos.pendente, false);
      assert.equal(corpoAceite.termos.versaoAceita, VERSAO_TERMOS);

      const updateTermos = atualizacoes.find((op) =>
        /termos_aceitos_em/i.test(op.sql),
      );
      assert.ok(updateTermos);
      assert.deepEqual(updateTermos.params, [VERSAO_TERMOS, 7]);

      const logout = await fetch(`${url}/api/auth/logout`, {
        method: "POST",
        headers: { Cookie: `sessao=${token}`, Origin: url },
      });
      assert.equal(logout.status, 200);

      const updateSessao = atualizacoes.find((op) =>
        /sessao_versao = sessao_versao \+ 1/i.test(op.sql),
      );
      assert.ok(updateSessao);
      assert.deepEqual(updateSessao.params, [7, 0]);
      assert.equal(versaoSessao, 1);
    });
  } finally {
    restaurador.restaurar();
  }
});

test("login responde igual para e-mail inexistente e senha errada e usa erro genérico em falha interna", async () => {
  const hash = bcrypt.hashSync("Cacau-Forte-4821", 4);
  let modo = "inexistente";

  const restaurador = instalarPoolFalso({
    aoExecutar: async (sql) => {
      if (!/FROM usuarios\s+WHERE email = \?/i.test(String(sql))) {
        throw new Error("SQL inesperado");
      }

      if (modo === "inexistente") {
        return [[]];
      }

      if (modo === "senha-errada") {
        return [
          [
            {
              id_usuario: 7,
              nome: "Maria",
              email: "maria@exemplo.com",
              senha_hash: hash,
            },
          ],
        ];
      }

      throw new Error("SEGREDO_BANCO_LOGIN");
    },
  });

  try {
    await comApp(async (url) => {
      async function tentar(email, senha) {
        const resposta = await fetch(`${url}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: url },
          body: JSON.stringify({ email, senha }),
        });
        return { status: resposta.status, body: await resposta.json() };
      }

      const inexistente = await tentar("naoexiste@exemplo.com", "Qualquer123");
      modo = "senha-errada";
      const senhaErrada = await tentar("maria@exemplo.com", "SenhaErrada1");

      assert.equal(inexistente.status, 401);
      assert.equal(senhaErrada.status, 401);
      assert.deepEqual(inexistente.body, senhaErrada.body);

      modo = "falha";
      const falha = await semLogsDeErro(() =>
        tentar("maria@exemplo.com", "Cacau-Forte-4821"),
      );
      assert.equal(falha.status, 500);
      assert.doesNotMatch(JSON.stringify(falha.body), /SEGREDO_BANCO_LOGIN/);
    });
  } finally {
    restaurador.restaurar();
  }
});

test("redefinir senha valida token e senha antes de acessar o banco", async () => {
  const restaurador = instalarPoolFalso();

  try {
    await comApp(async (url) => {
      async function postar(corpo) {
        return fetch(`${url}/api/auth/redefinir-senha`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: url },
          body: JSON.stringify(corpo),
        });
      }

      const tokenInvalido = await postar({
        token: "abc",
        senha: "Cacau-Forte-4821",
      });
      assert.equal(tokenInvalido.status, 400);

      const senhaCurta = await postar({
        token: "a".repeat(64),
        senha: "curta",
      });
      assert.equal(senhaCurta.status, 400);

      const tiposInvalidos = await postar({
        token: ["a".repeat(64)],
        senha: "Cacau-Forte-4821",
      });
      assert.equal(tiposInvalidos.status, 400);

      assert.equal(restaurador.chamadas.length, 0);
    });
  } finally {
    restaurador.restaurar();
  }
});

// =========================================================
// VAZAMENTO DE ERROS INTERNOS
// =========================================================

test("erro interno do banco retorna 500 genérico sem vazar detalhes", async () => {
  const restaurador = instalarPoolFalso({
    aoExecutar: async () => {
      throw new Error("SEGREDO_INTERNO_DO_BANCO");
    },
  });

  const token = gerarTokenSessao();

  try {
    await comApp(async (url) => {
      const resposta = await semLogsDeErro(() =>
        fetch(`${url}/api/contas`, {
          headers: { Cookie: `sessao=${token}` },
        }),
      );

      assert.equal(resposta.status, 500);
      const corpo = await resposta.json();
      assert.ok(corpo.erro);
      assert.doesNotMatch(JSON.stringify(corpo), /SEGREDO_INTERNO_DO_BANCO/);
    });
  } finally {
    restaurador.restaurar();
  }
});

test("falha inesperada em transação faz rollback, libera conexão e não vaza erro", async () => {
  const estado = { rollbacks: 0, liberacoes: 0 };

  const restaurador = instalarPoolFalso({
    aoConexao: async () => ({
      async beginTransaction() {},
      async execute(sql) {
        if (/FROM contas/i.test(String(sql))) {
          return [[{ id_conta: 1 }]];
        }

        if (/INSERT INTO lancamentos/i.test(String(sql))) {
          throw new Error("SEGREDO_TRANSACAO_BANCADO");
        }

        throw new Error(`SQL inesperado: ${String(sql).slice(0, 60)}`);
      },
      async commit() {},
      async rollback() {
        estado.rollbacks += 1;
      },
      release() {
        estado.liberacoes += 1;
      },
    }),
  });

  const token = gerarTokenSessao();

  try {
    await comApp(async (url) => {
      const resposta = await semLogsDeErro(() =>
        fetch(`${url}/api/lancamentos`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: `sessao=${token}`,
            Origin: url,
          },
          body: JSON.stringify({
            tipo: "despesa",
            status: "pago",
            id_conta: 1,
            descricao: "Mercado",
            valor: "10.50",
            data_lancamento: "2026-01-15",
          }),
        }),
      );

      assert.equal(resposta.status, 500);
      const corpo = await resposta.json();
      assert.doesNotMatch(JSON.stringify(corpo), /SEGREDO_TRANSACAO_BANCADO/);
      assert.equal(estado.rollbacks, 1);
      assert.equal(estado.liberacoes, 1);
    });
  } finally {
    restaurador.restaurar();
  }
});

test("payload grande e JSON inválido recebem respostas seguras", async () => {
  await comApp(async (url) => {
    const grande = await fetch(`${url}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: JSON.stringify({ email: "a".repeat(20000), senha: "x" }),
    });

    assert.equal(grande.status, 413);
    const corpoGrande = await grande.json();
    assert.ok(corpoGrande.erro);

    const invalido = await fetch(`${url}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: '{"email":',
    });

    assert.equal(invalido.status, 400);
    const corpoInvalido = await invalido.json();
    assert.match(corpoInvalido.erro, /JSON inválido/i);
  });
});

// =========================================================
// VALIDAÇÃO DE ENTRADA (TIPOS, ARRAYS, LIMITES)
// =========================================================

test("rotas rejeitam tipos inválidos e limites excedidos antes de acessar o banco", async () => {
  const restaurador = instalarPoolFalso();
  const token = gerarTokenSessao();

  const baseLancamento = {
    tipo: "despesa",
    status: "pago",
    id_conta: 1,
    descricao: "Mercado",
    valor: "10.00",
    data_lancamento: "2026-01-15",
  };

  const casos = [
    {
      nome: "conta com nome em array",
      metodo: "POST",
      rota: "/api/contas",
      corpo: { nome: ["Carteira"], tipo: "dinheiro", saldo_inicial: 0 },
    },
    {
      nome: "conta com saldo em array",
      metodo: "POST",
      rota: "/api/contas",
      corpo: { nome: "Carteira", tipo: "dinheiro", saldo_inicial: [10] },
    },
    {
      nome: "conta com nome acima de 100 caracteres",
      metodo: "POST",
      rota: "/api/contas",
      corpo: {
        nome: "x".repeat(101),
        tipo: "dinheiro",
        saldo_inicial: "10",
      },
    },
    {
      nome: "edição de conta com ID não numérico",
      metodo: "PUT",
      rota: "/api/contas/abc",
      corpo: { nome: "Carteira", tipo: "dinheiro" },
    },
    {
      nome: "lançamento com conta em array",
      metodo: "POST",
      rota: "/api/lancamentos",
      corpo: { ...baseLancamento, id_conta: [1] },
    },
    {
      nome: "lançamento com valor em array",
      metodo: "POST",
      rota: "/api/lancamentos",
      corpo: { ...baseLancamento, valor: [10] },
    },
    {
      nome: "lançamento com data em array",
      metodo: "POST",
      rota: "/api/lancamentos",
      corpo: { ...baseLancamento, data_lancamento: ["2026-01-15"] },
    },
    {
      nome: "lançamento com descrição em array",
      metodo: "POST",
      rota: "/api/lancamentos",
      corpo: { ...baseLancamento, descricao: ["Mercado"] },
    },
    {
      nome: "lançamento com observação longa demais",
      metodo: "POST",
      rota: "/api/lancamentos",
      corpo: { ...baseLancamento, observacao: "x".repeat(1001) },
    },
    {
      nome: "lançamento com categoria em array",
      metodo: "POST",
      rota: "/api/lancamentos",
      corpo: { ...baseLancamento, id_categoria: [1] },
    },
    {
      nome: "compra com categoria em array",
      metodo: "POST",
      rota: "/api/compras-cartao/compras",
      corpo: {
        id_cartao: 1,
        id_categoria: [1],
        descricao: "Compra",
        valor_total: "100.00",
        quantidade_parcelas: 1,
        data_compra: "2026-01-10",
      },
    },
    {
      nome: "compra com quantidade em array",
      metodo: "POST",
      rota: "/api/compras-cartao/compras",
      corpo: {
        id_cartao: 1,
        descricao: "Compra",
        valor_total: "100.00",
        quantidade_parcelas: [1],
        data_compra: "2026-01-10",
      },
    },
    {
      nome: "assinatura com nome em array",
      metodo: "POST",
      rota: "/api/assinaturas",
      corpo: {
        nome: ["Netflix"],
        id_cartao: 1,
        valor: "39.90",
        periodicidade: "mensal",
        data_primeira_cobranca: "2026-01-20",
      },
    },
    {
      nome: "assinatura com data em array",
      metodo: "POST",
      rota: "/api/assinaturas",
      corpo: {
        nome: "Netflix",
        id_cartao: 1,
        valor: "39.90",
        periodicidade: "mensal",
        data_primeira_cobranca: ["2026-01-20"],
      },
    },
    {
      nome: "meta com valor objetivo em array",
      metodo: "POST",
      rota: "/api/metas",
      corpo: {
        nome: "Reserva",
        valor_objetivo: [1000],
        data_inicio: "2026-01-01",
      },
    },
    {
      nome: "meta com data limite em array",
      metodo: "POST",
      rota: "/api/metas",
      corpo: {
        nome: "Reserva",
        valor_objetivo: "1000",
        data_inicio: "2026-01-01",
        data_limite: ["2026-12-31"],
      },
    },
    {
      nome: "edição de meta com descrição longa demais",
      metodo: "PUT",
      rota: "/api/metas/1",
      corpo: {
        nome: "Reserva",
        valor_objetivo: "1000",
        descricao: "x".repeat(1001),
      },
    },
    {
      nome: "investimento com taxa em array",
      metodo: "POST",
      rota: "/api/investimentos",
      corpo: {
        nome: "CDB",
        tipo: "renda_fixa",
        modalidade_rendimento: "prefixado",
        taxa_juros: [10],
        periodicidade_taxa: "anual",
      },
    },
    {
      nome: "movimentação de investimento com valor em array",
      metodo: "POST",
      rota: "/api/investimentos/1/movimentacoes",
      corpo: {
        tipo: "aporte",
        valor: [100],
        data_movimentacao: "2026-01-10",
      },
    },
    {
      nome: "relatório com data duplicada (array)",
      metodo: "GET",
      rota: "/api/relatorios?data_inicio=2026-01-01&data_inicio=2026-01-02",
    },
    {
      nome: "relatório com conta duplicada (array)",
      metodo: "GET",
      rota: "/api/relatorios?id_conta=1&id_conta=2",
    },
    {
      nome: "movimentações com filtro duplicado (array)",
      metodo: "GET",
      rota: "/api/lancamentos?tipo=receita&tipo=despesa",
    },
  ];

  try {
    await comApp(async (url) => {
      for (const caso of casos) {
        const resposta = await fetch(`${url}${caso.rota}`, {
          method: caso.metodo,
          headers: {
            "Content-Type": "application/json",
            Cookie: `sessao=${token}`,
            Origin: url,
          },
          body: caso.corpo ? JSON.stringify(caso.corpo) : undefined,
        });

        assert.equal(resposta.status, 400, caso.nome);
        const corpo = await resposta.json();
        assert.ok(corpo.erro || corpo.mensagem, caso.nome);
      }
    });

    assert.equal(
      restaurador.chamadas.length,
      0,
      "Validações devem ocorrer antes de qualquer acesso ao banco",
    );
  } finally {
    restaurador.restaurar();
  }
});

// =========================================================
// RATE LIMIT
// =========================================================

test("limitadores independentes não compartilham contagem para o mesmo IP", () => {
  const limitadorA = criarLimitador({
    max: 1,
    janelaMs: 60 * 1000,
    mensagem: "A",
  });
  const limitadorB = criarLimitador({
    max: 1,
    janelaMs: 60 * 1000,
    mensagem: "B",
  });

  function simular(limitador) {
    const headers = {};
    const res = {
      statusCode: 200,
      body: null,
      setHeader(chave, valor) {
        headers[chave] = valor;
      },
      status(codigo) {
        this.statusCode = codigo;
        return this;
      },
      json(conteudo) {
        this.body = conteudo;
        return this;
      },
    };
    let next = false;

    limitador({ ip: "10.0.0.1" }, res, () => {
      next = true;
    });

    return { res, headers, next };
  }

  assert.equal(simular(limitadorA).next, true);
  const bloqueadaA = simular(limitadorA);
  assert.equal(bloqueadaA.next, false);
  assert.equal(bloqueadaA.res.statusCode, 429);
  assert.ok(bloqueadaA.headers["Retry-After"]);

  const permitidaB = simular(limitadorB);
  assert.equal(permitidaB.next, true);
  assert.equal(permitidaB.res.statusCode, 200);
});

// =========================================================
// NOTÍCIAS E URLS EXTERNAS
// =========================================================

test("notícias descartam links/imagens não HTTP(S) e tratam falha externa sem vazar detalhes", async () => {
  const originalFetch = global.fetch;
  const fetchLocal = originalFetch;
  const originalApiKey = process.env.NEWSDATA_API_KEY;
  process.env.NEWSDATA_API_KEY = "chave-teste";

  const token = gerarTokenSessao();
  const restaurador = instalarPoolFalso();
  let modo = "sucesso";

  global.fetch = async (url, opcoes) => {
    assert.match(String(url), /^https:\/\/newsdata\.io\//);
    assert.ok(opcoes && opcoes.signal, "fetch externo deve ter timeout");

    if (modo === "falha") {
      throw new Error("SEGREDO_UPSTREAM_NEWSDATA");
    }

    if (modo === "resultados-invalidos") {
      return {
        ok: true,
        async json() {
          return { status: "success", results: "nao-eh-array" };
        },
      };
    }

    return {
      ok: true,
      async json() {
        return {
          status: "success",
          results: [
            {
              title: "Economia brasileira cresce",
              url: "javascript:alert(1)",
              image_url: "data:image/svg+xml,<svg onload=alert(1)>",
              meta_description: "<script>alert(1)</script>",
              source: { name: "Fonte" },
              media: { image_url: "https://cdn.exemplo.com/noticia.jpg" },
              published_at: "2026-01-10",
            },
            {
              title: "Notícia sem termo financeiro",
              url: "https://exemplo.com/noticia",
            },
          ],
        };
      },
    };
  };

  try {
    await comApp(async (url) => {
      const sucesso = await fetchLocal(`${url}/api/noticias`, {
        headers: { Cookie: `sessao=${token}` },
      });

      assert.equal(sucesso.status, 200);
      const dados = await sucesso.json();
      assert.equal(dados.noticias.length, 1);
      assert.equal(dados.noticias[0].link, "");
      assert.equal(dados.noticias[0].imagem, "https://cdn.exemplo.com/noticia.jpg");

      modo = "resultados-invalidos";
      const vazio = await fetchLocal(`${url}/api/noticias`, {
        headers: { Cookie: `sessao=${token}` },
      });
      assert.equal(vazio.status, 200);
      assert.deepEqual((await vazio.json()).noticias, []);

      modo = "falha";
      const erro = await semLogsDeErro(() =>
        fetchLocal(`${url}/api/noticias`, {
          headers: { Cookie: `sessao=${token}` },
        }),
      );
      assert.equal(erro.status, 502);
      const corpoErro = await erro.json();
      assert.doesNotMatch(JSON.stringify(corpoErro), /SEGREDO_UPSTREAM_NEWSDATA/);
    });
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) {
      delete process.env.NEWSDATA_API_KEY;
    } else {
      process.env.NEWSDATA_API_KEY = originalApiKey;
    }
    restaurador.restaurar();
  }
});

// =========================================================
// UTILITÁRIOS E VERIFICAÇÕES ESTÁTICAS
// =========================================================

test("normalizarUrlAplicacao aceita apenas http(s) sem credenciais e retorna origem", () => {
  assert.equal(
    normalizarUrlAplicacao("https://financas.exemplo.com/app?x=1#y"),
    "https://financas.exemplo.com",
  );
  assert.equal(
    normalizarUrlAplicacao("http://localhost:3000/"),
    "http://localhost:3000",
  );
  assert.equal(normalizarUrlAplicacao("javascript:alert(1)"), null);
  assert.equal(normalizarUrlAplicacao("https://user:pass@exemplo.com"), null);
  assert.equal(normalizarUrlAplicacao(""), null);
  assert.equal(normalizarUrlAplicacao(123), null);
});

test("escaparHtml neutraliza caracteres perigosos", () => {
  assert.equal(
    escaparHtml(`<img src=x onerror="alert('x')">&`),
    "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;",
  );
  assert.equal(escaparHtml(null), "");
});

test("frontend não usa alert/confirm/prompt e não carrega scripts de CDN", () => {
  for (const arquivo of listarArquivos("frontend", ".js")) {
    if (arquivo.includes("vendor")) {
      continue;
    }

    const conteudo = removerComentarios(fs.readFileSync(path.join(RAIZ, arquivo), "utf8"));
    assert.doesNotMatch(
      conteudo,
      /\b(?:alert|confirm|prompt)\s*\(/,
      `${arquivo} não deve usar alert/confirm/prompt`,
    );
  }

  for (const arquivo of listarArquivos("frontend", ".html")) {
    const conteudo = fs.readFileSync(path.join(RAIZ, arquivo), "utf8");
    assert.doesNotMatch(
      conteudo,
      /<script[^>]+src=["']https?:/i,
      `${arquivo} não deve carregar scripts externos`,
    );
    assert.doesNotMatch(conteudo, /cdn\.jsdelivr\.net/i, arquivo);
  }

  assert.ok(
    fs.existsSync(path.join(RAIZ, "frontend", "vendor", "chart.umd.min.js")),
    "Chart.js deve estar vendorizado localmente",
  );
});

test("backend não interpola dados de requisição diretamente em SQL e ignora .env", () => {
  for (const arquivo of listarArquivos("backend", ".js")) {
    const conteudo = fs.readFileSync(path.join(RAIZ, arquivo), "utf8");
    assert.doesNotMatch(
      conteudo,
      /\$\{\s*req\./,
      `${arquivo} não deve interpolar req.* em template string`,
    );
    assert.doesNotMatch(
      conteudo,
      /(execute|query)\s*\(\s*[`"'][^`"']*[`"']\s*\+/,
      `${arquivo} não deve concatenar SQL diretamente`,
    );
  }

  const gitignore = fs.readFileSync(path.join(RAIZ, ".gitignore"), "utf8");
  assert.match(gitignore, /^\.env\s*$/m);
  assert.match(gitignore, /^backend\/\.env\s*$/m);

  const envExample = fs.readFileSync(path.join(RAIZ, ".env.example"), "utf8");
  assert.doesNotMatch(envExample, /re_[A-Za-z0-9]{20,}/);
  assert.doesNotMatch(envExample, /JWT_SECRET=.{32,}/);
  assert.match(envExample, /JWT_SECRET=\s*$/m);
});

// =========================================================
// HARDENING ADICIONAL
// =========================================================

test("interpretarTrustProxy converte valores seguros para o Express", () => {
  assert.equal(interpretarTrustProxy(undefined), false);
  assert.equal(interpretarTrustProxy(""), false);
  assert.equal(interpretarTrustProxy("false"), false);
  assert.equal(interpretarTrustProxy("0"), false);
  assert.equal(interpretarTrustProxy("off"), false);
  assert.equal(interpretarTrustProxy("true"), true);
  assert.equal(interpretarTrustProxy("on"), true);
  assert.equal(interpretarTrustProxy("1"), 1);
  assert.equal(interpretarTrustProxy("2"), 2);
  assert.equal(interpretarTrustProxy("loopback"), "loopback");
  assert.equal(
    interpretarTrustProxy("10.0.0.0/8, 192.168.0.0/16"),
    "10.0.0.0/8, 192.168.0.0/16",
  );

  const original = process.env.TRUST_PROXY;

  try {
    process.env.TRUST_PROXY = "1";
    assert.equal(criarApp().get("trust proxy"), 1);

    delete process.env.TRUST_PROXY;
    assert.equal(criarApp().get("trust proxy"), false);
  } finally {
    if (original === undefined) {
      delete process.env.TRUST_PROXY;
    } else {
      process.env.TRUST_PROXY = original;
    }
  }
});

test("respostas removem X-Powered-By, restringem estilos e bloqueiam dotfiles", async () => {
  await comApp(async (url) => {
    const api = await fetch(`${url}/api/status`);
    assert.equal(api.headers.get("x-powered-by"), null);

    const csp = api.headers.get("content-security-policy");
    assert.ok(csp);
    assert.match(csp, /style-src 'self'/);
    assert.doesNotMatch(csp, /style-src[^;]*unsafe-inline/);
    assert.match(csp, /script-src-attr 'none'/);
    assert.match(csp, /form-action 'self'/);
    assert.match(csp, /base-uri 'self'/);
    assert.match(csp, /object-src 'none'/);

    const dotfile = await fetch(`${url}/.env`);
    assert.equal(dotfile.status, 404);
  });
});

test("validarConfiguracaoBanco exige variáveis obrigatórias, porta válida e senha em produção", () => {
  const problemasVazios = validarConfiguracaoBanco({});
  assert.ok(problemasVazios.some((m) => /DB_HOST/.test(m)));
  assert.ok(problemasVazios.some((m) => /DB_USER/.test(m)));
  assert.ok(problemasVazios.some((m) => /DB_NAME/.test(m)));

  const portaInvalida = validarConfiguracaoBanco({
    DB_HOST: "db",
    DB_USER: "usuario",
    DB_NAME: "banco",
    DB_PORT: "99999",
  });
  assert.ok(portaInvalida.some((m) => /DB_PORT/.test(m)));

  assert.deepEqual(
    validarConfiguracaoBanco({
      DB_HOST: "db",
      DB_USER: "usuario",
      DB_NAME: "banco",
      DB_PORT: "3306",
      NODE_ENV: "production",
    }),
    ["DB_PASSWORD é obrigatória em produção."],
  );

  assert.deepEqual(
    validarConfiguracaoBanco({
      DB_HOST: "db",
      DB_USER: "usuario",
      DB_NAME: "banco",
      DB_PORT: "3306",
      NODE_ENV: "production",
      DB_PASSWORD: "segredo",
    }),
    [],
  );

  const config = obterConfiguracaoBanco({
    DB_HOST: "db",
    DB_USER: "usuario",
    DB_PASSWORD: "segredo",
    DB_NAME: "banco",
    DB_PORT: "3307",
  });
  assert.equal(config.port, 3307);
  assert.equal(config.ssl, undefined);
});

test("DB_SSL habilita TLS validando certificado e aceita CA própria", () => {
  const arquivoCa = path.join(
    os.tmpdir(),
    `leon-ca-teste-${process.pid}-${Date.now()}.pem`,
  );

  fs.writeFileSync(
    arquivoCa,
    "-----BEGIN CERTIFICATE-----\nTESTE\n-----END CERTIFICATE-----\n",
  );

  try {
    assert.deepEqual(
      obterConfiguracaoBanco({
        DB_HOST: "db",
        DB_USER: "usuario",
        DB_PASSWORD: "segredo",
        DB_NAME: "banco",
        DB_SSL: "true",
      }).ssl,
      { rejectUnauthorized: true },
    );

    const ssl = obterSslBanco({ DB_SSL: "required", DB_SSL_CA: arquivoCa });
    assert.equal(ssl.rejectUnauthorized, true);
    assert.match(ssl.ca, /BEGIN CERTIFICATE/);

    assert.equal(obterSslBanco({ DB_SSL: "false" }), undefined);
    assert.equal(obterSslBanco({}), undefined);
    assert.equal(
      obterSslBanco({ DB_SSL: "true", DB_SSL_REJECT_UNAUTHORIZED: "false" })
        .rejectUnauthorized,
      false,
    );
  } finally {
    fs.unlinkSync(arquivoCa);
  }
});

test("validação de senha aplica política forte e respeita o limite de 72 bytes UTF-8 do bcrypt", async () => {
  assert.equal(senhaValida("Cacau-Forte-4821"), true);
  assert.equal(senhaValida("a".repeat(12)), false);
  assert.equal(senhaValida("a".repeat(12) + "1"), true);
  assert.equal(senhaValida("a".repeat(72) + "1"), false);
  assert.equal(senhaValida("a".repeat(11) + "1"), true);
  assert.equal(senhaValida("a".repeat(10) + "1"), false);
  assert.equal(senhaValida("123456789012"), false);
  assert.equal(senhaValida("Abcdefghijkl"), false);
  assert.equal(senhaValida("Senha1234567"), false);
  assert.equal(senhaValida("é".repeat(35) + "1"), true);
  assert.equal(senhaValida("é".repeat(35) + "12"), true);
  assert.equal(senhaValida("é".repeat(36) + "1"), false);
  assert.equal(senhaDentroDoLimite("é".repeat(36)), true);
  assert.equal(senhaDentroDoLimite("é".repeat(37)), false);

  const restaurador = instalarPoolFalso();
  const senhaMultibyte = "é".repeat(37); // 37 caracteres, 74 bytes

  try {
    await comApp(async (url) => {
      const casos = [
        [
          "cadastro multibyte",
          "/api/auth/cadastro",
          { nome: "Maria", email: "maria@exemplo.com", senha: senhaMultibyte },
        ],
        [
          "cadastro ASCII longo",
          "/api/auth/cadastro",
          {
            nome: "Maria",
            email: "maria@exemplo.com",
            senha: "a".repeat(73),
          },
        ],
        [
          "redefinição multibyte",
          "/api/auth/redefinir-senha",
          { token: "a".repeat(64), senha: senhaMultibyte },
        ],
        [
          "login multibyte",
          "/api/auth/login",
          { email: "maria@exemplo.com", senha: senhaMultibyte },
        ],
      ];

      for (const [nome, rota, corpo] of casos) {
        const resposta = await fetch(`${url}${rota}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: url },
          body: JSON.stringify(corpo),
        });

        assert.equal(resposta.status, 400, nome);
      }
    });

    assert.equal(
      restaurador.chamadas.length,
      0,
      "Senhas fora do limite devem ser rejeitadas antes do banco",
    );
  } finally {
    restaurador.restaurar();
  }
});

test("hash fictício de login é um bcrypt válido de custo 12", () => {
  const fonte = fs.readFileSync(
    path.join(RAIZ, "backend", "routes", "auth.js"),
    "utf8",
  );
  const correspondencia = fonte.match(
    /HASH_SENHA_FICTICIO\s*=\s*\n?\s*"([^"]+)"/,
  );

  assert.ok(correspondencia, "HASH_SENHA_FICTICIO não encontrado");
  const hash = correspondencia[1];

  assert.match(hash, /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/);
  assert.equal(hash.length, 60);
  assert.equal(bcrypt.getRounds(hash), 12);
});

test("exportação LGPD exige senha, usa verificarSessao e colunas explícitas", async () => {
  const consultasExportacao = [];

  const usuarioExportacao = {
    id_usuario: 42,
    nome: "Maria",
    email: "maria@exemplo.com",
    data_cadastro: "2026-01-01 10:00:00",
    status: "ativo",
    termos_aceitos_em: "2026-12-29 12:00:00",
    termos_versao: VERSAO_TERMOS,
    email_verificado_em: "2026-12-29 12:00:00",
    totp_ativo: 0,
    senha_hash: SENHA_HASH,
    totp_segredo: null,
    totp_codigos_recuperacao: null,
    totp_ultimo_passo: null,
  };

  const restaurador = instalarPoolFalso({
    aoExecutar: async (sql) => {
      const texto = String(sql);

      if (
        /FROM usuarios\s+WHERE id_usuario = \? AND status = 'ativo'/i.test(
          texto,
        )
      ) {
        return [[usuarioExportacao]];
      }

      if (/FROM `contas`/i.test(texto)) {
        consultasExportacao.push(texto);
        return [
          [
            {
              id_conta: 1,
              id_usuario: 42,
              nome: "Conta principal",
              senha_hash: "nao-deve-sair",
              totp_segredo: "nao-deve-sair",
            },
          ],
        ];
      }

      if (/FROM `[a-z_]+` WHERE id_usuario = \?/i.test(texto)) {
        consultasExportacao.push(texto);
        return [[]];
      }

      if (/FROM historico_metas/i.test(texto)) {
        return [[]];
      }

      throw new Error(`SQL inesperado na exportação: ${texto}`);
    },
  });

  try {
    await comApp(async (url) => {
      const token = gerarTokenSessao({ idUsuario: 42 });

      const semSenha = await fetch(`${url}/api/auth/exportar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: url,
          Cookie: `sessao=${token}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(semSenha.status, 400);
      assert.equal(consultasExportacao.length, 0);

      const senhaErrada = await fetch(`${url}/api/auth/exportar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: url,
          Cookie: `sessao=${token}`,
        },
        body: JSON.stringify({ senha: "Senha-Errada-999" }),
      });
      assert.equal(senhaErrada.status, 401);
      assert.equal(consultasExportacao.length, 0);

      const getAntigo = await fetch(`${url}/api/auth/exportar`, {
        headers: { Cookie: `sessao=${token}` },
      });
      assert.equal(getAntigo.status, 404);

      const resposta = await fetch(`${url}/api/auth/exportar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: url,
          Cookie: `sessao=${token}`,
        },
        body: JSON.stringify({ senha: "Cacau-Forte-4821" }),
      });

      assert.equal(resposta.status, 200);
      assert.match(resposta.headers.get("cache-control") || "", /no-store/i);

      const corpo = await resposta.json();
      assert.equal(corpo.usuario.id_usuario, 42);
      assert.equal(corpo.dados.contas[0].nome, "Conta principal");
      const serializado = JSON.stringify(corpo);
      assert.doesNotMatch(serializado, /senha_hash|totp_segredo/);
      assert.doesNotMatch(serializado, /nao-deve-sair/);

      assert.ok(consultasExportacao.length >= 15);
      for (const consulta of consultasExportacao) {
        assert.doesNotMatch(consulta, /SELECT\s+\*/i);
        assert.doesNotMatch(
          consulta,
          /senha_hash|totp_segredo|totp_codigos_recuperacao/,
        );
      }
    });
  } finally {
    restaurador.restaurar();
  }
});

test("cookie de sessão recebe Secure em produção", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";

  const hash = bcrypt.hashSync("Cacau-Forte-4821", 4);
  const restaurador = instalarPoolFalso({
    aoExecutar: async (sql) => {
      if (/FROM usuarios\s+WHERE email = \?/i.test(String(sql))) {
        return [
          [
            {
              id_usuario: 7,
              nome: "Maria",
              email: "maria@exemplo.com",
              senha_hash: hash,
            },
          ],
        ];
      }

      throw new Error("SQL inesperado no login");
    },
  });

  try {
    await comApp(async (url) => {
      const resposta = await fetch(`${url}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: url },
        body: JSON.stringify({
          email: "maria@exemplo.com",
          senha: "Cacau-Forte-4821",
        }),
      });

      assert.equal(resposta.status, 200);

      const setCookie = resposta.headers.getSetCookie
        ? resposta.headers.getSetCookie()
        : [resposta.headers.get("set-cookie")];
      const cookieSessao = setCookie.find((valor) =>
        String(valor).startsWith("sessao="),
      );

      assert.ok(cookieSessao);
      assert.match(cookieSessao, /;\s*Secure/i);
      assert.match(cookieSessao, /HttpOnly/i);
      assert.match(cookieSessao, /SameSite=Strict/i);
    });
  } finally {
    restaurador.restaurar();
    process.env.NODE_ENV = originalNodeEnv;
  }
});

test("processador de assinaturas pode ser iniciado e encerrado graciosamente", async () => {
  const originalQuery = pool.query;
  const originalConsoleLog = console.log;
  let consultas = 0;

  pool.query = async () => {
    consultas += 1;
    return [[]];
  };
  console.log = () => {};

  try {
    const {
      iniciarProcessadorAssinaturas,
      pararProcessadorAssinaturas,
    } = require("../backend/services/processar-assinaturas");

    iniciarProcessadorAssinaturas();
    await pararProcessadorAssinaturas();

    assert.equal(consultas, 1);

    // Chamar novamente não deve reativar o processamento.
    await pararProcessadorAssinaturas();
    assert.equal(consultas, 1);
  } finally {
    pool.query = originalQuery;
    console.log = originalConsoleLog;
  }
});
