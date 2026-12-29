const { test, expect } = require("@playwright/test");
const {
  iniciarServidorEstatico,
  mockarUsuario,
  mockarLogout,
} = require("./helpers");

let servidor;

test.beforeAll(async () => {
  servidor = await iniciarServidorEstatico();
});

test.afterAll(async () => {
  await servidor.fechar();
});

const DASHBOARD_ZERADO = {
  saldo_total: 0,
  receitas_mes: 0,
  despesas_mes: 0,
  resultado_mes: 0,
  total_contas: 0,
  ultimas_movimentacoes: [],
};

const DASHBOARD_COM_DADOS = {
  saldo_total: 1500.5,
  receitas_mes: 3200,
  despesas_mes: 1699.5,
  resultado_mes: 1500.5,
  total_contas: 2,
  ultimas_movimentacoes: [
    {
      id_lancamento: 1,
      descricao: "Salário",
      tipo: "receita",
      valor: 3200,
      data_lancamento: "2026-12-05",
      status: "pago",
      conta: "Conta principal",
      categoria: "Trabalho",
    },
    {
      id_lancamento: 2,
      descricao: "Mercado",
      tipo: "despesa",
      valor: 450.25,
      data_lancamento: "2026-12-10",
      status: "pago",
      conta: "Conta principal",
      categoria: "Alimentação",
    },
  ],
};

async function prepararPagina(page, { nome = "Maria Silva" } = {}) {
  await page.addInitScript(() => {
    window.__alertas = [];
    window.alert = (mensagem) => window.__alertas.push(String(mensagem));
  });
  await mockarUsuario(page, nome);
  await mockarLogout(page);
}

test("dashboard não exibe R$ 0,00 durante o carregamento e evita indicadores duplicados", async ({
  page,
}) => {
  const errosConsole = [];
  page.on("console", (mensagem) => {
    if (mensagem.type() === "error") {
      errosConsole.push(mensagem.text());
    }
  });
  page.on("pageerror", (erro) => errosConsole.push(String(erro)));

  await prepararPagina(page);

  let liberar;
  const aguardando = new Promise((resolver) => {
    liberar = resolver;
  });

  await page.route("**/api/dashboard", async (rota) => {
    await aguardando;
    await rota.fulfill({ json: DASHBOARD_ZERADO });
  });

  await page.goto(`${servidor.url}/dashboard.html`);

  const main = page.locator("main");
  await expect(main).toBeVisible();
  await expect(page.locator("#saldoTotal")).toBeVisible();
  await expect(main).not.toContainText("R$ 0,00");
  await expect(main.locator(".skeleton").first()).toBeVisible();

  liberar();

  await expect(page.locator("#saldoTotal")).toContainText("R$ 0,00");
  await expect(page.locator("#receitasMes")).toContainText("R$ 0,00");
  await expect(page.locator("#despesasMes")).toContainText("R$ 0,00");

  await expect(page.getByText("Resumo financeiro", { exact: true })).toHaveCount(0);
  await expect(page.locator("#resumoReceitas")).toHaveCount(0);
  await expect(page.getByText("Receitas do mês", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Despesas do mês", { exact: true })).toHaveCount(1);

  await expect(main).toContainText("Seu caderno está em branco.");
  await expect(
    main.getByRole("link", { name: "Registrar movimentação" }),
  ).toHaveAttribute("href", "movimentacoes.html");

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(errosConsole).toEqual([]);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});

test("erro 500 no dashboard mostra estado de erro do Leon$ sem alert() e permite tentar novamente", async ({
  page,
}) => {
  await prepararPagina(page);

  let tentativas = 0;
  await page.route("**/api/dashboard", async (rota) => {
    tentativas += 1;
    if (tentativas === 1) {
      await rota.fulfill({
        status: 500,
        json: { erro: "Não foi possível carregar o dashboard." },
      });
      return;
    }
    await rota.fulfill({ json: DASHBOARD_COM_DADOS });
  });

  await page.goto(`${servidor.url}/dashboard.html`);

  const erro = page.locator(".estado-erro");
  await expect(erro).toBeVisible();
  await expect(erro).toContainText("Não consegui abrir seu painel agora.");
  await expect(erro).toContainText("Tentar novamente");
  await expect(
    page.getByText("Últimas movimentações", { exact: true }),
  ).toBeHidden();

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);

  await erro.getByRole("button", { name: "Tentar novamente" }).click();

  await expect(erro).toHaveCount(0);
  await expect(page.locator("#saldoTotal")).toContainText("R$ 1.500,50");
  await expect(page.locator("#receitasMes")).toContainText("R$ 3.200,00");
  await expect(page.locator("#despesasMes")).toContainText("R$ 1.699,50");
  await expect(page.locator("#resultadoMes")).toContainText("R$ 1.500,50");
  await expect(page.locator("#totalContas")).toContainText("2");

  const lista = page.locator("#listaMovimentacoes");
  await expect(lista).toContainText("Salário");
  await expect(lista).toContainText("Mercado");
  await expect(lista).toContainText("05/12/2026");
  await expect(lista).toContainText("+ R$ 3.200,00");
  await expect(lista).toContainText("- R$ 450,25");
  await expect(lista).not.toContainText("Seu caderno está em branco.");

  expect(tentativas).toBe(2);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});
