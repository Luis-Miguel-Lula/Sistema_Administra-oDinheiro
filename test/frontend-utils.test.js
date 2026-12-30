const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");

const {
  moedaBRL,
  dataBR,
  escaparHTML,
  numeroMonetario,
} = require("../frontend/js/formatacao.js");

const { requisicao, ErroApi } = require("../frontend/js/api.js");

test("escaparHTML neutraliza caracteres que permitem injeção de HTML", () => {
  assert.equal(
    escaparHTML('<img src=x onerror=alert(1)>'),
    "&lt;img src=x onerror=alert(1)&gt;",
  );
  assert.equal(
    escaparHTML(`Tom & "Jerry" 's`),
    "Tom &amp; &quot;Jerry&quot; &#39;s",
  );
  assert.equal(escaparHTML(null), "");
  assert.equal(escaparHTML(undefined), "");
});

test("moedaBRL formata valores em reais no padrão brasileiro", () => {
  assert.equal(moedaBRL(1234.5), "R$ 1.234,50");
  assert.equal(moedaBRL(0), "R$ 0,00");
  assert.equal(moedaBRL(-45.9), "-R$ 45,90");
  assert.equal(moedaBRL("valor inválido"), "R$ 0,00");
});

test("dataBR converte data ISO para dd/mm/aaaa sem deslocamento de fuso", () => {
  assert.equal(dataBR("2026-12-25"), "25/12/2026");
  assert.equal(dataBR("2026-01-01T00:00:00.000Z"), "01/01/2026");
  assert.equal(dataBR(""), "");
  assert.equal(dataBR("data inválida"), "");
});

test("numeroMonetario interpreta valores no formato brasileiro", () => {
  assert.equal(numeroMonetario("1.234,50"), 1234.5);
  assert.equal(numeroMonetario("R$ 1.234,50"), 1234.5);
  assert.equal(numeroMonetario("R$ 1.234,50"), 1234.5);
  assert.equal(numeroMonetario("45,90"), 45.9);
  assert.equal(numeroMonetario("1.234.567"), 1234567);
  assert.equal(numeroMonetario(12.5), 12.5);
  assert.ok(Number.isNaN(numeroMonetario("")));
  assert.ok(Number.isNaN(numeroMonetario("abc")));
});

