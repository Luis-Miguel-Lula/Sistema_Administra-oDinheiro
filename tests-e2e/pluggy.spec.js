const { test, expect } = require("@playwright/test");
const {
  iniciarServidorEstatico,
  mockarUsuario,
  mockarLogout,
} = require("./helpers");

let servidor;

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

const SCRIPT_WIDGET_FALSO = `
window.__pluggyWidgets = [];
window.PluggyConnect = class {
  constructor(opcoes) {
    this.opcoes = opcoes;
    window.__pluggyUltimoWidget = opcoes;
    window.__pluggyWidgets.push(opcoes);
  }
  init() {
    window.__pluggyIniciado = true;
    return Promise.resolve();
  }
};
`;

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
        id: "22222222-2222-4222-8222-222222222222",
        tipo: "BANCO",
        subtipo: "CHECKING_ACCOUNT",
        nome: "Conta Principal",
        moeda: "BRL",
        saldo: 1500.5,
        limite: null,
        limiteDisponivel: null,
        quantidadeTransacoes: 2,
      },
      {
        id: "33333333-3333-4333-8333-333333333333",
        tipo: "CARTAO",
        subtipo: "CREDIT_CARD",
        nome: "Cartão Principal",
        moeda: "BRL",
        saldo: 320.4,
        limite: 5000,
        limiteDisponivel: 4679.6,
        quantidadeTransacoes: 1,
      },
    ],
    resumo: {
      quantidadeContas: 1,
      quantidadeCartoes: 1,
      quantidadeTransacoes: 3,
    },
  };
}

function contaInicial(extra = {}) {
  return {
    id_conta: 1,
    nome: "Conta já cadastrada",
    tipo: "corrente",
    instituicao: "Banco Antigo",
    saldo_inicial: "1000.00",
    saldo_atual: "1000.00",
    data_criacao: "2026-12-01T10:00:00.000Z",
    status: "ativa",
    ...extra,
  };
}

test.beforeAll(async () => {
  servidor = await iniciarServidorEstatico();
});

test.afterAll(async () => {
  await servidor.fechar();
});

async function prepararPagina(page) {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await page.addInitScript(() => {
    window.__alertas = [];
    window.alert = (mensagem) => window.__alertas.push(String(mensagem));
    window.confirm = (mensagem) => {
      window.__alertas.push(String(mensagem));
      return true;
    };
    window.prompt = (mensagem) => {
      window.__alertas.push(String(mensagem));
      return null;
    };
  });

  await page.route("https://cdn.pluggy.ai/**", (rota) =>
    rota.fulfill({
      contentType: "application/javascript; charset=utf-8",
      body: SCRIPT_WIDGET_FALSO,
    }),
  );

  return errosDePagina;
}

async function semTransbordo(page) {
  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
}

async function aguardarWidgets(page, quantidade) {
  await expect
    .poll(() =>
      page.evaluate(() => (window.__pluggyWidgets || []).length),
    )
    .toBe(quantidade);
}

