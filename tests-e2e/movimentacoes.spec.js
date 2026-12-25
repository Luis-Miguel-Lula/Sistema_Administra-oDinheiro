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

const CONTA_PRINCIPAL = {
  id_conta: 1,
  nome: "Conta principal",
  tipo: "corrente",
  instituicao: "Banco Exemplo",
  saldo_inicial: "1000.00",
  saldo_atual: "1500.00",
  status: "ativa",
};

const CATEGORIAS = [
  { id_categoria: 10, nome: "Alimentação", tipo: "despesa" },
  { id_categoria: 11, nome: "Salário", tipo: "receita" },
];

const FONTES = [{ id_fonte_renda: 20, nome: "CLT", tipo: "receita" }];

function movimentacaoInicial(extra = {}) {
  return {
    id_lancamento: 1,
    id_conta: 1,
    id_categoria: 10,
    id_fonte_renda: null,
    tipo: "despesa",
    descricao: "Aluguel",
    valor: "1200.00",
    data_lancamento: "2026-12-05",
    data_vencimento: null,
    data_pagamento: "2026-12-05",
    status: "pendente",
    observacao: null,
    conta: "Conta principal",
    categoria: "Moradia",
    fonte_renda: null,
    ...extra,
  };
}

async function prepararSemAlertas(page) {
  await page.addInitScript(() => {
    window.__alertas = [];
    window.alert = (mensagem) => window.__alertas.push(String(mensagem));
    window.confirm = (mensagem) => {
      window.__alertas.push(String(mensagem));
      return true;
    };
  });
}

async function montarApi(page, { movimentacoes = [], falhasPost = 0 } = {}) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    movimentacoes: movimentacoes.map((item) => ({ ...item })),
    proximoId:
      movimentacoes.reduce(
        (maior, item) => Math.max(maior, Number(item.id_lancamento) || 0),
        0,
      ) + 1,
    falhasPostRestantes: falhasPost,
    posts: [],
    puts: [],
    cancelamentos: [],
  };

  const categoriaPorId = new Map(
    CATEGORIAS.map((categoria) => [categoria.id_categoria, categoria]),
  );
  const fontePorId = new Map(FONTES.map((fonte) => [fonte.id_fonte_renda, fonte]));

  await page.route(/\/api\/contas$/, (rota) =>
    rota.fulfill({ json: [CONTA_PRINCIPAL] }),
  );

  await page.route(/\/api\/lancamentos\/categorias$/, (rota) =>
    rota.fulfill({ json: CATEGORIAS }),
  );

  await page.route(/\/api\/lancamentos\/fontes-renda$/, (rota) =>
    rota.fulfill({ json: FONTES }),
  );

  await page.route(/\/api\/lancamentos(\?.*)?$/, async (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      const url = new URL(rota.request().url());
      const tipo = url.searchParams.get("tipo");
      const status = url.searchParams.get("status");
      const lista = estado.movimentacoes.filter(
        (item) =>
          (!tipo || item.tipo === tipo) && (!status || item.status === status),
      );
      await rota.fulfill({ json: lista });
      return;
    }

    if (metodo === "POST") {
      const corpo = rota.request().postDataJSON();
      estado.posts.push(corpo);

      if (estado.falhasPostRestantes > 0) {
        estado.falhasPostRestantes -= 1;
        await rota.fulfill({
          status: 500,
          json: { erro: "Erro ao cadastrar movimentação." },
        });
        return;
      }

      const id = estado.proximoId;
      estado.proximoId += 1;
      const categoria = categoriaPorId.get(Number(corpo.id_categoria));
      const fonte = fontePorId.get(Number(corpo.id_fonte_renda));

      estado.movimentacoes.unshift({
        id_lancamento: id,
        id_conta: Number(corpo.id_conta),
        id_categoria: corpo.id_categoria,
        id_fonte_renda: corpo.id_fonte_renda,
        tipo: corpo.tipo,
        descricao: corpo.descricao,
        valor: Number(corpo.valor).toFixed(2),
        data_lancamento: corpo.data_lancamento,
        data_vencimento: corpo.data_vencimento,
        data_pagamento: corpo.data_pagamento,
        status: corpo.status,
        observacao: corpo.observacao,
        conta: CONTA_PRINCIPAL.nome,
        categoria: categoria ? categoria.nome : null,
        fonte_renda: fonte ? fonte.nome : null,
      });

      await rota.fulfill({
        status: 201,
        json: {
          mensagem: "Movimentação cadastrada com sucesso!",
          id_lancamento: id,
        },
      });
    }
  });

  await page.route(/\/api\/lancamentos\/\d+$/, async (rota) => {
    if (rota.request().method() !== "PUT") {
      await rota.fallback();
      return;
    }

    const id = Number(new URL(rota.request().url()).pathname.split("/").pop());
    const corpo = rota.request().postDataJSON();
    estado.puts.push({ id, corpo });

    const item = estado.movimentacoes.find(
      (movimentacao) => Number(movimentacao.id_lancamento) === id,
    );
    if (item) {
      Object.assign(item, {
        id_conta: Number(corpo.id_conta),
        id_categoria: corpo.id_categoria,
        id_fonte_renda: corpo.id_fonte_renda,
        tipo: corpo.tipo,
        descricao: corpo.descricao,
        valor: Number(corpo.valor).toFixed(2),
        data_lancamento: corpo.data_lancamento,
        data_vencimento: corpo.data_vencimento,
        data_pagamento: corpo.data_pagamento,
        status: corpo.status,
        observacao: corpo.observacao,
        categoria: categoriaPorId.get(Number(corpo.id_categoria))
          ? categoriaPorId.get(Number(corpo.id_categoria)).nome
          : null,
        fonte_renda: fontePorId.get(Number(corpo.id_fonte_renda))
          ? fontePorId.get(Number(corpo.id_fonte_renda)).nome
          : null,
      });
    }

    await rota.fulfill({
      json: { mensagem: "Movimentação atualizada com sucesso!" },
    });
  });

  await page.route(/\/api\/lancamentos\/\d+\/cancelar$/, async (rota) => {
    const id = Number(
      new URL(rota.request().url()).pathname.split("/").slice(-2)[0],
    );
    estado.cancelamentos.push(id);

    const item = estado.movimentacoes.find(
      (movimentacao) => Number(movimentacao.id_lancamento) === id,
    );
    if (item) {
      item.status = "cancelado";
    }

    await rota.fulfill({
      json: { mensagem: "Movimentação cancelada com sucesso!" },
    });
  });

  return estado;
}

