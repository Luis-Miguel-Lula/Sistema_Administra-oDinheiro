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

const CATEGORIAS = [
  { id_categoria: 10, nome: "Alimentação", tipo: "despesa" },
  { id_categoria: 11, nome: "Salário", tipo: "receita" },
];

function cartaoInicial(extra = {}) {
  return {
    id_cartao: 1,
    nome: "Cartão principal",
    banco_emissor: "Nubank",
    bandeira: "Mastercard",
    ultimos_quatro_digitos: "1234",
    limite: 5000,
    limite_utilizado: 300,
    limite_disponivel: 4700,
    dia_fechamento: 10,
    dia_vencimento: 17,
    status: "ativo",
    ...extra,
  };
}

function faturaInicial(extra = {}) {
  return {
    id_fatura: 1,
    id_cartao: 1,
    mes_referencia: "2026-12-01",
    data_fechamento: "2026-12-10",
    data_vencimento: "2026-12-17",
    status: "aberta",
    nome_cartao: "Cartão principal",
    valor_total: 300,
    valor_pago: 0,
    valor_pendente: 300,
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

async function montarApi(
  page,
  {
    cartoes = [],
    compras = [],
    faturas = [],
    contas = [],
    falhasPostCartao = 0,
  } = {},
) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    cartoes: cartoes.map((cartao) => ({ ...cartao })),
    compras: compras.map((compra) => ({ ...compra })),
    faturas: faturas.map((fatura) => ({ ...fatura })),
    contas: contas.map((conta) => ({ ...conta })),
    proximoCartaoId:
      cartoes.reduce(
        (maior, cartao) => Math.max(maior, Number(cartao.id_cartao) || 0),
        0,
      ) + 1,
    proximaCompraId:
      compras.reduce(
        (maior, compra) => Math.max(maior, Number(compra.id_compra) || 0),
        0,
      ) + 1,
    falhasPostCartaoRestantes: falhasPostCartao,
    postsCartao: [],
    putsCartao: [],
    desativacoesCartao: [],
    postsCompra: [],
    pagamentos: [],
  };

  await page.route(/\/api\/contas$/, (rota) =>
    rota.fulfill({ json: estado.contas }),
  );

  await page.route(/\/api\/lancamentos\/categorias$/, (rota) =>
    rota.fulfill({ json: CATEGORIAS }),
  );

  await page.route(/\/api\/cartoes$/, async (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      await rota.fulfill({ json: estado.cartoes });
      return;
    }

    if (metodo !== "POST") {
      await rota.fallback();
      return;
    }

    const corpo = rota.request().postDataJSON();
    estado.postsCartao.push(corpo);

    if (estado.falhasPostCartaoRestantes > 0) {
      estado.falhasPostCartaoRestantes -= 1;
      await rota.fulfill({
        status: 500,
        json: { mensagem: "Erro ao cadastrar o cartão." },
      });
      return;
    }

    const id = estado.proximoCartaoId;
    estado.proximoCartaoId += 1;
    const limite = Number(corpo.limite);

    estado.cartoes.unshift({
      id_cartao: id,
      nome: corpo.nome,
      banco_emissor: corpo.banco_emissor || null,
      bandeira: corpo.bandeira || null,
      ultimos_quatro_digitos: corpo.ultimos_quatro_digitos || null,
      limite,
      limite_utilizado: 0,
      limite_disponivel: limite,
      dia_fechamento: Number(corpo.dia_fechamento),
      dia_vencimento: Number(corpo.dia_vencimento),
      status: "ativo",
    });

    await rota.fulfill({
      status: 201,
      json: { mensagem: "Cartão cadastrado com sucesso!", id_cartao: id },
    });
  });

  await page.route(/\/api\/cartoes\/\d+$/, async (rota) => {
    if (rota.request().method() !== "PUT") {
      await rota.fallback();
      return;
    }

    const id = Number(new URL(rota.request().url()).pathname.split("/").pop());
    const corpo = rota.request().postDataJSON();
    estado.putsCartao.push({ id, corpo });

    const cartao = estado.cartoes.find(
      (item) => Number(item.id_cartao) === id,
    );

    if (!cartao) {
      await rota.fulfill({
        status: 404,
        json: { mensagem: "Cartão não encontrado." },
      });
      return;
    }

    Object.assign(cartao, {
      nome: corpo.nome,
      banco_emissor: corpo.banco_emissor || null,
      bandeira: corpo.bandeira || null,
      ultimos_quatro_digitos: corpo.ultimos_quatro_digitos || null,
      limite: Number(corpo.limite),
      limite_disponivel: Math.max(
        Number(corpo.limite) - Number(cartao.limite_utilizado || 0),
        0,
      ),
      dia_fechamento: Number(corpo.dia_fechamento),
      dia_vencimento: Number(corpo.dia_vencimento),
    });

    await rota.fulfill({
      json: { mensagem: "Cartão atualizado com sucesso!" },
    });
  });

  await page.route(/\/api\/cartoes\/\d+\/desativar$/, async (rota) => {
    const id = Number(
      new URL(rota.request().url()).pathname.split("/").slice(-2)[0],
    );
    estado.desativacoesCartao.push(id);

    const cartao = estado.cartoes.find(
      (item) => Number(item.id_cartao) === id,
    );
    if (cartao) {
      cartao.status = "inativo";
    }

    await rota.fulfill({
      json: { mensagem: "Cartão desativado com sucesso!" },
    });
  });

  await page.route(/\/api\/compras-cartao\/compras$/, async (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      await rota.fulfill({ json: estado.compras });
      return;
    }

    if (metodo !== "POST") {
      await rota.fallback();
      return;
    }

    const corpo = rota.request().postDataJSON();
    estado.postsCompra.push(corpo);

    const id = estado.proximaCompraId;
    estado.proximaCompraId += 1;
    const cartao = estado.cartoes.find(
      (item) => Number(item.id_cartao) === Number(corpo.id_cartao),
    );
    const categoria = CATEGORIAS.find(
      (item) => Number(item.id_categoria) === Number(corpo.id_categoria),
    );

    estado.compras.unshift({
      id_compra: id,
      id_cartao: Number(corpo.id_cartao),
      id_categoria: corpo.id_categoria,
      descricao: corpo.descricao,
      valor_total: Number(corpo.valor_total).toFixed(2),
      quantidade_parcelas: Number(corpo.quantidade_parcelas),
      data_compra: corpo.data_compra,
      nome_cartao: cartao ? cartao.nome : "Cartão",
      bandeira: cartao ? cartao.bandeira : null,
      nome_categoria: categoria ? categoria.nome : null,
    });

    if (cartao) {
      cartao.limite_utilizado =
        Number(cartao.limite_utilizado || 0) + Number(corpo.valor_total);
      cartao.limite_disponivel = Math.max(
        Number(cartao.limite) - cartao.limite_utilizado,
        0,
      );
    }

    await rota.fulfill({
      status: 201,
      json: {
        mensagem: "Compra cadastrada e parcelas distribuídas nas faturas!",
        id_compra: id,
        quantidade_parcelas: Number(corpo.quantidade_parcelas),
      },
    });
  });

  await page.route(/\/api\/compras-cartao\/faturas$/, (rota) =>
    rota.fulfill({ json: estado.faturas }),
  );

  await page.route(
    /\/api\/compras-cartao\/faturas\/\d+\/pagamentos$/,
    async (rota) => {
      const id = Number(
        new URL(rota.request().url()).pathname.split("/").slice(-2)[0],
      );
      const corpo = rota.request().postDataJSON();
      estado.pagamentos.push({ id, corpo });

      const fatura = estado.faturas.find(
        (item) => Number(item.id_fatura) === id,
      );

      if (!fatura) {
        await rota.fulfill({
          status: 404,
          json: { erro: "Fatura não encontrada." },
        });
        return;
      }

      const valor = Number(corpo.valor_pago);
      const conta = estado.contas.find(
        (item) => Number(item.id_conta) === Number(corpo.id_conta),
      );
      const pendente = Number(fatura.valor_pendente);

      if (conta && valor > Number(conta.saldo_atual)) {
        await rota.fulfill({
          status: 400,
          json: { erro: "Saldo insuficiente na conta selecionada." },
        });
        return;
      }

      if (valor > pendente) {
        await rota.fulfill({
          status: 400,
          json: {
            erro: "O pagamento não pode ser maior que o valor pendente da fatura.",
          },
        });
        return;
      }

      fatura.valor_pago = Number(fatura.valor_pago || 0) + valor;
      fatura.valor_pendente = Math.max(pendente - valor, 0);
      const paga = fatura.valor_pendente <= 0;

      if (paga) {
        fatura.status = "paga";
      }

      if (conta) {
        conta.saldo_atual = Number(conta.saldo_atual) - valor;
      }

      const cartao = estado.cartoes.find(
        (item) => Number(item.id_cartao) === Number(fatura.id_cartao),
      );

      if (cartao) {
        cartao.limite_utilizado = Math.max(
          0,
          Number(cartao.limite_utilizado || 0) - valor,
        );
        cartao.limite_disponivel = Math.max(
          Number(cartao.limite) - cartao.limite_utilizado,
          0,
        );
      }

      await rota.fulfill({
        json: {
          mensagem: "Pagamento registrado com sucesso!",
          valor_pago: valor,
          valor_pendente: fatura.valor_pendente,
          fatura_paga: paga,
        },
      });
    },
  );

  return estado;
}

