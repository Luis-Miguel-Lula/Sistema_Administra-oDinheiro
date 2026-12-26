const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");

const {
  criarServicoPluggy,
  ErroPluggy,
  classificarItem,
  lerExpiracaoJwt,
  montarCaminhoProximaPaginaTransacoes,
  MENSAGENS_EXECUCAO,
  MENSAGEM_ERRO_GENERICA,
} = require("../backend/services/pluggy");
const { criarRotasPluggy } = require("../backend/routes/pluggy");

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const CONTA_BANCO_ID = "22222222-2222-4222-8222-222222222222";
const CONTA_CARTAO_ID = "33333333-3333-4333-8333-333333333333";
const JWT_SECRET_TESTE = "a".repeat(64);

process.env.JWT_SECRET = JWT_SECRET_TESTE;

function criarApiKey(expSegundos) {
  const cabecalho = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const conteudo = Buffer.from(
    JSON.stringify({ sub: "api-key", exp: expSegundos }),
  ).toString("base64url");
  return `${cabecalho}.${conteudo}.assinatura`;
}

function criarFetchFalso(manipulador) {
  const chamadas = [];

  async function fetchFalso(url, opcoes = {}) {
    const corpo = opcoes.body ? JSON.parse(opcoes.body) : undefined;
    const caminho = url.replace(/^https?:\/\/[^/]+/, "");
    const registro = {
      url,
      caminho,
      metodo: opcoes.method || "GET",
      cabecalhos: { ...(opcoes.headers || {}) },
      corpo,
    };
    chamadas.push(registro);

    const resposta = await manipulador(registro, opcoes);

    if (resposta instanceof Error) {
      throw resposta;
    }

    const status =
      resposta && Number.isInteger(resposta.status) ? resposta.status : 200;

    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => (resposta ? resposta.body ?? null : null),
    };
  }

  return { fetchFalso, chamadas };
}

function criarItem(extra = {}) {
  return {
    id: ITEM_ID,
    clientUserId: "42",
    status: "UPDATED",
    executionStatus: "SUCCESS",
    connector: { id: 201, name: "Banco Exemplo" },
    ...extra,
  };
}

function criarContasResposta() {
  return {
    page: 1,
    total: 2,
    totalPages: 1,
    results: [
      {
        id: CONTA_BANCO_ID,
        itemId: ITEM_ID,
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        name: "Conta Corrente",
        marketingName: "Conta Principal",
        number: "12345-6",
        balance: 1500.5,
        currencyCode: "BRL",
      },
      {
        id: CONTA_CARTAO_ID,
        itemId: ITEM_ID,
        type: "CREDIT",
        subtype: "CREDIT_CARD",
        name: "Cartão Principal",
        balance: 320.4,
        currencyCode: "BRL",
        creditData: {
          creditLimit: 5000,
          availableCreditLimit: 4679.6,
          brand: "VISA",
        },
      },
    ],
  };
}

// =========================================================
// Serviço
// =========================================================

test("serviço autentica, reaproveita apiKey até expirar, deduplica e renova em 401", async () => {
  let agora = 1_000_000;
  let autenticacoes = 0;
  const chave1 = criarApiKey(3600);
  const chave2 = criarApiKey(7200);
  const chave3 = criarApiKey(10800);
  let tentativasConnectToken = 0;

  const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      autenticacoes += 1;
      await Promise.resolve();
      const chave =
        autenticacoes === 1 ? chave1 : autenticacoes === 2 ? chave2 : chave3;
      return { body: { apiKey: chave } };
    }

    if (url.endsWith("/connect_token")) {
      tentativasConnectToken += 1;
      if (tentativasConnectToken === 1) {
        return { status: 401, body: { message: "Unauthorized" } };
      }
      return { body: { accessToken: "connect-token-ok" } };
    }

    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    apiUrl: "https://api.exemplo.test/",
    clientId: "cliente-teste",
    clientSecret: "segredo-teste",
    agora: () => agora,
  });

  const [primeira, segunda] = await Promise.all([
    servico.obterApiKey(),
    servico.obterApiKey(),
  ]);
  assert.equal(primeira, chave1);
  assert.equal(segunda, chave1);
  assert.equal(autenticacoes, 1);
  assert.equal(chamadas[0].url, "https://api.exemplo.test/auth");
  assert.equal(chamadas[0].metodo, "POST");
  assert.deepEqual(chamadas[0].corpo, {
    clientId: "cliente-teste",
    clientSecret: "segredo-teste",
  });
  assert.equal(chamadas[0].cabecalhos["X-API-KEY"], undefined);

  // Ainda dentro da validade (exp - margem de 60 s): reaproveita o cache.
  agora = 3_600_000 - 61_000;
  assert.equal(await servico.obterApiKey(), chave1);
  assert.equal(autenticacoes, 1);

  // Ao atingir a margem de segurança, renova a apiKey.
  agora = 3_600_000 - 60_000;
  assert.equal(await servico.obterApiKey(), chave2);
  assert.equal(autenticacoes, 2);

  // 401 em rota autenticada invalida o cache, renova e repete uma vez.
  const token = await servico.criarConnectToken({ clientUserId: "42" });
  assert.deepEqual(token, { accessToken: "connect-token-ok" });
  assert.equal(autenticacoes, 3);

  const chamadasToken = chamadas.filter((c) => c.url.endsWith("/connect_token"));
  assert.equal(chamadasToken.length, 2);
  assert.equal(chamadasToken[0].cabecalhos["X-API-KEY"], chave2);
  assert.equal(chamadasToken[1].cabecalhos["X-API-KEY"], chave3);
  assert.deepEqual(chamadasToken[0].corpo, {
    options: { clientUserId: "42", avoidDuplicates: true },
  });
});

test("serviço recusa credenciais ausentes sem chamar o Pluggy", async () => {
  const { fetchFalso, chamadas } = criarFetchFalso(async () => ({ body: {} }));
  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "",
    clientSecret: "",
  });

  await assert.rejects(
    () => servico.obterApiKey(),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 503 &&
      erro.codigo === "PLUGGY_NAO_CONFIGURADO",
  );
  assert.equal(chamadas.length, 0);
});

