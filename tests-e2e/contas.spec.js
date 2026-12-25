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

function contaInicial(extra = {}) {
  return {
    id_conta: 1,
    nome: "Conta principal",
    tipo: "corrente",
    instituicao: "Banco Exemplo",
    saldo_inicial: "1000.00",
    saldo_atual: "1500.00",
    data_criacao: "2026-12-01T10:00:00.000Z",
    status: "ativa",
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

async function montarApi(page, { contas = [], falhasPost = 0 } = {}) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    contas: contas.map((conta) => ({ ...conta })),
    proximoId:
      contas.reduce(
        (maior, conta) => Math.max(maior, Number(conta.id_conta) || 0),
        0,
      ) + 1,
    falhasPostRestantes: falhasPost,
    posts: [],
    puts: [],
    desativacoes: [],
  };

  await page.route(/\/api\/contas$/, async (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      await rota.fulfill({ json: estado.contas });
      return;
    }

    if (metodo !== "POST") {
      await rota.fallback();
      return;
    }

    const corpo = rota.request().postDataJSON();
    estado.posts.push(corpo);

    if (estado.falhasPostRestantes > 0) {
      estado.falhasPostRestantes -= 1;
      await rota.fulfill({
        status: 500,
        json: { erro: "Erro ao cadastrar conta." },
      });
      return;
    }

    const id = estado.proximoId;
    estado.proximoId += 1;
    estado.contas.unshift({
      id_conta: id,
      nome: corpo.nome,
      tipo: corpo.tipo,
      instituicao: corpo.instituicao || "",
      saldo_inicial: Number(corpo.saldo_inicial).toFixed(2),
      saldo_atual: Number(corpo.saldo_inicial).toFixed(2),
      data_criacao: "2026-12-25T10:00:00.000Z",
      status: "ativa",
    });

    await rota.fulfill({
      status: 201,
      json: { mensagem: "Conta cadastrada com sucesso!", id_conta: id },
    });
  });

  await page.route(/\/api\/contas\/\d+$/, async (rota) => {
    if (rota.request().method() !== "PUT") {
      await rota.fallback();
      return;
    }

    const id = Number(new URL(rota.request().url()).pathname.split("/").pop());
    const corpo = rota.request().postDataJSON();
    estado.puts.push({ id, corpo });

    const conta = estado.contas.find((item) => Number(item.id_conta) === id);
    if (conta) {
      conta.nome = corpo.nome;
      conta.tipo = corpo.tipo;
      conta.instituicao = corpo.instituicao || "";
    }

    await rota.fulfill({
      json: { mensagem: "Conta atualizada com sucesso!" },
    });
  });

  await page.route(/\/api\/contas\/\d+\/desativar$/, async (rota) => {
    const id = Number(
      new URL(rota.request().url()).pathname.split("/").slice(-2)[0],
    );
    estado.desativacoes.push(id);

    const conta = estado.contas.find((item) => Number(item.id_conta) === id);
    if (conta) {
      conta.status = "inativa";
    }

    await rota.fulfill({
      json: { mensagem: "Conta desativada com sucesso!" },
    });
  });

  return estado;
}