test("sem cartão ativo, Nova compra orienta com estado inline e link para cadastro; faturas vazias mostram estado vazio", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  await montarApi(page, { cartoes: [], compras: [], faturas: [], contas: [] });

  await page.goto(`${servidor.url}/cartoes.html`);

  const estadoCartoes = page.locator("#estadoCartoes");
  await expect(estadoCartoes).toContainText(
    "Nenhum cartão ativo por aqui ainda.",
  );
  await expect(
    estadoCartoes.getByRole("button", { name: "Cadastrar cartão" }),
  ).toBeVisible();

  const estadoCompras = page.locator("#estadoCompras");
  await expect(estadoCompras).toContainText(
    "Nenhuma compra por aqui ainda.",
  );
  await expect(
    estadoCompras.getByRole("button", { name: "Registrar compra" }),
  ).toBeVisible();

  const estadoFaturas = page.locator("#estadoFaturas");
  await expect(estadoFaturas).toContainText(
    "Nenhuma fatura por aqui ainda.",
  );
  await expect(estadoFaturas.locator(".estado-vazio")).toBeVisible();
  await expect(page.locator("#limiteTotal")).toContainText("R$ 0,00");

  await page.locator("#btnNovaCompra").click();

  await expect(page.locator("#modalCompra")).toBeHidden();

  const alerta = page.locator("#alertaPagina");
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText(
    "Cadastre um cartão ativo antes de registrar uma compra.",
  );

  const linkCadastro = alerta.getByRole("link", { name: "Cadastrar cartão" });
  await expect(linkCadastro).toBeVisible();
  await expect(linkCadastro).toHaveAttribute("href", "#btnNovoCartao");

  await linkCadastro.click();

  const modalCartao = page.locator("#modalCartao");
  await expect(modalCartao).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Novo cartão");

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("cartões usam cor do banco emissor e símbolo da bandeira", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  await montarApi(page, {
    cartoes: [
      cartaoInicial({ id_cartao: 1, nome: "Cartão roxo" }),
      cartaoInicial({
        id_cartao: 2,
        nome: "Cartão azul",
        banco_emissor: "Itaú",
        bandeira: "Visa",
      }),
      cartaoInicial({
        id_cartao: 3,
        nome: "Cartão laranja",
        banco_emissor: "Inter",
        bandeira: "Elo",
      }),
      cartaoInicial({
        id_cartao: 4,
        nome: "Cartão ciano",
        banco_emissor: "Mercado Pago",
        bandeira: "American Express",
      }),
      cartaoInicial({
        id_cartao: 5,
        nome: "Cartão reserva",
        banco_emissor: "Banco Inventado",
        bandeira: "Outra",
      }),
    ],
  });

  await page.goto(`${servidor.url}/cartoes.html`);

  const cenarios = [
    { nome: "Cartão roxo", tema: "nubank", bandeira: "Bandeira Mastercard", arquivo: "mastercard.svg" },
    { nome: "Cartão azul", tema: "itau", bandeira: "Bandeira Visa", arquivo: "visa.svg" },
    { nome: "Cartão laranja", tema: "inter", bandeira: "Bandeira Elo", arquivo: "elo.svg" },
    { nome: "Cartão ciano", tema: "mercado-pago", bandeira: "Bandeira American Express", arquivo: "american-express.svg" },
    { nome: "Cartão reserva", tema: "outro", bandeira: "Outra bandeira", arquivo: "outra.svg" },
  ];

  const fundos = new Set();

  for (const cenario of cenarios) {
    const item = page
      .locator("#listaCartoes .cartao-item")
      .filter({ hasText: cenario.nome });
    await expect(item).toBeVisible();

    const visual = item.locator(".cartao-visual");
    await expect(visual).toHaveAttribute("data-tema", cenario.tema);

    const fundo = await visual.evaluate(
      (elemento) => getComputedStyle(elemento).backgroundImage,
    );
    expect(fundo).toContain("gradient");
    fundos.add(fundo);

    const símbolo = item.getByRole("img", { name: cenario.bandeira });
    await expect(símbolo).toHaveAttribute(
      "src",
      new RegExp(`assets/bandeiras/${cenario.arquivo}$`),
    );
    await expect
      .poll(() =>
        símbolo.evaluate((img) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);
  }

  expect(fundos.size).toBeGreaterThan(1);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("diálogo de compra prende foco e prévia de parcela atualiza sem recarregar; compra é listada", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const cartao = cartaoInicial();
  const estado = await montarApi(page, {
    cartoes: [cartao],
    compras: [],
    faturas: [],
    contas: [],
  });

  await page.goto(`${servidor.url}/cartoes.html`);
  await expect(
    page.locator("#listaCartoes .cartao-item").filter({ hasText: "Cartão principal" }),
  ).toBeVisible();
  await expect(page.locator("#limiteTotal")).toContainText("R$ 5.000,00");

  await page.locator("#btnNovaCompra").click();

  const modal = page.locator("#modalCompra");
  await expect(modal).toBeVisible();
  await expect(page.locator("#compraDescricao")).toBeFocused();

  // O Tab circula apenas dentro do diálogo.
  for (let i = 0; i < 16; i += 1) {
    await page.keyboard.press("Tab");
    const dentro = await page.evaluate(() =>
      document.getElementById("modalCompra").contains(document.activeElement),
    );
    expect(dentro).toBe(true);
  }

  await page.locator("#btnSalvarCompra").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#btnFecharCompra")).toBeFocused();

  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#btnSalvarCompra")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(page.locator("#btnNovaCompra")).toBeFocused();

  await page.locator("#btnNovaCompra").click();
  await expect(modal).toBeVisible();

  await page.evaluate(() => {
    window.__semRecarregar = true;
  });

  const previa = page.locator("#previaParcela");
  await expect(previa).toHaveAttribute("aria-live", "polite");

  await page.locator("#compraValor").fill("30000");
  await expect(page.locator("#compraValor")).toHaveValue("R$ 300,00");
  await page.locator("#compraParcelas").selectOption("3");
  await expect(previa).toContainText("3x de aproximadamente R$ 100,00");

  await page.locator("#compraValor").fill("20000");
  await expect(page.locator("#compraValor")).toHaveValue("R$ 200,00");
  await expect(previa).toContainText("3x de aproximadamente R$ 66,67");

  expect(await page.evaluate(() => window.__semRecarregar)).toBe(true);
  await expect(modal).toBeVisible();

  await page.locator("#compraDescricao").fill("Mercado do bairro");
  await page.locator("#compraCartao").selectOption("1");
  await page.locator("#compraCategoria").selectOption("10");
  await page.locator("#compraValor").fill("30000");
  await page.locator("#compraParcelas").selectOption("3");
  await expect(page.locator("#compraData")).not.toHaveValue("");

  await page.locator("#btnSalvarCompra").click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Compra cadastrada e parcelas distribuídas nas faturas!",
  );
  expect(estado.postsCompra).toHaveLength(1);
  expect(estado.postsCompra[0]).toMatchObject({
    descricao: "Mercado do bairro",
    id_cartao: 1,
    id_categoria: "10",
    valor_total: 300,
    quantidade_parcelas: 3,
  });
  expect(estado.postsCompra[0].data_compra).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  const linha = page
    .locator("#listaCompras tr")
    .filter({ hasText: "Mercado do bairro" });
  await expect(linha).toBeVisible();
  await expect(linha).toContainText("Cartão principal");
  await expect(linha).toContainText("Alimentação");
  await expect(linha).toContainText("3x");
  await expect(linha).toContainText("R$ 300,00");

  await expect(page.locator("#limiteUtilizado")).toContainText("R$ 600,00");
  await expect(page.locator("#limiteDisponivel")).toContainText("R$ 4.400,00");

  const menorLargura = page.viewportSize().width <= 600;
  if (menorLargura) {
    await expect(page.locator("#tabelaComprasWrap thead")).toBeHidden();
    await expect(linha.locator(".celula-rotulo").first()).toBeVisible();
  } else {
    await expect(page.locator("#tabelaComprasWrap thead")).toBeVisible();
  }

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("cadastro, edição e desativação de cartão com validação inline e confirmação acessível", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const estado = await montarApi(page, {
    cartoes: [cartaoInicial()],
    contas: [],
    falhasPostCartao: 1,
  });

  await page.goto(`${servidor.url}/cartoes.html`);

  const cartaoPrincipal = page
    .locator("#listaCartoes .cartao-item")
    .filter({ hasText: "Cartão principal" });
  await expect(cartaoPrincipal).toBeVisible();
  await expect(cartaoPrincipal).toContainText("•••• 1234");
  await expect(cartaoPrincipal).toContainText("Ativo");
  await expect(page.locator("#quantidadeCartoes")).toContainText(
    "1 cartão ativo",
  );
  await expect(page.locator("#limiteTotal")).toContainText("R$ 5.000,00");
  await expect(page.locator("#limiteUtilizado")).toContainText("R$ 300,00");
  await expect(page.locator("#limiteDisponivel")).toContainText("R$ 4.700,00");

  // Validação inline no cadastro
  await page.locator("#btnNovoCartao").click();
  const modal = page.locator("#modalCartao");
  await expect(modal).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Novo cartão");

  await page.locator("#btnSalvar").click();

  for (const [campo, erro] of [
    ["#nome", "#erroNomeCartao"],
    ["#limite", "#erroLimite"],
    ["#diaFechamento", "#erroDiaFechamento"],
    ["#diaVencimento", "#erroDiaVencimento"],
  ]) {
    await expect(page.locator(erro)).toBeVisible();
    await expect(page.locator(campo)).toHaveAttribute("aria-invalid", "true");
    expect(await page.locator(campo).getAttribute("aria-describedby")).toContain(
      erro.slice(1),
    );
  }
  await expect(page.locator("#erroDiaFechamento")).toHaveText(
    "Informe a data de fechamento.",
  );
  await expect(page.locator("#erroDiaVencimento")).toHaveText(
    "Informe a data de vencimento.",
  );
  await expect(page.locator("#diaFechamento")).toHaveAttribute("type", "date");
  await expect(page.locator("#diaVencimento")).toHaveAttribute("type", "date");
  await expect(page.locator("#dicaDiaFechamento")).toBeVisible();
  await expect(page.locator("#dicaDiaFechamento")).toContainText(
    "É o dia em que a fatura fecha",
  );
  await expect(page.locator("#dicaDiaVencimento")).toBeVisible();
  await expect(page.locator("#dicaDiaVencimento")).toContainText(
    "É o dia em que você paga a fatura",
  );
  await expect(page.locator("#diaFechamento")).toHaveAttribute(
    "aria-describedby",
    /dicaDiaFechamento/,
  );
  await expect(page.locator("#diaVencimento")).toHaveAttribute(
    "aria-describedby",
    /dicaDiaVencimento/,
  );
  expect(estado.postsCartao).toHaveLength(0);

  await page.locator("#nome").fill("Cartão viagem");
  await page.locator("#bancoEmissor").selectOption("Itaú");
  await page.locator("#bandeira").selectOption("Visa");
  await page.locator("#ultimosDigitos").fill("0042");
  await page.locator("#limite").fill("250000");
  await expect(page.locator("#limite")).toHaveValue("R$ 2.500,00");
  await page.locator("#diaFechamento").fill("2027-01-05");
  await page.locator("#diaVencimento").fill("2027-01-12");

  // Erro 500 preserva o formulário e é recuperável
  await page.locator("#btnSalvar").click();
  const erroFormulario = page.locator("#mensagemFormulario");
  await expect(erroFormulario).toBeVisible();
  await expect(erroFormulario).toContainText(
    "Não consegui salvar seu cartão agora.",
  );
  await expect(modal).toBeVisible();
  await expect(page.locator("#nome")).toHaveValue("Cartão viagem");
  await expect(page.locator("#limite")).toHaveValue("R$ 2.500,00");
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);

  await page.locator("#btnSalvar").click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Cartão cadastrado com sucesso!",
  );
  expect(estado.postsCartao).toHaveLength(2);
  expect(estado.postsCartao[1]).toMatchObject({
    nome: "Cartão viagem",
    banco_emissor: "Itaú",
    bandeira: "Visa",
    ultimos_quatro_digitos: "0042",
    limite: 2500,
    dia_fechamento: 5,
    dia_vencimento: 12,
  });

  const cartaoViagem = page
    .locator("#listaCartoes .cartao-item")
    .filter({ hasText: "Cartão viagem" });
  await expect(cartaoViagem).toBeVisible();
  await expect(cartaoViagem).toContainText("R$ 2.500,00");
  await expect(page.locator("#quantidadeCartoes")).toContainText(
    "2 cartões ativos",
  );
  await expect(page.locator("#limiteTotal")).toContainText("R$ 7.500,00");

  // Edição
  await cartaoPrincipal.getByRole("button", { name: "Editar" }).click();
  await expect(modal).toBeVisible();
  await expect(page.locator("#tituloModal")).toHaveText("Editar cartão");
  await expect(page.locator("#nome")).toHaveValue("Cartão principal");
  await expect(page.locator("#limite")).toHaveValue("R$ 5.000,00");
  await expect(page.locator("#diaFechamento")).toHaveValue(/^\d{4}-\d{2}-10$/);
  await expect(page.locator("#diaVencimento")).toHaveValue(/^\d{4}-\d{2}-17$/);

  await page.locator("#nome").fill("Cartão do dia a dia");
  await page.locator("#btnSalvar").click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Cartão atualizado com sucesso!",
  );
  expect(estado.putsCartao).toHaveLength(1);
  expect(estado.putsCartao[0].corpo).toMatchObject({
    nome: "Cartão do dia a dia",
    banco_emissor: "Nubank",
    bandeira: "Mastercard",
    ultimos_quatro_digitos: "1234",
    limite: 5000,
    dia_fechamento: 10,
    dia_vencimento: 17,
  });

  const cartaoAtualizado = page
    .locator("#listaCartoes .cartao-item")
    .filter({ hasText: "Cartão do dia a dia" });
  await expect(cartaoAtualizado).toBeVisible();

  // Desativação com confirmação acessível, sem confirm() nativo
  await cartaoAtualizado.getByRole("button", { name: "Desativar" }).click();
  const confirmacao = page.getByRole("dialog", {
    name: "Desativar este cartão?",
  });
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao).toContainText("Cartão do dia a dia");
  await confirmacao
    .getByRole("button", { name: "Sim, desativar" })
    .click();

  await expect(confirmacao).toHaveCount(0);
  expect(estado.desativacoesCartao).toEqual([1]);
  await expect(page.locator("#statusPagina")).toContainText(
    "Cartão desativado com sucesso!",
  );

  const cartaoInativo = page
    .locator("#listaCartoes .cartao-item")
    .filter({ hasText: "Cartão do dia a dia" });
  await expect(cartaoInativo).toContainText("Inativo");
  await expect(
    cartaoInativo.getByRole("button", { name: "Editar" }),
  ).toHaveCount(0);
  await expect(
    cartaoInativo.getByRole("button", { name: "Desativar" }),
  ).toHaveCount(0);
  await expect(page.locator("#quantidadeCartoes")).toContainText(
    "1 cartão ativo",
  );
  await expect(page.locator("#limiteTotal")).toContainText("R$ 2.500,00");

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("pagamento de fatura valida valor inline, reduz o valor em aberto e marca a fatura como paga", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const estado = await montarApi(page, {
    cartoes: [cartaoInicial()],
    faturas: [faturaInicial()],
    contas: [
      {
        id_conta: 1,
        nome: "Conta principal",
        status: "ativa",
        saldo_atual: 2000,
      },
    ],
  });

  await page.goto(`${servidor.url}/cartoes.html`);

  const faturaCard = page
    .locator("#listaFaturas .fatura-card")
    .filter({ hasText: "Cartão principal" });
  await expect(faturaCard).toBeVisible();
  await expect(faturaCard).toContainText("Aberta");
  await expect(faturaCard).toContainText("R$ 300,00");

  const botaoPagar = faturaCard.getByRole("button", { name: "Pagar fatura" });
  await expect(botaoPagar).toBeVisible();
  await botaoPagar.click();

  const modal = page.locator("#modalPagamento");
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeFaturaPagamento")).toHaveValue(
    /Cartão principal/,
  );
  await expect(page.locator("#nomeFaturaPagamento")).toHaveValue(/R\$ 300,00/);
  await expect(page.locator("#contaPagamento")).toContainText(
    "Conta principal — Saldo: R$ 2.000,00",
  );

  // Validação inline: campos vazios
  await page.locator("#btnSalvarPagamento").click();
  await expect(page.locator("#erroContaPagamento")).toBeVisible();
  await expect(page.locator("#erroValorPagamento")).toBeVisible();
  await expect(page.locator("#contaPagamento")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#valorPagamento")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(estado.pagamentos).toHaveLength(0);

  await page.locator("#contaPagamento").selectOption("1");
  await expect(page.locator("#saldoContaPagamento")).toContainText(
    "Saldo disponível: R$ 2.000,00",
  );

  // Valor maior que o saldo da conta
  await page.locator("#valorPagamento").fill("250000");
  await expect(page.locator("#valorPagamento")).toHaveValue("R$ 2.500,00");
  await page.locator("#btnSalvarPagamento").click();
  await expect(page.locator("#erroValorPagamento")).toContainText(
    "maior que o saldo da conta",
  );
  expect(estado.pagamentos).toHaveLength(0);

  // Valor maior que o pendente da fatura
  await page.locator("#valorPagamento").fill("40000");
  await page.locator("#btnSalvarPagamento").click();
  await expect(page.locator("#erroValorPagamento")).toContainText(
    "maior que o valor pendente",
  );
  expect(estado.pagamentos).toHaveLength(0);

  // Pagamento parcial de R$ 100,00
  await page.locator("#valorPagamento").fill("10000");
  await expect(page.locator("#valorPagamento")).toHaveValue("R$ 100,00");
  await page.locator("#btnSalvarPagamento").click();

  await expect(modal).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Pagamento registrado com sucesso!",
  );
  expect(estado.pagamentos).toHaveLength(1);
  expect(estado.pagamentos[0].corpo).toMatchObject({
    id_conta: 1,
    valor_pago: 100,
    descricao: "Pagamento de fatura do cartão",
  });
  expect(estado.pagamentos[0].corpo.data_pagamento).toMatch(
    /^\d{4}-\d{2}-\d{2}$/,
  );

  const faturaParcial = page
    .locator("#listaFaturas .fatura-card")
    .filter({ hasText: "Cartão principal" });
  await expect(faturaParcial).toContainText("Aberta");
  await expect(
    faturaParcial.locator(".fatura-linha").filter({ hasText: "Valor pago" }),
  ).toContainText("R$ 100,00");
  await expect(
    faturaParcial.locator(".fatura-linha").filter({ hasText: "Em aberto" }),
  ).toContainText("R$ 200,00");
  await expect(faturaParcial.getByRole("button", { name: "Pagar fatura" })).toBeVisible();
  await expect(page.locator("#limiteUtilizado")).toContainText("R$ 200,00");
  await expect(page.locator("#limiteDisponivel")).toContainText("R$ 4.800,00");

  // Quita o restante
  await faturaParcial.getByRole("button", { name: "Pagar fatura" }).click();
  await expect(modal).toBeVisible();
  await page.locator("#valorPagamento").fill("20000");
  await page.locator("#btnSalvarPagamento").click();

  await expect(modal).toBeHidden();
  expect(estado.pagamentos).toHaveLength(2);
  expect(estado.pagamentos[1].corpo).toMatchObject({
    id_conta: 1,
    valor_pago: 200,
  });

  const faturaPaga = page
    .locator("#listaFaturas .fatura-card")
    .filter({ hasText: "Cartão principal" });
  await expect(faturaPaga).toContainText("Paga");
  await expect(
    faturaPaga.getByRole("button", { name: "Pagar fatura" }),
  ).toHaveCount(0);
  await expect(page.locator("#limiteUtilizado")).toContainText("R$ 0,00");
  await expect(page.locator("#limiteDisponivel")).toContainText("R$ 5.000,00");

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("pagar fatura sem conta ativa orienta inline com link, sem alert", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  await montarApi(page, {
    cartoes: [cartaoInicial()],
    faturas: [faturaInicial()],
    contas: [],
  });

  await page.goto(`${servidor.url}/cartoes.html`);

  const faturaCard = page
    .locator("#listaFaturas .fatura-card")
    .filter({ hasText: "Cartão principal" });
  await expect(faturaCard).toBeVisible();
  await faturaCard.getByRole("button", { name: "Pagar fatura" }).click();

  await expect(page.locator("#modalPagamento")).toBeHidden();

  const alerta = page.locator("#alertaPagina");
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText(
    "Você precisa ter uma conta bancária ativa para pagar a fatura.",
  );
  await expect(
    alerta.getByRole("link", { name: "Ir para Minhas contas" }),
  ).toHaveAttribute("href", "contas.html");

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});