test("criarConnectToken valida entrada e monta o corpo esperado", async () => {
  const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    if (url.endsWith("/connect_token")) {
      return { body: { accessToken: "token-secreto" } };
    }
    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => servico.criarConnectToken({ clientUserId: 42 }),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 400 &&
      erro.codigo === "PLUGGY_CLIENT_USER_INVALIDO",
  );

  await assert.rejects(
    () =>
      servico.criarConnectToken({ clientUserId: "42", itemId: "nao-e-uuid" }),
    (erro) =>
      erro instanceof ErroPluggy && erro.codigo === "PLUGGY_ITEM_INVALIDO",
  );

  const resultado = await servico.criarConnectToken({
    clientUserId: " 42 ",
    webhookUrl: "https://app.exemplo.test/webhook",
    oauthRedirectUri: "https://app.exemplo.test/retorno",
    produtos: ["ACCOUNTS", "TRANSACTIONS"],
  });

  assert.deepEqual(resultado, { accessToken: "token-secreto" });
  assert.ok(!JSON.stringify(resultado).includes("apiKey"));

  const chamada = chamadas.find((c) => c.url.endsWith("/connect_token"));
  assert.deepEqual(chamada.corpo, {
    options: {
      clientUserId: "42",
      avoidDuplicates: true,
      webhookUrl: "https://app.exemplo.test/webhook",
      oauthRedirectUri: "https://app.exemplo.test/retorno",
      products: ["ACCOUNTS", "TRANSACTIONS"],
    },
  });
});

test("criarConnectToken rejeita resposta sem accessToken", async () => {
  const { fetchFalso } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    return { body: { algo: "inesperado" } };
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => servico.criarConnectToken({ clientUserId: "42" }),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 502 &&
      erro.codigo === "PLUGGY_RESPOSTA_INVALIDA",
  );
});

test("listarContas percorre todas as páginas informadas em totalPages", async () => {
  const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }

    if (url.includes("/accounts?")) {
      const parametros = new URL(url).searchParams;
      assert.equal(parametros.get("itemId"), ITEM_ID);
      assert.equal(parametros.get("pageSize"), "500");

      if (parametros.get("page") === "1") {
        return {
          body: {
            page: 1,
            total: 3,
            totalPages: 2,
            results: [{ id: "conta-1" }, { id: "conta-2" }],
          },
        };
      }

      return {
        body: {
          page: 2,
          total: 3,
          totalPages: 2,
          results: [{ id: "conta-3" }],
        },
      };
    }

    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
  });

  const contas = await servico.listarContas(ITEM_ID);
  assert.deepEqual(
    contas.map((conta) => conta.id),
    ["conta-1", "conta-2", "conta-3"],
  );

  const chamadasContas = chamadas.filter((c) => c.url.includes("/accounts?"));
  assert.equal(chamadasContas.length, 2);
  assert.ok(chamadasContas[1].url.includes("page=2"));
});

test("listarTransacoes segue o cursor next sem sair da API do Pluggy", async () => {
  const { fetchFalso, chamadas } = criarFetchFalso(async ({ caminho }) => {
    if (caminho.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }

    if (caminho === `/v2/transactions?accountId=${CONTA_BANCO_ID}`) {
      return {
        body: {
          results: [{ id: "t1", amount: -10 }],
          next: `?accountId=${CONTA_BANCO_ID}&after=YWJj%3D%3D`,
        },
      };
    }

    if (
      caminho ===
      `/v2/transactions?accountId=${CONTA_BANCO_ID}&after=YWJj%3D%3D`
    ) {
      return {
        body: {
          results: [{ id: "t2", amount: 25.5 }],
          next: null,
        },
      };
    }

    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
  });

  const transacoes = await servico.listarTransacoes(CONTA_BANCO_ID);
  assert.deepEqual(
    transacoes.map((transacao) => transacao.id),
    ["t1", "t2"],
  );
  assert.equal(
    chamadas.filter((c) => c.url.includes("/v2/transactions")).length,
    2,
  );
});

test("listarTransacoes recusa next absoluto ou repetido sem fazer requisição externa", async () => {
  for (const next of [
    "https://malicioso.exemplo.test/roubar",
    "//malicioso.exemplo.test/roubar",
    `?accountId=${CONTA_BANCO_ID}#fragmento`,
  ]) {
    const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
      if (url.endsWith("/auth")) {
        return { body: { apiKey: criarApiKey(3600) } };
      }
      return { body: { results: [{ id: "t1" }], next } };
    });

    const servico = criarServicoPluggy({
      fetch: fetchFalso,
      clientId: "cli",
      clientSecret: "seg",
    });

    await assert.rejects(
      () => servico.listarTransacoes(CONTA_BANCO_ID),
      (erro) =>
        erro instanceof ErroPluggy && erro.codigo === "PLUGGY_RESPOSTA_INVALIDA",
    );
    assert.equal(
      chamadas.filter((c) => c.url.includes("/v2/transactions")).length,
      1,
    );
  }

  // Cursor repetido: impede laço infinito.
  let paginas = 0;
  const { fetchFalso: fetchLoop } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    paginas += 1;
    return { body: { results: [{ id: `t${paginas}` }], next: "cursor-repetido" } };
  });

  const servicoLoop = criarServicoPluggy({
    fetch: fetchLoop,
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => servicoLoop.listarTransacoes(CONTA_BANCO_ID),
    (erro) =>
      erro instanceof ErroPluggy && erro.codigo === "PLUGGY_RESPOSTA_INVALIDA",
  );
  assert.equal(paginas, 2);
});

