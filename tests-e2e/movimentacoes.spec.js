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

function mockarImportacao(page, estado, { falhas = [] } = {}) {
  estado.importacoes = [];
  estado.extratosImportados = new Set();
  estado.falhasImportacao = [...falhas];

  return page.route(/\/api\/importacao\/extrato(\?.*)?$/, async (rota) => {
    const requisicao = rota.request();
    const url = new URL(requisicao.url());
    const corpo = requisicao.postDataBuffer();
    const idConta = url.searchParams.get("id_conta");
    const nomeArquivo = url.searchParams.get("nome_arquivo");

    estado.importacoes.push({
      idConta,
      nomeArquivo,
      tamanho: corpo ? corpo.length : 0,
      conteudo: corpo ? corpo.toString("utf8") : "",
    });

    if (estado.falhasImportacao.length > 0) {
      const falha = estado.falhasImportacao.shift();

      if (falha.status) {
        await rota.fulfill({ status: falha.status, json: falha.corpo });
        return;
      }
    }

    const conteudo = corpo ? corpo.toString("utf8") : "";
    const jaImportado = estado.extratosImportados.has(`${idConta}|${conteudo}`);

    if (jaImportado) {
      await rota.fulfill({
        json: {
          mensagem:
            "Essas movimentações já estavam no seu histórico. Nada novo foi importado.",
          formato: "ofx",
          importados: 0,
          duplicados: 2,
          ignorados: 1,
          total: 3,
        },
      });
      return;
    }

    estado.extratosImportados.add(`${idConta}|${conteudo}`);

    estado.movimentacoes.push(
      {
        id_lancamento: estado.proximoId,
        id_conta: Number(idConta),
        id_categoria: null,
        id_fonte_renda: null,
        tipo: "despesa",
        descricao: "Padaria",
        valor: "120.50",
        data_lancamento: "2026-12-05",
        data_vencimento: null,
        data_pagamento: "2026-12-05",
        status: "pago",
        observacao: "Importado do extrato OFX.",
        conta: CONTA_PRINCIPAL.nome,
        categoria: null,
        fonte_renda: null,
      },
      {
        id_lancamento: estado.proximoId + 1,
        id_conta: Number(idConta),
        id_categoria: null,
        id_fonte_renda: null,
        tipo: "receita",
        descricao: "Salário",
        valor: "2500.00",
        data_lancamento: "2026-12-06",
        data_vencimento: null,
        data_pagamento: "2026-12-06",
        status: "pago",
        observacao: "Importado do extrato OFX.",
        conta: CONTA_PRINCIPAL.nome,
        categoria: null,
        fonte_renda: null,
      },
    );
    estado.proximoId += 2;

    await rota.fulfill({
      json: {
        mensagem: "2 movimentações importadas para a sua conta.",
        formato: "ofx",
        importados: 2,
        duplicados: 0,
        ignorados: 1,
        total: 3,
      },
    });
  });
}

function arquivoExtrato(nome = "extrato.ofx") {
  return {
    name: nome,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      "OFXHEADER:100\n<OFX><STMTTRN><DTPOSTED>20261205</DTPOSTED><TRNAMT>-120.50</TRNAMT><FITID>abc-1</FITID><NAME>Padaria</NAME></STMTTRN></OFX>",
      "utf8",
    ),
  };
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