test("tokens.css define os tokens obrigatórios da identidade Leon$", () => {
  const tokens = fs.readFileSync(
    path.join(raiz, "frontend", "css", "tokens.css"),
    "utf8",
  );

  assert.match(tokens, /--cor-tigre:\s*#E58133;/);
  assert.match(tokens, /--cor-carvao:\s*#2F2524;/);
  assert.match(tokens, /--fonte-display:[^;]*Fraunces/);
  assert.match(tokens, /--cor-foco:\s*#E58133;/);
});

test("fontes OFL self-hosted estão presentes em assets/fonts", () => {
  const fontes = [
    "fraunces-600.woff2",
    "instrument-sans-400.woff2",
    "instrument-sans-600.woff2",
    "caveat-600.woff2",
  ];

  for (const fonte of fontes) {
    const caminho = path.join(raiz, "frontend", "assets", "fonts", fonte);
    assert.ok(fs.existsSync(caminho), `Fonte ausente: ${fonte}`);
    assert.ok(
      fs.statSync(caminho).size > 1000,
      `Fonte vazia ou suspeita: ${fonte}`,
    );
  }
});

test("base.css declara @font-face self-hosted com font-display swap", () => {
  const base = fs.readFileSync(
    path.join(raiz, "frontend", "css", "base.css"),
    "utf8",
  );

  const declaracoes = base.match(/@font-face\s*\{[^}]*\}/g) || [];
  assert.equal(declaracoes.length, 4);

  for (const familia of ["Fraunces", "Instrument Sans", "Caveat"]) {
    assert.ok(base.includes(`font-family: "${familia}"`), `Família ausente: ${familia}`);
  }

  assert.match(base, /font-display:\s*swap/);
  assert.match(base, /url\("\.\.\/assets\/fonts\/fraunces-600\.woff2"\)/);
  assert.match(base, /url\("\.\.\/assets\/fonts\/instrument-sans-400\.woff2"\)/);
  assert.match(base, /url\("\.\.\/assets\/fonts\/instrument-sans-600\.woff2"\)/);
  assert.match(base, /url\("\.\.\/assets\/fonts\/caveat-600\.woff2"\)/);
});

test("requisicao envia credenciais same-origin e retorna JSON", async () => {
  const fetchOriginal = globalThis.fetch;
  let capturado = null;

  globalThis.fetch = async (url, init) => {
    capturado = { url, init };
    return {
      status: 200,
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      async json() {
        return { mensagem: "ok" };
      },
    };
  };

  try {
    const dados = await requisicao("/api/exemplo", {
      method: "POST",
      body: { descricao: "Mercado" },
    });

    assert.deepEqual(dados, { mensagem: "ok" });
    assert.equal(capturado.url, "/api/exemplo");
    assert.equal(capturado.init.credentials, "same-origin");
    assert.equal(capturado.init.method, "POST");
    assert.equal(
      capturado.init.headers["Content-Type"],
      "application/json",
    );
    assert.equal(capturado.init.body, JSON.stringify({ descricao: "Mercado" }));
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("requisicao em 401 redireciona para /entrar.html e lança ErroApi", async () => {
  const fetchOriginal = globalThis.fetch;
  const windowOriginal = globalThis.window;
  const redirecionamentos = [];

  globalThis.window = {
    location: {
      replace(destino) {
        redirecionamentos.push(destino);
      },
    },
  };

  globalThis.fetch = async () => ({
    status: 401,
    ok: false,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return { erro: "Não autenticado" };
    },
  });

  try {
    await assert.rejects(
      () => requisicao("/api/contas"),
      (erro) => {
        assert.ok(erro instanceof ErroApi);
        assert.equal(erro.status, 401);
        return true;
      },
    );
    assert.deepEqual(redirecionamentos, ["/entrar.html"]);
  } finally {
    globalThis.fetch = fetchOriginal;
    globalThis.window = windowOriginal;
  }
});

test("requisicao envia corpo binário sem serializar em JSON", async () => {
  const fetchOriginal = globalThis.fetch;
  const capturados = [];

  globalThis.fetch = async (url, init) => {
    capturados.push({ url, init });
    return {
      status: 200,
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      async json() {
        return { mensagem: "ok" };
      },
    };
  };

  try {
    const bytes = new Uint8Array([79, 70, 88]).buffer;

    await requisicao("/api/importacao/extrato?id_conta=1", {
      method: "POST",
      body: bytes,
    });

    assert.equal(capturados[0].init.body, bytes);
    assert.equal(
      capturados[0].init.headers["Content-Type"],
      "application/octet-stream",
    );

    await requisicao("/api/importacao/extrato", {
      method: "POST",
      headers: { "content-type": "text/csv; charset=utf-8" },
      body: new Uint8Array([97, 98, 99]),
    });

    assert.ok(capturados[1].init.body instanceof Uint8Array);
    assert.equal(
      capturados[1].init.headers["content-type"],
      "text/csv; charset=utf-8",
    );
    assert.equal(
      capturados[1].init.headers["Content-Type"],
      undefined,
    );

    const blob = new Blob(["a,b"], { type: "text/csv" });
    await requisicao("/api/importacao/extrato", {
      method: "POST",
      body: blob,
    });

    assert.equal(capturados[2].init.body, blob);
    assert.equal(capturados[2].init.headers["Content-Type"], "text/csv");
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("requisicao propaga a mensagem de erro enviada pela API", async () => {
  const fetchOriginal = globalThis.fetch;

  globalThis.fetch = async () => ({
    status: 400,
    ok: false,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return { erro: "Saldo insuficiente." };
    },
  });

  try {
    await assert.rejects(
      () => requisicao("/api/contas/1", { method: "DELETE" }),
      (erro) => {
        assert.ok(erro instanceof ErroApi);
        assert.equal(erro.status, 400);
        assert.equal(erro.mensagem, "Saldo insuficiente.");
        return true;
      },
    );
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test("requisicao em 403 de termos pendentes redireciona para /aceitar-termos.html", async () => {
  const fetchOriginal = globalThis.fetch;
  const windowOriginal = globalThis.window;
  const redirecionamentos = [];

  globalThis.window = {
    location: {
      pathname: "/dashboard.html",
      replace(destino) {
        redirecionamentos.push(destino);
      },
    },
  };

  globalThis.fetch = async () => ({
    status: 403,
    ok: false,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return {
        erro: "É necessário aceitar os Termos de Uso.",
        codigo: "TERMOS_PENDENTES",
      };
    },
  });

  try {
    await assert.rejects(
      () => requisicao("/api/contas"),
      (erro) =>
        erro instanceof ErroApi &&
        erro.status === 403 &&
        erro.dados.codigo === "TERMOS_PENDENTES",
    );
    assert.deepEqual(redirecionamentos, ["/aceitar-termos.html"]);

    globalThis.window.location.pathname = "/aceitar-termos.html";
    await assert.rejects(
      () => requisicao("/api/auth/aceitar-termos", { method: "POST", body: {} }),
      (erro) => erro instanceof ErroApi && erro.status === 403,
    );
    assert.deepEqual(
      redirecionamentos,
      ["/aceitar-termos.html"],
      "não deve redirecionar em loop na própria tela de aceite",
    );
  } finally {
    globalThis.fetch = fetchOriginal;
    globalThis.window = windowOriginal;
  }
});

test("requisicao em 401 nao recarrega a pagina quando ja esta em /entrar.html", async () => {
  const fetchOriginal = globalThis.fetch;
  const windowOriginal = globalThis.window;
  const redirecionamentos = [];

  globalThis.window = {
    location: {
      pathname: "/entrar.html",
      replace(destino) {
        redirecionamentos.push(destino);
      },
    },
  };

  globalThis.fetch = async () => ({
    status: 401,
    ok: false,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return { erro: "E-mail ou senha incorretos." };
    },
  });

  try {
    await assert.rejects(
      () => requisicao("/api/auth/login", { method: "POST", body: {} }),
      (erro) => erro instanceof ErroApi && erro.status === 401,
    );
    assert.deepEqual(redirecionamentos, []);
  } finally {
    globalThis.fetch = fetchOriginal;
    globalThis.window = windowOriginal;
  }
});

test("requisicao em 403 de e-mail nao verificado redireciona para /verificar-email.html", async () => {
  const fetchOriginal = globalThis.fetch;
  const windowOriginal = globalThis.window;
  const redirecionamentos = [];

  globalThis.window = {
    location: {
      pathname: "/dashboard.html",
      replace(destino) {
        redirecionamentos.push(destino);
      },
    },
  };

  globalThis.fetch = async () => ({
    status: 403,
    ok: false,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return {
        erro: "Confirme seu e-mail para continuar.",
        codigo: "EMAIL_NAO_VERIFICADO",
      };
    },
  });

  try {
    await assert.rejects(
      () => requisicao("/api/contas"),
      (erro) =>
        erro instanceof ErroApi &&
        erro.status === 403 &&
        erro.dados.codigo === "EMAIL_NAO_VERIFICADO",
    );
    assert.deepEqual(redirecionamentos, ["/verificar-email.html"]);

    globalThis.window.location.pathname = "/verificar-email.html";
    await assert.rejects(
      () => requisicao("/api/contas"),
      (erro) => erro instanceof ErroApi && erro.status === 403,
    );
    assert.deepEqual(
      redirecionamentos,
      ["/verificar-email.html"],
      "não deve redirecionar em loop na própria tela de verificação",
    );
  } finally {
    globalThis.fetch = fetchOriginal;
    globalThis.window = windowOriginal;
  }
});

test("requisicao em 401 nas rotas de reautenticacao nao redireciona para login", async () => {
  const fetchOriginal = globalThis.fetch;
  const windowOriginal = globalThis.window;
  const redirecionamentos = [];

  globalThis.window = {
    location: {
      pathname: "/conta.html",
      replace(destino) {
        redirecionamentos.push(destino);
      },
    },
  };

  globalThis.fetch = async () => ({
    status: 401,
    ok: false,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return { erro: "Senha incorreta." };
    },
  });

  try {
    for (const [caminho, opcoes] of [
      ["/api/auth/2fa/desativar", { method: "POST", body: {} }],
      ["/api/auth/conta", { method: "DELETE", body: {} }],
      ["/api/auth/exportar", { method: "POST", body: {} }],
    ]) {
      await assert.rejects(
        () => requisicao(caminho, opcoes),
        (erro) =>
          erro instanceof ErroApi &&
          erro.status === 401 &&
          erro.mensagem === "Senha incorreta.",
      );
    }
    assert.deepEqual(redirecionamentos, []);

    await assert.rejects(
      () => requisicao("/api/contas"),
      (erro) => erro instanceof ErroApi && erro.status === 401,
    );
    assert.deepEqual(redirecionamentos, ["/entrar.html"]);
  } finally {
    globalThis.fetch = fetchOriginal;
    globalThis.window = windowOriginal;
  }
});