test("montarCaminhoProximaPaginaTransacoes só aceita query string ou cursor seguros", () => {
  const conta = "22222222-2222-4222-8222-222222222222";

  assert.equal(
    montarCaminhoProximaPaginaTransacoes("?accountId=x&after=abc%3D%3D", conta),
    "/v2/transactions?accountId=x&after=abc%3D%3D",
  );
  assert.equal(
    montarCaminhoProximaPaginaTransacoes("cursor+1/2", conta),
    null,
  );
  assert.equal(
    montarCaminhoProximaPaginaTransacoes("cursor_ok-1", conta),
    `/v2/transactions?accountId=${conta}&after=cursor_ok-1`,
  );
  assert.equal(montarCaminhoProximaPaginaTransacoes("", conta), null);
  assert.equal(montarCaminhoProximaPaginaTransacoes(null, conta), null);
  assert.equal(
    montarCaminhoProximaPaginaTransacoes("https://malicioso.test/x", conta),
    null,
  );
  assert.equal(
    montarCaminhoProximaPaginaTransacoes("?x=1#fragmento", conta),
    null,
  );
  assert.equal(
    montarCaminhoProximaPaginaTransacoes("?x=1 https://malicioso.test", conta),
    null,
  );
});

test("classificarItem mapeia status e executionStatus do ciclo de vida do Item", () => {
  assert.equal(
    classificarItem({ status: "UPDATED", executionStatus: "SUCCESS" }).situacao,
    "pronto",
  );
  assert.equal(
    classificarItem({ status: "UPDATED", executionStatus: "PARTIAL_SUCCESS" })
      .situacao,
    "pronto",
  );
  assert.equal(
    classificarItem({ status: "UPDATING", executionStatus: "CREATED" }).situacao,
    "processando",
  );
  assert.equal(
    classificarItem({
      status: "UPDATING",
      executionStatus: "LOGIN_IN_PROGRESS",
    }).situacao,
    "processando",
  );
  assert.equal(
    classificarItem({ status: "UPDATING", executionStatus: "TRANSACTIONS_IN_PROGRESS" })
      .situacao,
    "processando",
  );

  const aguardandoInput = classificarItem({
    status: "WAITING_USER_INPUT",
    executionStatus: "WAITING_USER_INPUT",
  });
  assert.equal(aguardandoInput.situacao, "aguardando_usuario");

  const aguardandoAcao = classificarItem({
    status: "WAITING_USER_ACTION",
    executionStatus: "WAITING_USER_ACTION",
  });
  assert.equal(aguardandoAcao.situacao, "aguardando_usuario");

  const pendente = classificarItem({
    status: "OUTDATED",
    executionStatus: "USER_AUTHORIZATION_PENDING",
  });
  assert.equal(pendente.situacao, "aguardando_autorizacao");
  assert.equal(
    pendente.mensagem,
    MENSAGENS_EXECUCAO.USER_AUTHORIZATION_PENDING,
  );

  const credenciaisInvalidas = classificarItem({
    status: "LOGIN_ERROR",
    executionStatus: "INVALID_CREDENTIALS",
  });
  assert.equal(credenciaisInvalidas.situacao, "erro");
  assert.equal(
    credenciaisInvalidas.mensagem,
    MENSAGENS_EXECUCAO.INVALID_CREDENTIALS,
  );

  const erroDesconhecido = classificarItem({
    status: "OUTDATED",
    executionStatus: "SITUACAO_NOVA",
  });
  assert.equal(erroDesconhecido.situacao, "erro");
  assert.equal(erroDesconhecido.mensagem, MENSAGEM_ERRO_GENERICA);

  assert.equal(classificarItem(null).situacao, "erro");
});

test("lerExpiracaoJwt extrai exp e devolve null para tokens inválidos", () => {
  assert.equal(lerExpiracaoJwt(criarApiKey(1234)), 1234 * 1000);
  assert.equal(lerExpiracaoJwt("token-opaco"), null);
  assert.equal(lerExpiracaoJwt("a.b.c"), null);
  assert.equal(lerExpiracaoJwt(null), null);
});