test("Importar extrato valida inline, importa, reimporta sem duplicar e fecha o diálogo", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const estado = await montarApi(page);
  await mockarImportacao(page, estado);

  await page.goto(`${servidor.url}/movimentacoes.html`);

  const botaoImportar = page.getByRole("button", {
    name: "Importar extrato",
  });
  await botaoImportar.click();

  const modal = page.locator("#modalImportar");
  await expect(modal).toBeVisible();
  await expect(page.locator("#importarConta")).toHaveValue("1");
  await expect(page.locator("#importarArquivo")).toBeFocused();

  await page.locator("#btnImportar").click();

  const erroArquivo = page.locator("#erroImportarArquivo");
  await expect(erroArquivo).toBeVisible();
  await expect(erroArquivo).toContainText(
    "Escolha um arquivo OFX ou CSV do seu banco.",
  );
  await expect(page.locator("#importarArquivo")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(estado.importacoes).toHaveLength(0);

  await page.locator("#importarArquivo").setInputFiles(arquivoExtrato());
  await expect(erroArquivo).toBeHidden();

  await page.locator("#btnImportar").click();

  const resultado = page.locator("#resultadoImportar");
  await expect(resultado).toBeVisible();
  await expect(resultado).toContainText("2 movimentações importadas");
  await expect(resultado).toContainText("1 linha ignorada");
  await expect(page.locator("#camposImportar")).toBeHidden();
  await expect(page.locator("#btnImportar")).toBeHidden();
  await expect(page.locator("#btnCancelarImportar")).toHaveText("Concluir");
  await expect(resultado).toBeFocused();
  await expect(modal).toBeVisible();

  expect(estado.importacoes).toHaveLength(1);
  expect(estado.importacoes[0].idConta).toBe("1");
  expect(estado.importacoes[0].nomeArquivo).toBe("extrato.ofx");
  expect(estado.importacoes[0].tamanho).toBeGreaterThan(20);
  expect(estado.importacoes[0].conteudo).toContain("<STMTTRN>");

  const linhaPadaria = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Padaria" });
  await expect(linhaPadaria).toBeVisible();
  await expect(linhaPadaria).toContainText("- R$ 120,50");

  const linhaSalario = page
    .locator("#tabelaMovimentacoes tr")
    .filter({ hasText: "Salário" });
  await expect(linhaSalario).toBeVisible();
  await expect(linhaSalario).toContainText("+ R$ 2.500,00");

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);

  await page.locator("#btnCancelarImportar").click();
  await expect(modal).toBeHidden();
  await expect(botaoImportar).toBeFocused();

  await botaoImportar.click();
  await expect(modal).toBeVisible();
  await expect(page.locator("#resultadoImportar")).toBeHidden();

  await page.locator("#importarArquivo").setInputFiles(arquivoExtrato());
  await page.locator("#btnImportar").click();

  await expect(resultado).toBeVisible();
  await expect(resultado).toContainText("Nenhuma movimentação nova");
  await expect(resultado).toContainText("2 já estavam no histórico");
  await expect(resultado).toContainText("1 linha ignorada");
  expect(estado.importacoes).toHaveLength(2);
  await expect(
    page.locator("#tabelaMovimentacoes tr").filter({ hasText: "Padaria" }),
  ).toHaveCount(1);

  await page.locator("#btnCancelarImportar").click();
  await expect(modal).toBeHidden();

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("Importar extrato mostra erro 500 amigável, erro da API e mantém o arquivo para tentar de novo", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));

  await prepararSemAlertas(page);
  const estado = await montarApi(page);
  await mockarImportacao(page, estado, {
    falhas: [
      { status: 500, corpo: { erro: "Erro interno do servidor." } },
      {
        status: 400,
        corpo: {
          erro: "Não consegui ler o CSV. Use vírgula, ponto e vírgula ou tabulação para separar as colunas.",
        },
      },
    ],
  });

  await page.goto(`${servidor.url}/movimentacoes.html`);
  await page.getByRole("button", { name: "Importar extrato" }).click();

  const modal = page.locator("#modalImportar");
  await expect(modal).toBeVisible();

  await page
    .locator("#importarArquivo")
    .setInputFiles(arquivoExtrato("extrato.csv"));
  await page.locator("#btnImportar").click();

  const erroImportar = page.locator("#erroImportar");
  await expect(erroImportar).toBeVisible();
  await expect(erroImportar).toContainText(
    "Não consegui importar esse extrato agora. Confira o arquivo e tente novamente.",
  );
  await expect(modal).toBeVisible();
  await expect(page.locator("#btnImportar")).toBeEnabled();
  await expect(page.locator("#btnImportar")).toHaveText(
    "Importar movimentações",
  );
  await expect(page.locator("#importarArquivo")).not.toHaveValue("");
  expect(estado.importacoes).toHaveLength(1);
  expect(estado.movimentacoes).toHaveLength(0);

  await page.locator("#btnImportar").click();

  await expect(erroImportar).toBeVisible();
  await expect(erroImportar).toContainText(
    "Use vírgula, ponto e vírgula ou tabulação",
  );
  await expect(modal).toBeVisible();
  expect(estado.importacoes).toHaveLength(2);
  expect(estado.movimentacoes).toHaveLength(0);

  await page.locator("#btnImportar").click();

  const resultado = page.locator("#resultadoImportar");
  await expect(resultado).toBeVisible();
  await expect(resultado).toContainText("2 movimentações importadas");
  await expect(erroImportar).toBeHidden();
  expect(estado.movimentacoes).toHaveLength(2);

  await page.locator("#btnCancelarImportar").click();
  await expect(modal).toBeHidden();

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});