test("Nova movimentação valida inline, trata erro 500 sem alert e evita rolagem horizontal", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const estado = await montarApi(page, { falhasPost: 1 });

  await page.goto(`${servidor.url}/movimentacoes.html`);

  await expect(page.locator("#estadoMovimentacoes")).toContainText(
    "Seu caderno está em branco.",
  );
  await expect(
    page
      .locator("#estadoMovimentacoes")
      .getByRole("button", { name: "Registrar movimentação" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Nova despesa" }).click();
  const modal = page.locator("#modalMovimentacao");
  await expect(modal).toBeVisible();

  await modal.getByRole("button", { name: "Salvar movimentação" }).click();

  const erroDescricao = page.locator("#erroDescricao");
  const erroValor = page.locator("#erroValor");
  await expect(erroDescricao).toBeVisible();
  await expect(erroValor).toBeVisible();

  await expect(page.locator("#descricao")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#valor")).toHaveAttribute("aria-invalid", "true");
  expect(
    await page.locator("#descricao").getAttribute("aria-describedby"),
  ).toContain("erroDescricao");
  expect(await page.locator("#valor").getAttribute("aria-describedby")).toContain(
    "erroValor",
  );
  expect(estado.posts).toHaveLength(0);

  await page.locator("#descricao").fill("Mercado");
  await page.locator("#valor").fill("10000");
  await expect(page.locator("#valor")).toHaveValue("R$ 100,00");
  await page.locator("#conta").selectOption("1");

  await modal.getByRole("button", { name: "Salvar movimentação" }).click();

  const erroFormulario = page.locator("#erroFormMov");
  await expect(erroFormulario).toBeVisible();
  await expect(erroFormulario).toContainText(
    "Não consegui salvar sua movimentação agora.",
  );
  await expect(modal).toBeVisible();
  await expect(page.locator("#descricao")).toHaveValue("Mercado");
  await expect(page.locator("#valor")).toHaveValue("R$ 100,00");
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);

  await modal.getByRole("button", { name: "Salvar movimentação" }).click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText("Anotado!");
  expect(estado.posts).toHaveLength(2);
  expect(estado.posts[1]).toMatchObject({
    descricao: "Mercado",
    tipo: "despesa",
    valor: 100,
    id_conta: "1",
    status: "pago",
  });

  const linha = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Mercado" });
  await expect(linha).toBeVisible();
  await expect(linha).toContainText("- R$ 100,00");
  await expect(linha).toContainText("Pago");
  await expect(page.locator("#totalDespesas")).toContainText("R$ 100,00");

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);

  const largura = page.viewportSize().width;
  if (largura <= 600) {
    await expect(page.locator("#tabelaWrap thead")).toBeHidden();
    await expect(linha.locator(".celula-rotulo").first()).toBeVisible();
  } else {
    await expect(page.locator("#tabelaWrap thead")).toBeVisible();
  }

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("fluxo completo de movimentação: criar, listar, editar e cancelar com confirmação", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  const estado = await montarApi(page, {
    movimentacoes: [movimentacaoInicial()],
  });

  await page.goto(`${servidor.url}/movimentacoes.html`);

  const linhaAluguel = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Aluguel" });
  await expect(linhaAluguel).toBeVisible();
  await expect(linhaAluguel).toContainText("Pendente");

  // Criar receita
  await page.getByRole("button", { name: "Nova receita" }).click();
  const modal = page.locator("#modalMovimentacao");
  await expect(modal).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Nova receita");

  await page.locator("#descricao").fill("Salário");
  await page.locator("#valor").fill("320000");
  await page.locator("#conta").selectOption("1");
  await page.locator("#categoria").selectOption("11");
  await page.locator("#fonteRenda").selectOption("20");
  await modal.getByRole("button", { name: "Salvar movimentação" }).click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText("Anotado!");
  expect(estado.posts[0]).toMatchObject({
    descricao: "Salário",
    tipo: "receita",
    valor: 3200,
    id_conta: "1",
    id_categoria: "11",
    id_fonte_renda: "20",
  });

  const linhaSalario = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Salário" });
  await expect(linhaSalario).toBeVisible();
  await expect(linhaSalario).toContainText("+ R$ 3.200,00");
  await expect(linhaSalario).toContainText("CLT");

  // Editar
  await linhaSalario.getByRole("button", { name: "Editar" }).click();
  await expect(modal).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Editar movimentação");
  await expect(page.locator("#descricao")).toHaveValue("Salário");

  await page.locator("#descricao").fill("Salário revisado");
  await modal.getByRole("button", { name: "Salvar movimentação" }).click();

  await expect(modal).toBeHidden();
  expect(estado.puts).toHaveLength(1);
  expect(estado.puts[0].corpo.descricao).toBe("Salário revisado");

  const linhaRevisada = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Salário revisado" });
  await expect(linhaRevisada).toBeVisible();
  await expect(
    page
      .locator("#tabelaMovimentacoes tr")
      .filter({ hasText: /^Salário$/ }),
  ).toHaveCount(0);

  // Cancelar com confirmação acessível (sem window.confirm)
  await linhaRevisada.getByRole("button", { name: "Cancelar" }).click();
  const confirmacao = page.getByRole("dialog", {
    name: "Cancelar esta movimentação?",
  });
  await expect(confirmacao).toBeVisible();
  await confirmacao
    .getByRole("button", { name: "Sim, cancelar" })
    .click();

  await expect(confirmacao).toHaveCount(0);
  expect(estado.cancelamentos).toEqual([2]);
  await expect(page.locator("#statusPagina")).toContainText(
    "Movimentação cancelada",
  );

  const linhaCancelada = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Salário revisado" });
  await expect(linhaCancelada).toContainText("Cancelado");
  await expect(
    linhaCancelada.getByRole("button", { name: "Editar" }),
  ).toHaveCount(0);
  await expect(
    linhaCancelada.getByRole("button", { name: "Cancelar" }),
  ).toHaveCount(0);

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});