test("sincronizarItem aguarda a sincronização e devolve contas e transações normalizadas", async () => {
  let consultasItem = 0;
  let esperas = 0;

  const { fetchFalso, chamadas } = criarFetchFalso(async ({ caminho }) => {
    if (caminho.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }

    if (caminho.endsWith(`/items/${ITEM_ID}`)) {
      consultasItem += 1;
      if (consultasItem === 1) {
        return {
          body: criarItem({
            status: "UPDATING",
            executionStatus: "LOGIN_IN_PROGRESS",
          }),
        };
      }
      return { body: criarItem() };
    }

    if (caminho.includes("/accounts?")) {
      return { body: criarContasResposta() };
    }

    if (caminho === `/v2/transactions?accountId=${CONTA_BANCO_ID}`) {
      return {
        body: {
          results: [
            { id: "t1", amount: -10, description: "Padaria" },
            { id: "t2", amount: 20, description: "Pix recebido" },
          ],
          next: null,
        },
      };
    }

    if (caminho === `/v2/transactions?accountId=${CONTA_CARTAO_ID}`) {
      return {
        body: {
          results: [{ id: "t3", amount: -5, description: "Café" }],
          next: null,
        },
      };
    }

    throw new Error(`URL inesperada: ${caminho}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
    aguardar: async () => {
      esperas += 1;
    },
    timeoutMs: 5000,
    timeoutSincronizacaoMs: 5000,
    intervaloSincronizacaoMs: 1,
  });

  const resultado = await servico.sincronizarItem({
    itemId: ITEM_ID,
    clientUserId: "42",
  });

  assert.equal(esperas, 1);
  assert.equal(consultasItem, 2);
  assert.equal(resultado.situacao, "pronto");
  assert.equal(resultado.mensagem, "Conexão sincronizada com sucesso.");
  assert.deepEqual(resultado.item, {
    id: ITEM_ID,
    status: "UPDATED",
    executionStatus: "SUCCESS",
    connector: { id: 201, nome: "Banco Exemplo" },
  });
  assert.deepEqual(resultado.resumo, {
    quantidadeContas: 1,
    quantidadeCartoes: 1,
    quantidadeTransacoes: 3,
  });

  assert.equal(resultado.contas.length, 2);
  const [banco, cartao] = resultado.contas;

  assert.deepEqual(banco, {
    id: CONTA_BANCO_ID,
    tipo: "BANCO",
    subtipo: "CHECKING_ACCOUNT",
    nome: "Conta Principal",
    moeda: "BRL",
    saldo: 1500.5,
    limite: null,
    limiteDisponivel: null,
    quantidadeTransacoes: 2,
  });
  assert.equal(banco.numero, undefined);
  assert.equal(banco.transacoes, undefined);

  assert.deepEqual(cartao, {
    id: CONTA_CARTAO_ID,
    tipo: "CARTAO",
    subtipo: "CREDIT_CARD",
    nome: "Cartão Principal",
    moeda: "BRL",
    saldo: 320.4,
    limite: 5000,
    limiteDisponivel: 4679.6,
    quantidadeTransacoes: 1,
  });

  assert.ok(!JSON.stringify(resultado).includes("apiKey"));
  assert.equal(
    chamadas.filter((c) => c.url.includes("/v2/transactions")).length,
    2,
  );
});

test("sincronizarItem recusa item de outro usuário sem buscar contas", async () => {
  const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    if (url.endsWith(`/items/${ITEM_ID}`)) {
      return { body: criarItem({ clientUserId: "99" }) };
    }
    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => servico.sincronizarItem({ itemId: ITEM_ID, clientUserId: "42" }),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 403 &&
      erro.codigo === "PLUGGY_ITEM_NAO_PERTENCE",
  );
  assert.equal(
    chamadas.filter((c) => c.url.includes("/accounts")).length,
    0,
  );
});

test("sincronizarItem devolve processando ao estourar o tempo de espera", async () => {
  let relogio = 0;
  let esperas = 0;

  const { fetchFalso } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    if (url.endsWith(`/items/${ITEM_ID}`)) {
      return {
        body: criarItem({
          status: "UPDATING",
          executionStatus: "ACCOUNTS_IN_PROGRESS",
        }),
      };
    }
    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
    agora: () => relogio,
    aguardar: async () => {
      esperas += 1;
      relogio += 1000;
    },
    timeoutSincronizacaoMs: 2500,
    intervaloSincronizacaoMs: 1000,
  });

  const resultado = await servico.sincronizarItem({
    itemId: ITEM_ID,
    clientUserId: "42",
  });

  assert.equal(resultado.situacao, "processando");
  assert.match(resultado.mensagem, /Verificar conexão/);
  assert.equal(resultado.item.id, ITEM_ID);
  assert.equal(esperas, 3);
});

test("sincronizarItem informa autorização pendente, ação do usuário e erros de conexão", async () => {
  async function executar(item, extra = {}) {
    const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
      if (url.endsWith("/auth")) {
        return { body: { apiKey: criarApiKey(3600) } };
      }
      if (url.endsWith(`/items/${ITEM_ID}`)) {
        return { body: item };
      }
      throw new Error(`URL inesperada: ${url}`);
    });

    const servico = criarServicoPluggy({
      fetch: fetchFalso,
      clientId: "cli",
      clientSecret: "seg",
      ...extra,
    });

    const resultado = await servico.sincronizarItem({
      itemId: ITEM_ID,
      clientUserId: "42",
    });

    return { resultado, chamadas };
  }

  const pendente = await executar(
    criarItem({ status: "OUTDATED", executionStatus: "USER_AUTHORIZATION_PENDING" }),
  );
  assert.equal(pendente.resultado.situacao, "aguardando_autorizacao");
  assert.equal(
    pendente.resultado.mensagem,
    MENSAGENS_EXECUCAO.USER_AUTHORIZATION_PENDING,
  );
  assert.equal(
    pendente.chamadas.filter((c) => c.url.includes("/accounts")).length,
    0,
  );

  const aguardando = await executar(
    criarItem({
      status: "WAITING_USER_INPUT",
      executionStatus: "WAITING_USER_INPUT",
    }),
  );
  assert.equal(aguardando.resultado.situacao, "aguardando_usuario");
  assert.match(aguardando.resultado.mensagem, /confirmação extra/);

  const erroLogin = await executar(
    criarItem({
      status: "LOGIN_ERROR",
      executionStatus: "INVALID_CREDENTIALS",
    }),
  );
  assert.equal(erroLogin.resultado.situacao, "erro");
  assert.equal(
    erroLogin.resultado.mensagem,
    MENSAGENS_EXECUCAO.INVALID_CREDENTIALS,
  );
});

test("sincronizarItem valida UUID, item inexistente e respostas inválidas do Pluggy", async () => {
  const { fetchFalso, chamadas } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    if (url.endsWith(`/items/${ITEM_ID}`)) {
      return { status: 404, body: { message: "Item not found" } };
    }
    throw new Error(`URL inesperada: ${url}`);
  });

  const servico = criarServicoPluggy({
    fetch: fetchFalso,
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => servico.sincronizarItem({ itemId: "invalido", clientUserId: "42" }),
    (erro) =>
      erro instanceof ErroPluggy && erro.codigo === "PLUGGY_ITEM_INVALIDO",
  );
  assert.equal(chamadas.length, 0);

  await assert.rejects(
    () => servico.sincronizarItem({ itemId: ITEM_ID, clientUserId: "42" }),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 404 &&
      erro.codigo === "PLUGGY_ITEM_NAO_ENCONTRADO",
  );

  const { fetchFalso: fetchContasInvalidas } = criarFetchFalso(async ({ url }) => {
    if (url.endsWith("/auth")) {
      return { body: { apiKey: criarApiKey(3600) } };
    }
    if (url.endsWith(`/items/${ITEM_ID}`)) {
      return { body: criarItem() };
    }
    if (url.includes("/accounts?")) {
      return { body: { results: "nao-e-lista" } };
    }
    throw new Error(`URL inesperada: ${url}`);
  });

  const servicoContas = criarServicoPluggy({
    fetch: fetchContasInvalidas,
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => servicoContas.sincronizarItem({ itemId: ITEM_ID, clientUserId: "42" }),
    (erro) =>
      erro instanceof ErroPluggy && erro.codigo === "PLUGGY_RESPOSTA_INVALIDA",
  );
});

test("serviço sanitiza falhas de rede, autenticação e tempo esgotado", async () => {
  const falhaRede = criarServicoPluggy({
    fetch: async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:9999");
    },
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => falhaRede.obterApiKey(),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 502 &&
      erro.codigo === "PLUGGY_INDISPONIVEL" &&
      !erro.message.includes("ECONNREFUSED"),
  );

  const credencialRecusada = criarServicoPluggy({
    fetch: async () => ({
      ok: false,
      status: 401,
      json: async () => ({ message: "Invalid credentials" }),
    }),
    clientId: "cli",
    clientSecret: "seg",
  });

  await assert.rejects(
    () => credencialRecusada.obterApiKey(),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 502 &&
      erro.codigo === "PLUGGY_AUTH_FALHOU" &&
      !erro.message.includes("Invalid credentials"),
  );

  const tempoEsgotado = criarServicoPluggy({
    fetch: (url, opcoes) =>
      new Promise((resolver, rejeitar) => {
        opcoes.signal.addEventListener("abort", () => {
          const erro = new Error("abortado");
          erro.name = "AbortError";
          rejeitar(erro);
        });
      }),
    clientId: "cli",
    clientSecret: "seg",
    timeoutMs: 15,
  });

  await assert.rejects(
    () => tempoEsgotado.obterApiKey(),
    (erro) =>
      erro instanceof ErroPluggy &&
      erro.status === 504 &&
      erro.codigo === "PLUGGY_TEMPO_ESGOTADO",
  );
});

// =========================================================
// Rotas
// =========================================================

function criarServicoFalso(manipulador = {}) {
  const chamadas = [];
  const servico = {};

  for (const metodo of ["criarConnectToken", "sincronizarItem"]) {
    servico[metodo] = async (...args) => {
      chamadas.push({ metodo, args });
      if (typeof manipulador[metodo] === "function") {
        return manipulador[metodo](...args);
      }
      throw new Error(`Método não configurado no teste: ${metodo}`);
    };
  }

  return { servico, chamadas };
}

function criarPoolFalso({ falhar = false, linhas = [] } = {}) {
  const execucoes = [];

  return {
    execucoes,
    async execute(sql, parametros) {
      execucoes.push({ sql, parametros });

      if (falhar) {
        throw new Error("banco indisponível");
      }

      if (/^\s*select/i.test(sql)) {
        return [linhas, []];
      }

      return [{ affectedRows: 1 }, []];
    },
  };
}

function criarPoolTransacional({ falharImportacao = false } = {}) {
  const execucoes = [];
  const eventos = [];

  const conexao = {
    async beginTransaction() {
      eventos.push("begin");
    },
    async commit() {
      eventos.push("commit");
    },
    async rollback() {
      eventos.push("rollback");
    },
    release() {
      eventos.push("release");
    },
    async execute(sql) {
      eventos.push("execute");

      if (falharImportacao) {
        throw new Error("falha ao importar");
      }

      if (/^\s*select/i.test(sql)) {
        return [[], []];
      }

      if (/insert\s+into\s+contas/i.test(sql)) {
        return [{ insertId: 1, affectedRows: 1 }, []];
      }

      return [{ affectedRows: 1 }, []];
    },
  };

  return {
    eventos,
    pool: {
      execucoes,
      async getConnection() {
        eventos.push("getConnection");
        return conexao;
      },
      async execute(sql, parametros) {
        execucoes.push({ sql, parametros });
        return [{ affectedRows: 1 }, []];
      },
    },
  };
}

async function iniciarApp(servico, poolBanco = criarPoolFalso()) {
  const app = express();
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());
  app.use("/api/pluggy", criarRotasPluggy({ servico, poolBanco }));
  app.use("/api", (req, res) => {
    res.status(404).json({ erro: "Rota não encontrada." });
  });
  app.use((erro, req, res, next) => {
    res.status(500).json({ erro: "Erro interno do servidor." });
  });

  const servidor = await new Promise((resolver) => {
    const instancia = app.listen(0, "127.0.0.1", () => resolver(instancia));
  });
  const { port } = servidor.address();

  return {
    url: `http://127.0.0.1:${port}`,
    fechar: () =>
      new Promise((resolver) => {
        servidor.closeAllConnections();
        servidor.close(resolver);
      }),
  };
}

function criarCookie(usuario = { id_usuario: 42 }) {
  const token = jwt.sign(usuario, JWT_SECRET_TESTE, { expiresIn: "1h" });
  return `sessao=${token}`;
}

async function chamar(baseUrl, caminho, opcoes = {}) {
  const { metodo = "GET", corpo, cookie } = opcoes;
  const cabecalhos = {};

  if (corpo !== undefined) {
    cabecalhos["Content-Type"] = "application/json";
  }

  if (cookie) {
    cabecalhos.Cookie = cookie;
  }

  const resposta = await fetch(`${baseUrl}${caminho}`, {
    method: metodo,
    headers: cabecalhos,
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });

  let dados = null;

  try {
    dados = await resposta.json();
  } catch (erro) {
    dados = null;
  }

  return { status: resposta.status, dados, cabecalhos: resposta.headers };
}

function criarResultadoPronto() {
  return {
    situacao: "pronto",
    mensagem: "Conexão sincronizada com sucesso.",
    item: {
      id: ITEM_ID,
      status: "UPDATED",
      executionStatus: "SUCCESS",
      connector: { id: 201, nome: "Banco Exemplo" },
    },
    contas: [
      {
        id: CONTA_BANCO_ID,
        tipo: "BANCO",
        subtipo: "CHECKING_ACCOUNT",
        nome: "Conta Principal",
        moeda: "BRL",
        saldo: 1500.5,
        limite: null,
        limiteDisponivel: null,
        quantidadeTransacoes: 2,
      },
    ],
    resumo: {
      quantidadeContas: 1,
      quantidadeCartoes: 0,
      quantidadeTransacoes: 2,
    },
  };
}

test("rotas Pluggy exigem sessão válida", async () => {
  const { servico, chamadas } = criarServicoFalso();
  const app = await iniciarApp(servico);
  const cookieInvalido = "sessao=token-invalido";

  try {
    const semSessao = await Promise.all([
      chamar(app.url, "/api/pluggy/connect-token", { metodo: "POST" }),
      chamar(app.url, "/api/pluggy/sincronizar", {
        metodo: "POST",
        corpo: { itemId: ITEM_ID },
      }),
      chamar(app.url, "/api/pluggy/conexoes"),
      chamar(app.url, "/api/pluggy/connect-token", {
        metodo: "POST",
        cookie: cookieInvalido,
      }),
    ]);

    for (const resposta of semSessao) {
      assert.equal(resposta.status, 401);
      assert.ok(resposta.dados.erro);
    }

    assert.equal(chamadas.length, 0);
  } finally {
    await app.fechar();
  }
});

test("POST /connect-token devolve apenas accessToken e includeSandbox controlado pelo ambiente", async () => {
  const { servico, chamadas } = criarServicoFalso({
    criarConnectToken: async () => ({ accessToken: "connect-token-teste" }),
  });
  const app = await iniciarApp(servico);
  const cookie = criarCookie();
  const ambienteOriginal = {
    PLUGGY_INCLUDE_SANDBOX: process.env.PLUGGY_INCLUDE_SANDBOX,
    NODE_ENV: process.env.NODE_ENV,
  };

  try {
    process.env.PLUGGY_INCLUDE_SANDBOX = "false";
    process.env.NODE_ENV = "test";

    const semSandbox = await chamar(app.url, "/api/pluggy/connect-token", {
      metodo: "POST",
      cookie,
    });
    assert.equal(semSandbox.status, 200);
    assert.deepEqual(semSandbox.dados, {
      accessToken: "connect-token-teste",
      includeSandbox: false,
    });
    assert.equal(semSandbox.cabecalhos.get("cache-control"), "no-store");
    assert.ok(!JSON.stringify(semSandbox.dados).toLowerCase().includes("apikey"));
    assert.deepEqual(chamadas[0], {
      metodo: "criarConnectToken",
      args: [{ clientUserId: "42" }],
    });

    process.env.PLUGGY_INCLUDE_SANDBOX = "true";
    process.env.NODE_ENV = "development";

    const comSandbox = await chamar(app.url, "/api/pluggy/connect-token", {
      metodo: "POST",
      cookie,
    });
    assert.equal(comSandbox.status, 200);
    assert.equal(comSandbox.dados.includeSandbox, true);

    process.env.NODE_ENV = "production";

    const producao = await chamar(app.url, "/api/pluggy/connect-token", {
      metodo: "POST",
      cookie,
    });
    assert.equal(producao.status, 200);
    assert.equal(producao.dados.includeSandbox, false);
  } finally {
    if (ambienteOriginal.PLUGGY_INCLUDE_SANDBOX === undefined) {
      delete process.env.PLUGGY_INCLUDE_SANDBOX;
    } else {
      process.env.PLUGGY_INCLUDE_SANDBOX = ambienteOriginal.PLUGGY_INCLUDE_SANDBOX;
    }

    if (ambienteOriginal.NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = ambienteOriginal.NODE_ENV;
    }

    await app.fechar();
  }
});

test("POST /connect-token propaga erro do serviço sem expor segredos ou pilha", async () => {
  const erroConfiguracao = new ErroPluggy(
    "A integração com o Pluggy ainda não está configurada no servidor.",
    { status: 503, codigo: "PLUGGY_NAO_CONFIGURADO" },
  );
  const { servico } = criarServicoFalso({
    criarConnectToken: async () => {
      throw erroConfiguracao;
    },
  });
  const app = await iniciarApp(servico);

  try {
    const resposta = await chamar(app.url, "/api/pluggy/connect-token", {
      metodo: "POST",
      cookie: criarCookie(),
    });

    assert.equal(resposta.status, 503);
    assert.deepEqual(resposta.dados, {
      erro: erroConfiguracao.message,
      codigo: "PLUGGY_NAO_CONFIGURADO",
    });

    const erroOriginal = console.error;
    console.error = () => {};

    try {
      const { servico: servicoQuebrado } = criarServicoFalso({
        criarConnectToken: async () => {
          throw new Error("detalhe interno com segredo-do-servidor");
        },
      });
      const appQuebrado = await iniciarApp(servicoQuebrado);

      try {
        const resposta500 = await chamar(
          appQuebrado.url,
          "/api/pluggy/connect-token",
          { metodo: "POST", cookie: criarCookie() },
        );

        assert.equal(resposta500.status, 500);
        assert.deepEqual(resposta500.dados, {
          erro: "Erro interno do servidor.",
        });
        assert.ok(!JSON.stringify(resposta500.dados).includes("segredo"));
      } finally {
        await appQuebrado.fechar();
      }
    } finally {
      console.error = erroOriginal;
    }
  } finally {
    await app.fechar();
  }
});

test("POST /sincronizar valida itemId antes de chamar o serviço", async () => {
  const { servico, chamadas } = criarServicoFalso({
    sincronizarItem: async () => criarResultadoPronto(),
  });
  const app = await iniciarApp(servico);
  const cookie = criarCookie();

  try {
    const invalido = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie,
      corpo: { itemId: "nao-e-uuid" },
    });
    assert.equal(invalido.status, 400);
    assert.equal(invalido.dados.codigo, "PLUGGY_ITEM_INVALIDO");

    const semCorpo = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie,
    });
    assert.equal(semCorpo.status, 400);

    assert.equal(chamadas.length, 0);

    const valido = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie,
      corpo: { itemId: ITEM_ID },
    });
    assert.equal(valido.status, 200);
    assert.deepEqual(chamadas[0], {
      metodo: "sincronizarItem",
      args: [{ itemId: ITEM_ID, clientUserId: "42" }],
    });
  } finally {
    await app.fechar();
  }
});