test("cadastro de conta valida inline, preserva o formulário em erro 500 e atualiza a lista", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const estado = await montarApi(page, { contas: [], falhasPost: 1 });

  await page.goto(`${servidor.url}/contas.html`);

  await expect(page.locator("#estadoContas")).toContainText(
    "Nenhuma conta por aqui ainda.",
  );
  await expect(page.locator("#saldoGeral")).toContainText("R$ 0,00");
  await expect(page.locator("#quantidadeContas")).toContainText("0");

  await page
    .locator("#estadoContas")
    .getByRole("button", { name: "Cadastrar conta" })
    .click();

  const modal = page.locator("#modalConta");
  await expect(modal).toBeVisible();

  await modal.getByRole("button", { name: "Salvar conta" }).click();

  await expect(page.locator("#erroNomeConta")).toBeVisible();
  await expect(page.locator("#erroTipoConta")).toBeVisible();
  await expect(page.locator("#erroSaldoInicial")).toBeVisible();
  await expect(page.locator("#nomeConta")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(
    await page.locator("#nomeConta").getAttribute("aria-describedby"),
  ).toContain("erroNomeConta");
  expect(
    await page.locator("#tipoConta").getAttribute("aria-describedby"),
  ).toContain("erroTipoConta");
  expect(
    await page.locator("#saldoInicial").getAttribute("aria-describedby"),
  ).toContain("erroSaldoInicial");
  expect(estado.posts).toHaveLength(0);

  await page.locator("#nomeConta").fill("Carteira");
  await page.locator("#tipoConta").selectOption("dinheiro");
  await page.locator("#instituicao").fill("Dinheiro vivo");
  await page.locator("#saldoInicial").fill("15000");
  await expect(page.locator("#saldoInicial")).toHaveValue("R$ 150,00");

  await modal.getByRole("button", { name: "Salvar conta" }).click();

  const erroFormulario = page.locator("#erroFormConta");
  await expect(erroFormulario).toBeVisible();
  await expect(erroFormulario).toContainText(
    "Não consegui salvar sua conta agora.",
  );
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeConta")).toHaveValue("Carteira");
  await expect(page.locator("#instituicao")).toHaveValue("Dinheiro vivo");
  await expect(page.locator("#saldoInicial")).toHaveValue("R$ 150,00");
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);

  await modal.getByRole("button", { name: "Salvar conta" }).click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Conta cadastrada com sucesso!",
  );
  expect(estado.posts).toHaveLength(2);
  expect(estado.posts[1]).toMatchObject({
    nome: "Carteira",
    tipo: "dinheiro",
    instituicao: "Dinheiro vivo",
    saldo_inicial: 150,
  });

  const cartao = page.locator("#listaContas .conta-card").filter({
    hasText: "Carteira",
  });
  await expect(cartao).toBeVisible();
  await expect(cartao).toContainText("R$ 150,00");
  await expect(cartao).toContainText("Dinheiro em espécie");
  await expect(page.locator("#saldoGeral")).toContainText("R$ 150,00");
  await expect(page.locator("#quantidadeContas")).toContainText("1");

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("editar conta e desativar com confirmação acessível sem alert ou confirm nativos", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  const estado = await montarApi(page, {
    contas: [contaInicial()],
  });

  await page.goto(`${servidor.url}/contas.html`);

  const cartao = page.locator("#listaContas .conta-card").filter({
    hasText: "Conta principal",
  });
  await expect(cartao).toBeVisible();
  await expect(cartao).toContainText("R$ 1.500,00");
  await expect(page.locator("#saldoGeral")).toContainText("R$ 1.500,00");
  await expect(page.locator("#quantidadeContas")).toContainText("1");

  // O botão do cabeçalho também abre o diálogo de cadastro
  await page.locator("#btnNovaConta").click();
  const modalCadastro = page.locator("#modalConta");
  await expect(modalCadastro).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Cadastrar conta");
  await page.locator("#btnCancelarConta").click();
  await expect(modalCadastro).toBeHidden();

  // Editar
  await cartao.getByRole("button", { name: "Editar" }).click();
  const modal = page.locator("#modalConta");
  await expect(modal).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Editar conta");
  await expect(page.locator("#nomeConta")).toHaveValue("Conta principal");
  await expect(page.locator("#saldoInicial")).toBeDisabled();
  await expect(page.locator("#saldoInicial")).toHaveValue("R$ 1.000,00");

  await page.locator("#nomeConta").fill("Conta do dia a dia");
  await page.locator("#instituicao").fill("Banco Novo");
  await modal.getByRole("button", { name: "Salvar conta" }).click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Conta atualizada com sucesso!",
  );
  expect(estado.puts).toHaveLength(1);
  expect(estado.puts[0].corpo).toMatchObject({
    nome: "Conta do dia a dia",
    tipo: "corrente",
    instituicao: "Banco Novo",
  });

  const cartaoAtualizado = page
    .locator("#listaContas .conta-card")
    .filter({ hasText: "Conta do dia a dia" });
  await expect(cartaoAtualizado).toBeVisible();
  await expect(cartaoAtualizado).toContainText("Banco Novo");

  // Desativar
  await cartaoAtualizado.getByRole("button", { name: "Desativar" }).click();
  const confirmacao = page.getByRole("dialog", {
    name: "Desativar esta conta?",
  });
  await expect(confirmacao).toBeVisible();
  await confirmacao
    .getByRole("button", { name: "Sim, desativar" })
    .click();

  await expect(confirmacao).toHaveCount(0);
  expect(estado.desativacoes).toEqual([1]);
  await expect(page.locator("#statusPagina")).toContainText(
    "Conta desativada com sucesso!",
  );

  const cartaoInativo = page
    .locator("#listaContas .conta-card")
    .filter({ hasText: "Conta do dia a dia" });
  await expect(cartaoInativo).toContainText("Inativa");
  await expect(
    cartaoInativo.getByRole("button", { name: "Editar" }),
  ).toHaveCount(0);
  await expect(
    cartaoInativo.getByRole("button", { name: "Desativar" }),
  ).toHaveCount(0);
  await expect(page.locator("#saldoGeral")).toContainText("R$ 0,00");
  await expect(page.locator("#quantidadeContas")).toContainText("0");

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});