test("conectar banco pelo Pluggy em contas mostra o resumo, recarrega a lista e mantém o layout", async ({
  page,
}) => {
  const errosDePagina = await prepararPagina(page);

  let contasGet = 0;
  let tokenChamadas = 0;
  const sincronizacoes = [];

  await mockarUsuario(page);
  await mockarLogout(page);

  await page.route(/\/api\/contas$/, async (rota) => {
    contasGet += 1;
    await rota.fulfill({ json: [contaInicial()] });
  });

  await page.route(/\/api\/pluggy\/connect-token$/, async (rota) => {
    expect(rota.request().method()).toBe("POST");
    tokenChamadas += 1;
    await rota.fulfill({
      json: { accessToken: "connect-token-e2e", includeSandbox: true },
    });
  });

  await page.route(/\/api\/pluggy\/sincronizar$/, async (rota) => {
    expect(rota.request().method()).toBe("POST");
    sincronizacoes.push(rota.request().postDataJSON());
    await rota.fulfill({ json: criarResultadoPronto() });
  });

  await page.goto(`${servidor.url}/contas.html`);

  await expect(
    page.locator("#listaContas .conta-card").filter({
      hasText: "Conta já cadastrada",
    }),
  ).toBeVisible();

  const botao = page.locator("#btnConectarPluggy");
  await expect(
    page.getByRole("button", { name: "Conectar banco ou cartão" }),
  ).toBeVisible();
  await expect(botao).toBeEnabled();

  const regiao = page.locator("#pluggyRegiao");
  await expect(regiao).toHaveAttribute("aria-live", "polite");
  await expect(regiao).toBeHidden();

  await botao.click();

  await aguardarWidgets(page, 1);
  await expect(botao).toBeDisabled();
  await expect(botao).toHaveAttribute("aria-busy", "true");

  const opcoesWidget = await page.evaluate(() => ({
    connectToken: window.__pluggyUltimoWidget.connectToken,
    includeSandbox: window.__pluggyUltimoWidget.includeSandbox,
    language: window.__pluggyUltimoWidget.language,
    theme: window.__pluggyUltimoWidget.theme,
    iniciado: window.__pluggyIniciado,
    urlScript: document.querySelector('script[data-leon-pluggy="true"]')?.src,
  }));

  expect(opcoesWidget).toEqual({
    connectToken: "connect-token-e2e",
    includeSandbox: true,
    language: "pt",
    theme: "light",
    iniciado: true,
    urlScript:
      "https://cdn.pluggy.ai/pluggy-connect/v2.10.1/pluggy-connect.js",
  });

  await expect(regiao).toBeVisible();
  await expect(regiao).toContainText("Janela de conexão aberta");
  await semTransbordo(page);

  await page.evaluate((itemId) => {
    window.__pluggyUltimoWidget.onSuccess({ item: { id: itemId } });
  }, ITEM_ID);

  await expect(regiao).toContainText("Conexão com Banco Exemplo concluída");
  await expect(regiao).toContainText(
    "Encontrei 1 conta, 1 cartão e 3 movimentações.",
  );
  await expect(regiao).toContainText("Conta Principal");
  await expect(regiao).toContainText("Conta corrente");
  await expect(regiao).toContainText(/Saldo: R\$\s1\.500,50/);
  await expect(regiao).toContainText("2 movimentações");
  await expect(regiao).toContainText("Cartão Principal");
  await expect(regiao).toContainText("Cartão de crédito");
  await expect(regiao).toContainText(/Fatura atual: R\$\s320,40/);
  await expect(regiao).toContainText(
    /Limite: R\$\s5\.000,00 \(disponível: R\$\s4\.679,60\)/,
  );

  expect(tokenChamadas).toBe(1);
  expect(sincronizacoes).toEqual([{ itemId: ITEM_ID }]);

  await expect(page.locator("#statusPagina")).toContainText(
    "Conexão concluída com sucesso!",
  );
  await expect
    .poll(() => contasGet, { message: "lista de contas recarregada" })
    .toBeGreaterThanOrEqual(2);

  await expect(botao).toBeEnabled();
  await expect(botao).not.toHaveAttribute("aria-busy", "true");
  await semTransbordo(page);

  await regiao.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(regiao).toBeHidden();
  await expect(regiao).toBeEmpty();

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("pendência, erro definitivo, fechamento e nova tentativa funcionam em cartões", async ({
  page,
}) => {
  const errosDePagina = await prepararPagina(page);

  let cartoesGet = 0;
  let tokenChamadas = 0;
  const sincronizacoes = [];

  await mockarUsuario(page);
  await mockarLogout(page);

  await page.route(/\/api\/cartoes$/, async (rota) => {
    if (rota.request().method() !== "GET") {
      await rota.fallback();
      return;
    }
    cartoesGet += 1;
    await rota.fulfill({ json: [] });
  });
  await page.route(/\/api\/compras-cartao\/compras$/, (rota) =>
    rota.fulfill({ json: [] }),
  );
  await page.route(/\/api\/compras-cartao\/faturas$/, (rota) =>
    rota.fulfill({ json: [] }),
  );
  await page.route(/\/api\/lancamentos\/categorias$/, (rota) =>
    rota.fulfill({ json: [] }),
  );
  await page.route(/\/api\/contas$/, (rota) =>
    rota.fulfill({ json: [] }),
  );

  await page.route(/\/api\/pluggy\/connect-token$/, async (rota) => {
    tokenChamadas += 1;
    await rota.fulfill({
      json: { accessToken: `connect-token-${tokenChamadas}`, includeSandbox: false },
    });
  });

  await page.route(/\/api\/pluggy\/sincronizar$/, async (rota) => {
    sincronizacoes.push(rota.request().postDataJSON());

    if (sincronizacoes.length === 1) {
      await rota.fulfill({
        status: 202,
        json: {
          situacao: "processando",
          mensagem:
            "A sincronização ainda está em andamento. Toque em “Verificar conexão” em instantes.",
          item: { id: ITEM_ID, status: "UPDATING", executionStatus: "CREATED" },
        },
      });
      return;
    }

    if (sincronizacoes.length === 2) {
      await rota.fulfill({
        status: 202,
        json: {
          situacao: "aguardando_autorizacao",
          mensagem:
            "Falta autorizar o acesso no aplicativo ou site da sua instituição. Autorize e depois toque em “Verificar conexão”.",
          item: {
            id: ITEM_ID,
            status: "OUTDATED",
            executionStatus: "USER_AUTHORIZATION_PENDING",
          },
        },
      });
      return;
    }

    await rota.fulfill({ json: criarResultadoPronto() });
  });

  await page.goto(`${servidor.url}/cartoes.html`);

  const botao = page.locator("#btnConectarPluggy");
  const regiao = page.locator("#pluggyRegiao");
  await expect(botao).toBeVisible();
  await expect(botao).toBeEnabled();
  await expect.poll(() => cartoesGet).toBeGreaterThanOrEqual(1);
  await expect(regiao).toBeHidden();

  // 1) Widget sinaliza autorização pendente no onError.
  await botao.click();
  await aguardarWidgets(page, 1);
  expect(
    await page.evaluate(() => window.__pluggyUltimoWidget.includeSandbox),
  ).toBe(false);

  await page.evaluate((itemId) => {
    window.__pluggyUltimoWidget.onError({
      message: "Pending authorization",
      code: "USER_AUTHORIZATION_PENDING",
      data: {
        item: { id: itemId, executionStatus: "USER_AUTHORIZATION_PENDING" },
      },
    });
  }, ITEM_ID);

  await expect(regiao).toContainText("Falta autorizar sua instituição");
  await expect(
    regiao.getByRole("button", { name: "Verificar conexão" }),
  ).toBeVisible();
  await expect(botao).toBeEnabled();
  expect(sincronizacoes).toHaveLength(0);
  await semTransbordo(page);

  // 2) Verificar conexão consulta o backend; processando e depois aguardando.
  await regiao.getByRole("button", { name: "Verificar conexão" }).click();

  await expect(regiao).toContainText("Sincronização em andamento");
  await expect(regiao).toContainText(
    "A sincronização ainda está em andamento.",
  );
  await expect(botao).toBeEnabled();
  expect(sincronizacoes).toEqual([{ itemId: ITEM_ID }]);

  await regiao.getByRole("button", { name: "Verificar conexão" }).click();

  await expect(regiao).toContainText("Falta autorizar sua instituição");
  await expect(regiao).toContainText(
    "Falta autorizar o acesso no aplicativo ou site da sua instituição.",
  );
  expect(sincronizacoes).toEqual([
    { itemId: ITEM_ID },
    { itemId: ITEM_ID },
  ]);
  expect(tokenChamadas).toBe(1);
  await semTransbordo(page);

  await regiao.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(regiao).toBeHidden();

  // 3) Erro definitivo de origem bloqueada: sem "Tentar novamente".
  await botao.click();
  await aguardarWidgets(page, 2);

  await page.evaluate(() => {
    window.__pluggyUltimoWidget.onError({
      code: "CONNECT_EMBED_ORIGIN_NOT_ALLOWED",
      message: "Embed origin not allowed",
    });
  });

  await expect(regiao).toContainText("domínios autorizados");
  await expect(
    regiao.getByRole("button", { name: "Tentar novamente" }),
  ).toHaveCount(0);
  await expect(botao).toBeEnabled();
  await semTransbordo(page);
  await regiao.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(regiao).toBeHidden();

  // 4) Fechar o widget antes de concluir mostra aviso neutro.
  await botao.click();
  await aguardarWidgets(page, 3);
  await page.evaluate(() => {
    window.__pluggyUltimoWidget.onClose();
  });

  await expect(regiao).toContainText("Conexão não concluída");
  await expect(botao).toBeEnabled();
  await regiao.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(regiao).toBeHidden();

  // 5) Erro de credenciais permite tentar novamente e concluir.
  await botao.click();
  await aguardarWidgets(page, 4);

  await page.evaluate(() => {
    window.__pluggyUltimoWidget.onError({
      message: "Login error",
      data: { item: { executionStatus: "INVALID_CREDENTIALS" } },
    });
  });

  await expect(regiao).toContainText(
    "Não conseguimos entrar na sua instituição.",
  );
  const tentarNovamente = regiao.getByRole("button", {
    name: "Tentar novamente",
  });
  await expect(tentarNovamente).toBeVisible();
  await expect(botao).toBeEnabled();

  await tentarNovamente.click();
  await aguardarWidgets(page, 5);
  expect(tokenChamadas).toBe(5);

  await page.evaluate((itemId) => {
    window.__pluggyUltimoWidget.onSuccess({ item: { id: itemId } });
  }, ITEM_ID);

  await expect(regiao).toContainText("Conexão com Banco Exemplo concluída");
  await expect(regiao).toContainText("Conta Principal");
  await expect(regiao).toContainText("Cartão Principal");
  await expect(page.locator("#statusPagina")).toContainText(
    "Conexão concluída com sucesso!",
  );
  expect(sincronizacoes).toEqual([
    { itemId: ITEM_ID },
    { itemId: ITEM_ID },
    { itemId: ITEM_ID },
  ]);
  await expect
    .poll(() => cartoesGet, { message: "cartões recarregados" })
    .toBeGreaterThanOrEqual(2);
  await expect(botao).toBeEnabled();
  await semTransbordo(page);

  await regiao.getByRole("button", { name: "Fechar aviso" }).click();
  await expect(regiao).toBeHidden();

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

const DASHBOARD_VAZIO = {
  saldo_total: 0,
  receitas_mes: 0,
  despesas_mes: 0,
  resultado_mes: 0,
  total_contas: 0,
  ultimas_movimentacoes: [],
};

async function prepararBoasVindas(page) {
  await page.addInitScript(() => {
    try {
      if (!window.sessionStorage.getItem("teste.telinhaJaIniciada")) {
        window.sessionStorage.setItem("teste.telinhaJaIniciada", "1");
        window.sessionStorage.setItem("leon.boasVindasPluggy", "1");
      }
    } catch (erro) {
      /* ambiente sem sessionStorage */
    }
  });
}

test("telinha pós-cadastro explica o Pluggy, não abre o widget sozinha e pode ser pulada", async ({
  page,
}) => {
  const errosDePagina = await prepararPagina(page);

  await prepararBoasVindas(page);
  await mockarUsuario(page);
  await mockarLogout(page);

  let tokenChamadas = 0;

  await page.route(/\/api\/dashboard$/, (rota) =>
    rota.fulfill({ json: DASHBOARD_VAZIO }),
  );
  await page.route(/\/api\/pluggy\/connect-token$/, async (rota) => {
    tokenChamadas += 1;
    await rota.fulfill({
      json: { accessToken: "nao-deveria-acontecer", includeSandbox: true },
    });
  });

  await page.goto(`${servidor.url}/dashboard.html`);

  const dialogo = page.getByRole("dialog", {
    name: "Vamos conectar seu banco ou cartão?",
  });
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText(
    "Pense no Pluggy como uma ponte segura",
  );
  await expect(dialogo).toContainText("Escolha a instituição");
  await expect(dialogo).toContainText("Sua senha nunca passa pelo Leon");
  await expect(page.locator("#btnConectarBoasVindas")).toBeFocused();

  const btnConectar = dialogo.getByRole("button", {
    name: "Conectar banco ou cartão",
  });
  const btnPular = dialogo.getByRole("button", { name: "Agora não" });
  await expect(btnConectar).toBeVisible();
  await expect(btnPular).toBeVisible();

  // A telinha só oferece conectar; o widget não abre sozinho.
  expect(await page.evaluate(() => (window.__pluggyWidgets || []).length)).toBe(
    0,
  );
  expect(tokenChamadas).toBe(0);
  await semTransbordo(page);

  await btnPular.click();
  await expect(dialogo).toBeHidden();
  expect(
    await page.evaluate(() =>
      window.sessionStorage.getItem("leon.boasVindasPluggy"),
    ),
  ).toBeNull();

  await page.reload();
  await expect(page.locator("#dialogoBoasVindas")).toBeHidden();
  expect(
    await page.evaluate(() =>
      window.sessionStorage.getItem("leon.boasVindasPluggy"),
    ),
  ).toBeNull();
  expect(tokenChamadas).toBe(0);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("conectar pela telinha de boas-vindas importa os dados e mantém o resumo no diálogo", async ({
  page,
}) => {
  const errosDePagina = await prepararPagina(page);

  await prepararBoasVindas(page);
  await mockarUsuario(page);
  await mockarLogout(page);

  let dashboardGet = 0;

  await page.route(/\/api\/dashboard$/, async (rota) => {
    dashboardGet += 1;
    await rota.fulfill({ json: DASHBOARD_VAZIO });
  });
  await page.route(/\/api\/pluggy\/connect-token$/, (rota) =>
    rota.fulfill({
      json: { accessToken: "connect-token-boas-vindas", includeSandbox: false },
    }),
  );
  await page.route(/\/api\/pluggy\/sincronizar$/, (rota) =>
    rota.fulfill({
      json: {
        ...criarResultadoPronto(),
        importacao: {
          contasImportadas: 1,
          contasCriadas: 1,
          cartoesImportados: 1,
          cartoesCriados: 1,
          lancamentosImportados: 3,
          lancamentosCriados: 3,
          comprasImportadas: 1,
          comprasCriadas: 1,
          ignorados: 0,
        },
      },
    }),
  );

  await page.goto(`${servidor.url}/dashboard.html`);

  const dialogo = page.getByRole("dialog", {
    name: "Vamos conectar seu banco ou cartão?",
  });
  await expect(dialogo).toBeVisible();
  await expect.poll(() => dashboardGet).toBeGreaterThanOrEqual(1);
  expect(await page.evaluate(() => (window.__pluggyWidgets || []).length)).toBe(
    0,
  );

  await dialogo
    .getByRole("button", { name: "Conectar banco ou cartão" })
    .click();
  await aguardarWidgets(page, 1);

  expect(
    await page.evaluate(() => ({
      connectToken: window.__pluggyUltimoWidget.connectToken,
      includeSandbox: window.__pluggyUltimoWidget.includeSandbox,
      iniciado: window.__pluggyIniciado,
    })),
  ).toEqual({
    connectToken: "connect-token-boas-vindas",
    includeSandbox: false,
    iniciado: true,
  });

  const regiao = page.locator("#pluggyBoasVindasRegiao");
  await expect(regiao).toBeVisible();
  await expect(regiao).toContainText("Janela de conexão aberta");
  await semTransbordo(page);

  await page.evaluate((itemId) => {
    window.__pluggyUltimoWidget.onSuccess({ item: { id: itemId } });
  }, ITEM_ID);

  await expect(regiao).toContainText("Conexão com Banco Exemplo concluída");
  await expect(regiao).toContainText(
    "Encontrei 1 conta, 1 cartão e 3 movimentações.",
  );
  await expect(regiao).toContainText("Tudo já foi importado para o seu Leon.");
  await expect(regiao).toContainText("Conta Principal");
  await expect(regiao).toContainText("Cartão Principal");
  await expect(
    dialogo.getByRole("button", { name: "Ver meu painel" }),
  ).toBeVisible();
  await expect.poll(() => dashboardGet).toBeGreaterThanOrEqual(2);
  await semTransbordo(page);

  expect(
    await page.evaluate(() =>
      window.sessionStorage.getItem("leon.boasVindasPluggy"),
    ),
  ).toBeNull();

  await dialogo.getByRole("button", { name: "Ver meu painel" }).click();
  await expect(dialogo).toBeHidden();
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});