test("POST /sincronizar registra metadados em pluggy_itens e devolve o resumo normalizado", async () => {
  const resultado = criarResultadoPronto();
  const { servico } = criarServicoFalso({
    sincronizarItem: async () => resultado,
  });
  const poolBanco = criarPoolFalso();
  const app = await iniciarApp(servico, poolBanco);

  try {
    const resposta = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie: criarCookie(),
      corpo: { itemId: ITEM_ID },
    });

    assert.equal(resposta.status, 200);
    assert.equal(resposta.cabecalhos.get("cache-control"), "no-store");
    assert.deepEqual(resposta.dados, resultado);

    assert.equal(poolBanco.execucoes.length, 1);
    assert.match(poolBanco.execucoes[0].sql, /INSERT INTO pluggy_itens/i);
    assert.deepEqual(poolBanco.execucoes[0].parametros, [
      42,
      ITEM_ID,
      201,
      "Banco Exemplo",
      "UPDATED",
      "SUCCESS",
    ]);
  } finally {
    await app.fechar();
  }
});

test("POST /sincronizar importa os dados brutos em transação e devolve só as contagens", async () => {
  const resultado = {
    ...criarResultadoPronto(),
    dadosImportacao: {
      contas: [
        {
          conta: {
            id: CONTA_BANCO_ID,
            type: "BANK",
            subtype: "CHECKING_ACCOUNT",
            name: "Conta Principal",
            balance: 0,
          },
          transacoes: [
            {
              id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
              amount: -10,
              description: "Descricao bruta que nao deve sair",
              date: "2026-12-01T10:00:00.000Z",
              status: "POSTED",
            },
          ],
        },
      ],
    },
  };
  const { servico } = criarServicoFalso({
    sincronizarItem: async () => resultado,
  });
  const banco = criarPoolTransacional();
  const app = await iniciarApp(servico, banco.pool);

  try {
    const resposta = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie: criarCookie(),
      corpo: { itemId: ITEM_ID },
    });

    assert.equal(resposta.status, 200);
    assert.equal(resposta.dados.situacao, "pronto");
    assert.deepEqual(resposta.dados.importacao, {
      contasImportadas: 1,
      contasCriadas: 1,
      cartoesImportados: 0,
      cartoesCriados: 0,
      lancamentosImportados: 1,
      lancamentosCriados: 1,
      comprasImportadas: 0,
      comprasCriadas: 0,
      ignorados: 0,
    });
    assert.ok(
      !JSON.stringify(resposta.dados).includes("dadosImportacao"),
      "dados brutos não devem sair na resposta",
    );
    assert.ok(
      !JSON.stringify(resposta.dados).includes(
        "Descricao bruta que nao deve sair",
      ),
    );
    assert.ok(
      !JSON.stringify(resposta.dados).includes(
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      ),
    );
    assert.equal(banco.eventos[0], "getConnection");
    assert.equal(banco.eventos[1], "begin");
    assert.equal(banco.eventos.at(-2), "commit");
    assert.equal(banco.eventos.at(-1), "release");
    assert.ok(!banco.eventos.includes("rollback"));
    assert.equal(banco.pool.execucoes.length, 1);
    assert.match(banco.pool.execucoes[0].sql, /INSERT INTO pluggy_itens/i);
  } finally {
    await app.fechar();
  }
});

