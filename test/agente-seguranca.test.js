const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

process.env.JWT_SECRET = "chave-de-teste-agente-seguranca-1234567890";
process.env.NODE_ENV = "test";
process.env.DB_PASSWORD = "SenhaBancoSuperSecreta987";
process.env.NEWSDATA_API_KEY = "chave-news-secreta-123";

const express = require("express");
const { criarApp } = require("../backend/app");
const {
  agenteSeguranca,
  limparDados,
  redigirSegredos,
} = require("../backend/middleware/agente-seguranca");

const RAIZ = path.join(__dirname, "..");
const SEGREDO_BANCO = process.env.DB_PASSWORD;
const SEGREDO_NEWS = process.env.NEWSDATA_API_KEY;

async function comServidor(app, callback) {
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

function requisitarRaw(url, { method = "GET", caminho = "/", headers = {} } = {}) {
  return new Promise((resolver, rejeitar) => {
    const requisicao = http.request(
      url,
      { method, path: caminho, headers },
      (resposta) => {
        const partes = [];

        resposta.on("data", (parte) => partes.push(parte));
        resposta.on("end", () => {
          const texto = Buffer.concat(partes).toString("utf8");
          let corpo = null;

          try {
            corpo = JSON.parse(texto);
          } catch (erro) {
            corpo = texto;
          }

          resolver({
            status: resposta.statusCode,
            headers: resposta.headers,
            corpo,
          });
        });
      },
    );

    requisicao.on("error", rejeitar);
    requisicao.end();
  });
}

async function capturarEventos(callback) {
  const original = console.warn;
  const eventos = [];

  console.warn = (...argumentos) => {
    eventos.push(argumentos.join(" "));
  };

  try {
    const resultado = await callback(eventos);
    return { resultado, eventos };
  } finally {
    console.warn = original;
  }
}

test("agente redige campos sensíveis e valores de segredos em respostas JSON", () => {
  const dados = {
    ok: true,
    usuario: {
      id_usuario: 7,
      nome: "Maria",
      senha_hash: "$2b$12$hash",
      senha: "SenhaEmTexto",
      token: "token-secreto",
      accessToken: "outro-token",
      api_key: "chave",
      authorization: "Bearer abc",
      cookie: "sessao=abc",
    },
    mensagem: `falha ao conectar com ${SEGREDO_BANCO}`,
    lista: [
      { password: "senha", texto: `chave=${SEGREDO_NEWS}` },
      { privateKey: "-----BEGIN PRIVATE KEY-----" },
    ],
  };

  const estado = { campoRemovido: false, valorRedigido: false, campos: [] };
  const limpo = limparDados(dados, [SEGREDO_BANCO, SEGREDO_NEWS], estado, new WeakSet());
  const serializado = JSON.stringify(limpo);

  assert.equal(limpo.ok, true);
  assert.equal(limpo.usuario.id_usuario, 7);
  assert.equal(limpo.usuario.nome, "Maria");
  assert.equal(estado.campoRemovido, true);
  assert.equal(estado.valorRedigido, true);
  assert.doesNotMatch(serializado, /senha_hash|token-secreto|outro-token|Bearer abc|sessao=abc|SenhaEmTexto/);
  assert.doesNotMatch(serializado, new RegExp(SEGREDO_BANCO));
  assert.doesNotMatch(serializado, new RegExp(SEGREDO_NEWS));
  assert.match(serializado, /\[conteúdo sensível removido\]/);

  assert.equal(redigirSegredos(`x ${SEGREDO_BANCO} y`), "x [conteúdo sensível removido] y");
});

test("redigirSegredos cobre TOTP_ENCRYPTION_KEY e variaveis com _KEY", () => {
  const originalTotp = process.env.TOTP_ENCRYPTION_KEY;
  const originalChave = process.env.SERVICO_KEY_SENSIVEL;
  const segredoTotp = "segredo-totp-teste-1234567890";
  const segredoChave = "chave-generica-teste-0987654321";

  process.env.TOTP_ENCRYPTION_KEY = segredoTotp;
  process.env.SERVICO_KEY_SENSIVEL = segredoChave;

  try {
    const redigido = redigirSegredos(
      `totp=${segredoTotp} key=${segredoChave}`,
    );
    assert.ok(!redigido.includes(segredoTotp));
    assert.ok(!redigido.includes(segredoChave));
    assert.match(redigido, /\[conteúdo sensível removido\]/);
  } finally {
    if (originalTotp === undefined) {
      delete process.env.TOTP_ENCRYPTION_KEY;
    } else {
      process.env.TOTP_ENCRYPTION_KEY = originalTotp;
    }
    if (originalChave === undefined) {
      delete process.env.SERVICO_KEY_SENSIVEL;
    } else {
      process.env.SERVICO_KEY_SENSIVEL = originalChave;
    }
  }
});

test("limparDados trata referências circulares sem lançar erro", () => {
  const dados = { nome: "ok" };
  dados.self = dados;

  const estado = { campoRemovido: false, valorRedigido: false, campos: [] };
  const limpo = limparDados(dados, [], estado, new WeakSet());

  assert.equal(limpo.nome, "ok");
  assert.equal(limpo.self, null);
});

test("respostas customizadas com campos/segredos sensíveis são redigidas ou bloqueadas", async () => {
  const app = express();
  app.use(agenteSeguranca);
  app.get("/vazar-json", (req, res) => {
    res.json({
      ok: true,
      senha_hash: "hash",
      usuario: { nome: "Maria", token: "abc" },
      detalhe: { password: "y" },
      texto: `segredo ${SEGREDO_BANCO}`,
    });
  });
  app.get("/vazar-texto", (req, res) => {
    res.send(`falha: ${SEGREDO_BANCO}`);
  });
  app.get("/vazar-binario", (req, res) => {
    res.type("application/pdf").send(Buffer.from(`PDF ${SEGREDO_NEWS}`));
  });
  app.get("/normal", (req, res) => {
    res.json({ ok: true, valor: 123 });
  });

  await capturarEventos(async (eventos) => {
    await comServidor(app, async (url) => {
      const json = await fetch(`${url}/vazar-json`);
      assert.equal(json.status, 200);
      const dados = await json.json();
      const texto = JSON.stringify(dados);

      assert.equal(dados.ok, true);
      assert.equal(dados.usuario.nome, "Maria");
      assert.doesNotMatch(texto, /senha_hash|"token"|"password"/);
      assert.doesNotMatch(texto, new RegExp(SEGREDO_BANCO));
      assert.match(texto, /\[conteúdo sensível removido\]/);

      const textoResposta = await fetch(`${url}/vazar-texto`);
      assert.equal(textoResposta.status, 500);
      const erroTexto = await textoResposta.text();
      assert.doesNotMatch(erroTexto, new RegExp(SEGREDO_BANCO));
      assert.match(erroTexto, /Erro interno do servidor/);

      const binario = await fetch(`${url}/vazar-binario`);
      assert.equal(binario.status, 500);
      assert.doesNotMatch(await binario.text(), new RegExp(SEGREDO_NEWS));

      const normal = await fetch(`${url}/normal`);
      assert.equal(normal.status, 200);
      assert.deepEqual(await normal.json(), { ok: true, valor: 123 });
    });

    assert.ok(eventos.some((evento) => evento.includes("resposta_redigida")));
    assert.ok(eventos.some((evento) => evento.includes("vazamento_bloqueado")));
    assert.ok(eventos.every((evento) => !evento.includes(SEGREDO_BANCO)));
    assert.ok(eventos.every((evento) => !evento.includes(SEGREDO_NEWS)));
  });
});

test("agente bloqueia varreduras, traversal, SQLi e agentes suspeitos sem afetar o site", async () => {
  const app = criarApp();

  await capturarEventos(async () => {
    await comServidor(app, async (url) => {
      const rotasBloqueadas = [
        "/.env",
        "/.git/config",
        "/backend/app.js",
        "/database.sql",
        "/package.json",
        "/wp-admin",
        "/phpmyadmin",
        "/backup.zip",
        "/config.pem",
      ];

      for (const rota of rotasBloqueadas) {
        const resposta = await fetch(`${url}${rota}`);
        assert.equal(resposta.status, 404, rota);
        assert.doesNotMatch(await resposta.text(), /backend|senha|DB_/i, rota);
      }

      const traversal = await requisitarRaw(url, {
        caminho: "/%2e%2e/package.json",
      });
      assert.equal(traversal.status, 404);

      const traversalDuplo = await requisitarRaw(url, {
        caminho: "/%252e%252e%2fbackend%2fapp.js",
      });
      assert.equal(traversalDuplo.status, 404);

      const marcador = await requisitarRaw(url, {
        caminho: "/index.html",
      });
      assert.equal(marcador.status, 200);
      assert.match(String(marcador.corpo), /Leon/);

      const sqli = await fetch(
        `${url}/api/status?filtro=${encodeURIComponent("1 union select * from usuarios")}`,
      );
      assert.equal(sqli.status, 403);

      const xss = await fetch(
        `${url}/api/status?nome=${encodeURIComponent("<script>alert(1)</script>")}`,
      );
      assert.equal(xss.status, 403);

      const sqlmap = await fetch(`${url}/api/status`, {
        headers: { "User-Agent": "sqlmap/1.8" },
      });
      assert.equal(sqlmap.status, 403);

      const trace = await requisitarRaw(url, { method: "TRACE" });
      assert.equal(trace.status, 405);
      assert.match(String(trace.headers.allow), /GET/);

      const normal = await fetch(`${url}/api/status`);
      assert.equal(normal.status, 200);
      assert.deepEqual(await normal.json(), { sistema: "Leon$", status: "online" });
    });
  });
});

test("verificação estática de segredos passa sem encontrar vazamentos", () => {
  const resultado = spawnSync(
    process.execPath,
    [path.join(RAIZ, "scripts", "verificar-seguranca.js")],
    { cwd: RAIZ, encoding: "utf8" },
  );

  assert.equal(resultado.status, 0, resultado.stderr);
  assert.match(resultado.stdout, /nenhum segredo ou vazamento encontrado/);
});