test("POST /sincronizar faz rollback e responde 500 se a importação falhar", async () => {
  const resultado = {
    ...criarResultadoPronto(),
    dadosImportacao: {
      contas: [
        {
          conta: {
            id: CONTA_BANCO_ID,
            type: "BANK",
            subtype: "CHECKING_ACCOUNT",
            name: "Conta Principal",
            balance: 0,
          },
          transacoes: [],
        },
      ],
    },
  };
  const { servico } = criarServicoFalso({
    sincronizarItem: async () => resultado,
  });
  const banco = criarPoolTransacional({ falharImportacao: true });
  const app = await iniciarApp(servico, banco.pool);
  const errosRegistrados = [];
  const erroOriginal = console.error;
  console.error = (...args) => errosRegistrados.push(args);

  try {
    const resposta = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie: criarCookie(),
      corpo: { itemId: ITEM_ID },
    });

    assert.equal(resposta.status, 500);
    assert.deepEqual(resposta.dados, {
      erro: "Erro interno do servidor.",
    });
    assert.equal(banco.eventos[0], "getConnection");
    assert.equal(banco.eventos[1], "begin");
    assert.equal(banco.eventos.at(-2), "rollback");
    assert.equal(banco.eventos.at(-1), "release");
    assert.ok(!banco.eventos.includes("commit"));
    assert.equal(banco.pool.execucoes.length, 0);
    assert.equal(errosRegistrados.length, 1);
    assert.ok(!JSON.stringify(errosRegistrados).includes("apiKey"));
  } finally {
    console.error = erroOriginal;
    await app.fechar();
  }
});

test("POST /sincronizar responde 202 para pendências e 409/422 para estados que exigem ação ou falharam", async () => {
  const casos = [
    {
      situacao: "processando",
      mensagem: "A sincronização ainda está em andamento.",
      status: 202,
      registra: true,
    },
    {
      situacao: "aguardando_autorizacao",
      mensagem: "Falta autorizar o acesso no aplicativo da instituição.",
      status: 202,
      registra: true,
    },
    {
      situacao: "aguardando_usuario",
      mensagem: "Sua instituição pediu uma confirmação extra.",
      status: 409,
      codigo: "PLUGGY_AGUARDANDO_USUARIO",
      registra: false,
    },
    {
      situacao: "erro",
      mensagem: "Não conseguimos entrar na sua instituição.",
      status: 422,
      codigo: "PLUGGY_CONEXAO_FALHOU",
      registra: false,
    },
  ];

  for (const caso of casos) {
    const { servico } = criarServicoFalso({
      sincronizarItem: async () => ({
        situacao: caso.situacao,
        mensagem: caso.mensagem,
        item: { id: ITEM_ID, status: "UPDATING", executionStatus: "CREATED" },
      }),
    });
    const poolBanco = criarPoolFalso();
    const app = await iniciarApp(servico, poolBanco);

    try {
      const resposta = await chamar(app.url, "/api/pluggy/sincronizar", {
        metodo: "POST",
        cookie: criarCookie(),
        corpo: { itemId: ITEM_ID },
      });

      assert.equal(resposta.status, caso.status, `situação ${caso.situacao}`);

      if (caso.status === 202) {
        assert.equal(resposta.dados.situacao, caso.situacao);
        assert.equal(resposta.dados.mensagem, caso.mensagem);
      } else {
        assert.equal(resposta.dados.erro, caso.mensagem);
        assert.equal(resposta.dados.codigo, caso.codigo);
      }

      assert.equal(
        poolBanco.execucoes.length,
        caso.registra ? 1 : 0,
        `registro para situação ${caso.situacao}`,
      );
    } finally {
      await app.fechar();
    }
  }
});

test("POST /sincronizar propaga erros de posse, item inexistente e indisponibilidade", async () => {
  const casos = [
    {
      erro: new ErroPluggy("Essa conexão não pertence à sua conta.", {
        status: 403,
        codigo: "PLUGGY_ITEM_NAO_PERTENCE",
      }),
      status: 403,
      codigo: "PLUGGY_ITEM_NAO_PERTENCE",
    },
    {
      erro: new ErroPluggy("Conexão não encontrada no Pluggy.", {
        status: 404,
        codigo: "PLUGGY_ITEM_NAO_ENCONTRADO",
      }),
      status: 404,
      codigo: "PLUGGY_ITEM_NAO_ENCONTRADO",
    },
    {
      erro: new ErroPluggy(
        "Não consegui falar com o Pluggy agora. Tente novamente em instantes.",
        { status: 502, codigo: "PLUGGY_INDISPONIVEL" },
      ),
      status: 502,
      codigo: "PLUGGY_INDISPONIVEL",
    },
  ];

  for (const caso of casos) {
    const { servico } = criarServicoFalso({
      sincronizarItem: async () => {
        throw caso.erro;
      },
    });
    const poolBanco = criarPoolFalso();
    const app = await iniciarApp(servico, poolBanco);

    try {
      const resposta = await chamar(app.url, "/api/pluggy/sincronizar", {
        metodo: "POST",
        cookie: criarCookie(),
        corpo: { itemId: ITEM_ID },
      });

      assert.equal(resposta.status, caso.status);
      assert.deepEqual(resposta.dados, {
        erro: caso.erro.message,
        codigo: caso.codigo,
      });
      assert.equal(poolBanco.execucoes.length, 0);
    } finally {
      await app.fechar();
    }
  }
});

test("POST /sincronizar mantém a resposta de sucesso se o registro no banco falhar", async () => {
  const resultado = criarResultadoPronto();
  const { servico } = criarServicoFalso({
    sincronizarItem: async () => resultado,
  });
  const poolBanco = criarPoolFalso({ falhar: true });
  const app = await iniciarApp(servico, poolBanco);
  const errosRegistrados = [];
  const erroOriginal = console.error;
  console.error = (...args) => errosRegistrados.push(args);

  try {
    const resposta = await chamar(app.url, "/api/pluggy/sincronizar", {
      metodo: "POST",
      cookie: criarCookie(),
      corpo: { itemId: ITEM_ID },
    });

    assert.equal(resposta.status, 200);
    assert.equal(resposta.dados.situacao, "pronto");
    assert.equal(errosRegistrados.length, 1);
    assert.ok(!JSON.stringify(errosRegistrados).includes("apiKey"));
  } finally {
    console.error = erroOriginal;
    await app.fechar();
  }
});

test("GET /conexoes lista apenas as conexões do usuário da sessão", async () => {
  const linhas = [
    {
      itemId: ITEM_ID,
      connectorId: 201,
      connectorNome: "Banco Exemplo",
      status: "UPDATED",
      executionStatus: "SUCCESS",
      dataConexao: "2026-12-26T10:00:00.000Z",
      dataAtualizacao: "2026-12-26T10:00:00.000Z",
    },
  ];
  const poolBanco = criarPoolFalso({ linhas });
  const { servico } = criarServicoFalso();
  const app = await iniciarApp(servico, poolBanco);

  try {
    const resposta = await chamar(app.url, "/api/pluggy/conexoes", {
      cookie: criarCookie({ id_usuario: 77 }),
    });

    assert.equal(resposta.status, 200);
    assert.deepEqual(resposta.dados, { conexoes: linhas });
    assert.equal(resposta.cabecalhos.get("cache-control"), "no-store");
    assert.equal(poolBanco.execucoes.length, 1);
    assert.match(poolBanco.execucoes[0].sql, /FROM pluggy_itens/i);
    assert.deepEqual(poolBanco.execucoes[0].parametros, [77]);
  } finally {
    await app.fechar();
  }
});

test("limitador de /connect-token bloqueia excesso de tentativas por IP", async () => {
  let chamadasServico = 0;
  const { servico } = criarServicoFalso({
    criarConnectToken: async () => {
      chamadasServico += 1;
      return { accessToken: "token-limitado" };
    },
  });
  const app = await iniciarApp(servico);
  const cookie = criarCookie();

  try {
    for (let indice = 0; indice < 10; indice += 1) {
      const resposta = await chamar(app.url, "/api/pluggy/connect-token", {
        metodo: "POST",
        cookie,
      });
      assert.equal(resposta.status, 200);
    }

    const bloqueada = await chamar(app.url, "/api/pluggy/connect-token", {
      metodo: "POST",
      cookie,
    });
    assert.equal(bloqueada.status, 429);
    assert.match(bloqueada.dados.erro, /Muitas tentativas/);
    assert.equal(chamadasServico, 10);
  } finally {
    await app.fechar();
  }
});
