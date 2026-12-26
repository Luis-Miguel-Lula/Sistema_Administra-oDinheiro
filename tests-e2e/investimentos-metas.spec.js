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

const CONTAS = [
  { id_conta: 1, nome: "Conta corrente", saldo: 2500 },
  { id_conta: 2, nome: "Poupança", saldo: 8000 },
];

function investimentoInicial(extra = {}) {
  return {
    id_investimento: 1,
    nome: "CDB Banco X",
    tipo: "renda_fixa",
    instituicao: "Banco X",
    ticker: null,
    data_aplicacao: "2026-01-10",
    descricao: "Reserva de emergência",
    status: "ativo",
    modalidade_rendimento: "prefixado",
    taxa_juros: 12,
    periodicidade_taxa: "anual",
    percentual_indice: null,
    taxa_referencia_anual: null,
    data_vencimento: "2028-01-10",
    saldo_investido: 5200,
    total_aportado: 5000,
    total_resgatado: 0,
    total_rendimentos: 200,
    rendimento_estimado_mes: 48.68,
    rendimento_estimado_ano: 600,
    valor_projetado_vencimento: 6250,
    ...extra,
  };
}

function movimentacaoInicial(extra = {}) {
  return {
    id_movimentacao: 1,
    id_investimento: 1,
    tipo: "aporte",
    valor: 5000,
    data_movimentacao: "2026-01-10",
    descricao: "Aporte inicial",
    conta: "Conta corrente",
    nome_investimento: "CDB Banco X",
    ...extra,
  };
}

function metaInicial(extra = {}) {
  const objetivo = extra.valor_objetivo ?? 10000;
  const atual = extra.valor_atual ?? 2500;
  const percentual = Math.min(100, (atual / objetivo) * 100);
  return {
    id_meta: 1,
    nome: "Reserva de emergência",
    descricao: "Seis meses de despesas",
    valor_objetivo: objetivo,
    valor_atual: atual,
    data_inicio: "2026-01-01",
    data_limite: "2027-06-30",
    status: atual >= objetivo ? "concluida" : "em_andamento",
    percentual_concluido: percentual,
    valor_restante: Math.max(0, objetivo - atual),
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
    window.prompt = (mensagem) => {
      window.__alertas.push(String(mensagem));
      return "";
    };
  });
}

async function montarApiInvestimentos(
  page,
  { investimentos = [], movimentacoes = {}, falharListagem = 0 } = {},
) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    investimentos: investimentos.map((item) => ({ ...item })),
    movimentacoes: Object.fromEntries(
      Object.entries(movimentacoes).map(([id, lista]) => [
        id,
        lista.map((mov) => ({ ...mov })),
      ]),
    ),
    proximoId:
      investimentos.reduce(
        (maior, item) => Math.max(maior, Number(item.id_investimento) || 0),
        0,
      ) + 1,
    proximaMovId:
      Object.values(movimentacoes)
        .flat()
        .reduce((maior, mov) => Math.max(maior, Number(mov.id_movimentacao) || 0), 0) + 1,
    falhasListagem: falharListagem,
    posts: [],
    puts: [],
    movimentosPost: [],
    encerramentos: [],
  };

  await page.route(/\/api\/contas$/, (rota) => rota.fulfill({ json: CONTAS }));

  await page.route(/\/api\/investimentos\/\d+\/movimentacoes$/, (rota) => {
    const id = Number(rota.request().url().match(/investimentos\/(\d+)\//)[1]);
    if (rota.request().method() === "GET") {
      return rota.fulfill({ json: estado.movimentacoes[id] || [] });
    }
    if (rota.request().method() === "POST") {
      const corpo = rota.request().postDataJSON();
      estado.movimentosPost.push({ id, ...corpo });
      const nova = {
        id_movimentacao: estado.proximaMovId++,
        id_investimento: id,
        tipo: corpo.tipo,
        valor: corpo.valor,
        data_movimentacao: corpo.data_movimentacao,
        descricao: corpo.descricao || "",
        conta:
          corpo.id_conta === 1
            ? "Conta corrente"
            : corpo.id_conta === 2
              ? "Poupança"
              : null,
        nome_investimento:
          estado.investimentos.find((i) => i.id_investimento === id)?.nome ||
          "Investimento",
      };
      estado.movimentacoes[id] = [nova, ...(estado.movimentacoes[id] || [])];
      return rota.fulfill({ status: 201, json: { mensagem: "Registrada." } });
    }
    return rota.fallback();
  });

  await page.route(/\/api\/investimentos\/\d+\/encerrar$/, (rota) => {
    if (rota.request().method() !== "PATCH") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/investimentos\/(\d+)\//)[1]);
    estado.encerramentos.push(id);
    const alvo = estado.investimentos.find(
      (item) => item.id_investimento === id,
    );
    if (alvo) {
      alvo.status = "encerrado";
    }
    return rota.fulfill({ json: { mensagem: "Encerrado." } });
  });

  await page.route(/\/api\/investimentos\/\d+$/, (rota) => {
    if (rota.request().method() !== "PUT") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/investimentos\/(\d+)$/)[1]);
    const corpo = rota.request().postDataJSON();
    estado.puts.push({ id, ...corpo });
    const alvo = estado.investimentos.find(
      (item) => item.id_investimento === id,
    );
    if (alvo) {
      Object.assign(alvo, corpo);
    }
    return rota.fulfill({ json: { mensagem: "Atualizado." } });
  });

  await page.route(/\/api\/investimentos$/, (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      if (estado.falhasListagem > 0) {
        estado.falhasListagem -= 1;
        return rota.fulfill({ status: 500, json: { erro: "Erro interno." } });
      }
      return rota.fulfill({ json: estado.investimentos });
    }

    if (metodo === "POST") {
      const corpo = rota.request().postDataJSON();
      estado.posts.push(corpo);
      const novo = {
        id_investimento: estado.proximoId++,
        ...corpo,
        status: "ativo",
        saldo_investido: 0,
        total_aportado: 0,
        total_rendimentos: 0,
        rendimento_estimado_mes: 50,
        rendimento_estimado_ano: 600,
        valor_projetado_vencimento: null,
      };
      estado.investimentos.push(novo);
      return rota.fulfill({ status: 201, json: { id_investimento: novo.id_investimento } });
    }

    return rota.fallback();
  });

  return estado;
}

async function montarApiMetas(
  page,
  { metas = [], historicos = {}, falharListagem = 0 } = {},
) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    metas: metas.map((meta) => ({ ...meta })),
    historicos: Object.fromEntries(
      Object.entries(historicos).map(([id, lista]) => [
        id,
        lista.map((item) => ({ ...item })),
      ]),
    ),
    proximoId:
      metas.reduce(
        (maior, meta) => Math.max(maior, Number(meta.id_meta) || 0),
        0,
      ) + 1,
    falhasListagem: falharListagem,
    posts: [],
    puts: [],
    adicoes: [],
    cancelamentos: [],
    exclusoes: [],
  };

  await page.route(/\/api\/metas\/\d+\/historico$/, (rota) => {
    const id = Number(rota.request().url().match(/metas\/(\d+)\//)[1]);
    return rota.fulfill({
      json: {
        meta: estado.metas.find((m) => m.id_meta === id),
        historico: estado.historicos[id] || [],
      },
    });
  });

  await page.route(/\/api\/metas\/\d+\/adicionar$/, (rota) => {
    if (rota.request().method() !== "PATCH") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/metas\/(\d+)\//)[1]);
    const corpo = rota.request().postDataJSON();
    estado.adicoes.push({ id, ...corpo });
    const alvo = estado.metas.find((meta) => meta.id_meta === id);
    if (alvo) {
      alvo.valor_atual = Number(alvo.valor_atual) + Number(corpo.valor);
      alvo.valor_restante = Math.max(0, alvo.valor_objetivo - alvo.valor_atual);
      alvo.percentual_concluido = Math.min(
        100,
        (alvo.valor_atual / alvo.valor_objetivo) * 100,
      );
      if (alvo.valor_atual >= alvo.valor_objetivo) {
        alvo.status = "concluida";
      }
    }
    return rota.fulfill({ json: { mensagem: "Valor adicionado." } });
  });

  await page.route(/\/api\/metas\/\d+\/cancelar$/, (rota) => {
    if (rota.request().method() !== "PATCH") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/metas\/(\d+)\//)[1]);
    estado.cancelamentos.push(id);
    const alvo = estado.metas.find((meta) => meta.id_meta === id);
    if (alvo) {
      alvo.status = "cancelada";
    }
    return rota.fulfill({ json: { mensagem: "Cancelada." } });
  });

  await page.route(/\/api\/metas\/\d+$/, (rota) => {
    const id = Number(rota.request().url().match(/metas\/(\d+)$/)[1]);

    if (rota.request().method() === "PUT") {
      const corpo = rota.request().postDataJSON();
      estado.puts.push({ id, ...corpo });
      const alvo = estado.metas.find((meta) => meta.id_meta === id);
      if (alvo) {
        alvo.nome = corpo.nome;
        alvo.descricao = corpo.descricao;
        alvo.valor_objetivo = corpo.valor_objetivo;
        alvo.data_limite = corpo.data_limite;
        alvo.valor_restante = Math.max(
          0,
          alvo.valor_objetivo - alvo.valor_atual,
        );
        alvo.percentual_concluido = Math.min(
          100,
          (alvo.valor_atual / alvo.valor_objetivo) * 100,
        );
      }
      return rota.fulfill({ json: { mensagem: "Atualizada." } });
    }

    if (rota.request().method() === "DELETE") {
      estado.exclusoes.push(id);
      estado.metas = estado.metas.filter((meta) => meta.id_meta !== id);
      return rota.fulfill({ json: { mensagem: "Excluída." } });
    }

    return rota.fallback();
  });

  await page.route(/\/api\/metas$/, (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      if (estado.falhasListagem > 0) {
        estado.falhasListagem -= 1;
        return rota.fulfill({ status: 500, json: { erro: "Erro interno." } });
      }
      return rota.fulfill({ json: estado.metas });
    }

    if (metodo === "POST") {
      const corpo = rota.request().postDataJSON();
      estado.posts.push(corpo);
      const objetivo = Number(corpo.valor_objetivo);
      const atual = Number(corpo.valor_atual || 0);
      const nova = {
        id_meta: estado.proximoId++,
        nome: corpo.nome,
        descricao: corpo.descricao,
        valor_objetivo: objetivo,
        valor_atual: atual,
        data_inicio: corpo.data_inicio,
        data_limite: corpo.data_limite,
        status: atual >= objetivo ? "concluida" : "em_andamento",
        percentual_concluido: Math.min(100, (atual / objetivo) * 100),
        valor_restante: Math.max(0, objetivo - atual),
      };
      estado.metas.push(nova);
      return rota.fulfill({ status: 201, json: { id_meta: nova.id_meta } });
    }

    return rota.fallback();
  });

  return estado;
}

test("investimentos: valida renda fixa em linha, cadastra, edita e encerra com confirmação acessível", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const estado = await montarApiInvestimentos(page, {
    investimentos: [investimentoInicial()],
  });

  await page.goto(`${servidor.url}/investimentos.html`);

  await expect(page.locator("#listaInvestimentos tr")).toHaveCount(1);
  await expect(page.locator("#patrimonioTotal")).toContainText("R$ 5.200,00");
  await expect(page.locator("#totalAportado")).toContainText("R$ 5.000,00");
  await expect(page.locator("#totalRendimentos")).toContainText("R$ 200,00");
  await expect(page.locator("#quantidadeInvestimentos")).toHaveText("1");
  await expect(page.locator("#listaInvestimentos")).toContainText("CDB Banco X");
  await expect(page.locator("#listaInvestimentos")).toContainText("Banco X");

  await page.locator("#abrirFormulario").click();
  const modal = page.locator("#modalInvestimento");
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeInvestimento")).toBeFocused();

  // Foco preso no diálogo.
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    const dentro = await page.evaluate(() =>
      document.getElementById("modalInvestimento").contains(document.activeElement),
    );
    expect(dentro).toBe(true);
  }

  // Validação de campos básicos.
  await page.locator("#salvarInvestimento").click();
  await expect(page.locator("#erroNomeInvestimento")).toHaveText(
    "Informe o nome do investimento.",
  );
  await expect(page.locator("#erroTipoInvestimento")).toHaveText(
    "Selecione o tipo de investimento.",
  );
  await expect(page.locator("#nomeInvestimento")).toBeFocused();
  await expect(modal).toBeVisible();

  // Valor de taxa acima do permitido mostra erro inline.
  await page.locator("#nomeInvestimento").fill("Tesouro IPCA+ 2035");
  await page.locator("#tipoInvestimento").selectOption("tesouro_direto");
  await expect(page.locator("#secaoRendaFixa")).toBeVisible();
  await page.locator("#modalidadeRendimento").selectOption("ipca_mais");
  await page.locator("#taxaJuros").fill("100001");
  await page.locator("#taxaReferenciaAnual").fill("6");
  await page.locator("#salvarInvestimento").click();
  await expect(page.locator("#erroTaxaJuros")).toHaveText(
    "O valor máximo permitido é 100.000%.",
  );
  await expect(page.locator("#taxaJuros")).toBeFocused();
  expect(estado.posts).toHaveLength(0);

  await page.locator("#taxaJuros").fill("7.25");
  await page.locator("#taxaJuros").dispatchEvent("input");
  await expect(page.locator("#erroTaxaJuros")).toBeHidden();
  await page.locator("#instituicaoInvestimento").fill("Tesouro Nacional");
  await page.locator("#salvarInvestimento").click();

  await expect(modal).toBeHidden();
  const status = page.locator("#statusPagina");
  await expect(status).toHaveAttribute("aria-live", "polite");
  await expect(status).toContainText("Investimento cadastrado com sucesso.");
  await expect(page.locator("#tituloCarteira")).toBeFocused();
  expect(estado.posts).toHaveLength(1);
  expect(estado.posts[0]).toMatchObject({
    nome: "Tesouro IPCA+ 2035",
    tipo: "tesouro_direto",
    modalidade_rendimento: "ipca_mais",
    taxa_juros: 7.25,
    taxa_referencia_anual: 6,
  });

  // Edição.
  const linhaNova = page
    .locator("#listaInvestimentos tr")
    .filter({ hasText: "Tesouro IPCA+ 2035" });
  await expect(linhaNova).toBeVisible();
  await linhaNova.locator('button[data-acao="editar"]').click();
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeInvestimento")).toHaveValue(
    "Tesouro IPCA+ 2035",
  );
  await page.locator("#nomeInvestimento").fill("Tesouro IPCA+ 2040");
  await page.locator("#salvarInvestimento").click();
  await expect(modal).toBeHidden();
  await expect(status).toContainText("Investimento atualizado com sucesso.");
  expect(estado.puts).toHaveLength(1);
  expect(estado.puts[0]).toMatchObject({
    id: 2,
    nome: "Tesouro IPCA+ 2040",
  });

  // Encerrar com confirmação acessível.
  const linhaEditada = page
    .locator("#listaInvestimentos tr")
    .filter({ hasText: "Tesouro IPCA+ 2040" });
  await linhaEditada.locator('button[data-acao="encerrar"]').click();
  const confirmacao = page.locator("dialog.dialogo-confirmacao[open]");
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao).toContainText("Encerrar este investimento?");
  await confirmacao.locator('button[data-acao="confirmar"]').click();
  await expect(confirmacao).toBeHidden();
  await expect(status).toContainText("Investimento encerrado com sucesso.");
  await expect(page.locator("#tituloCarteira")).toBeFocused();
  expect(estado.encerramentos).toEqual([2]);
  await expect(
    linhaEditada.locator(".badge"),
  ).toHaveText("Encerrado");
  await expect(linhaEditada.locator('button[data-acao="encerrar"]')).toHaveCount(0);

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("investimentos: estado vazio, erro recuperável, movimentação e histórico sem quebrar o layout", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  await montarApiInvestimentos(page, { investimentos: [], falharListagem: 1 });

  await page.goto(`${servidor.url}/investimentos.html`);

  const erro = page.locator("#estadoInvestimentos .estado-erro");
  await expect(erro).toBeVisible();
  await expect(erro).toHaveAttribute("role", "alert");
  await expect(page.locator("#patrimonioTotal")).toHaveText("—");
  await expect(page.locator("#wrapInvestimentos")).toBeHidden();

  await erro.locator("button", { hasText: "Tentar novamente" }).click();
  const vazio = page.locator("#estadoInvestimentos .estado-vazio");
  await expect(vazio).toBeVisible();
  await expect(vazio).toContainText("Nenhum investimento por aqui ainda.");
  await expect(vazio.locator("button", { hasText: "Novo investimento" })).toBeVisible();

  // Agora com investimentos e movimentações.
  await page.unroute(/\/api\/investimentos$/);
  const estado = await montarApiInvestimentos(page, {
    investimentos: [
      investimentoInicial(),
      investimentoInicial({
        id_investimento: 2,
        nome: "Ações PETR4",
        tipo: "acao",
        modalidade_rendimento: null,
        taxa_juros: null,
        periodicidade_taxa: null,
        ticker: "PETR4",
        instituicao: "Corretora Y",
        saldo_investido: 800,
        total_aportado: 1000,
        total_rendimentos: -200,
      }),
    ],
    movimentacoes: {
      1: [movimentacaoInicial()],
      2: [],
    },
  });

  await page.goto(`${servidor.url}/investimentos.html`);
  await expect(page.locator("#listaInvestimentos tr")).toHaveCount(2);
  await expect(page.locator("#listaInvestimentos")).toContainText("PETR4");
  await expect(page.locator("#listaInvestimentos")).toContainText("Ações");
  await expect(page.locator("#listaInvestimentos")).toContainText("Estimativa mensal");

  const linhaCdb = page
    .locator("#listaInvestimentos tr")
    .filter({ hasText: "CDB Banco X" });
  await linhaCdb.locator('button[data-acao="detalhes"]').click();
  await expect(page.locator("#listaMovimentacoes tr")).toHaveCount(1);
  await expect(page.locator("#listaMovimentacoes")).toContainText("Aporte");
  await expect(page.locator("#listaMovimentacoes")).toContainText("R$ 5.000,00");
  await expect(page.locator("#listaMovimentacoes")).toContainText("Conta corrente");
  await expect(page.locator("#tituloMovimentacoes")).toContainText("CDB Banco X");

  // Investimento sem movimentações mostra estado vazio.
  const linhaAcao = page
    .locator("#listaInvestimentos tr")
    .filter({ hasText: "Ações PETR4" });
  await linhaAcao.locator('button[data-acao="detalhes"]').click();
  await expect(page.locator("#listaMovimentacoes .estado-vazio")).toBeVisible();
  await expect(page.locator("#listaMovimentacoes")).toContainText(
    "Nenhuma movimentação por aqui.",
  );

  // Movimentar: validação inline e registro.
  await linhaCdb.locator('button[data-acao="movimentar"]').click();
  const modalMov = page.locator("#modalMovimentacao");
  await expect(modalMov).toBeVisible();
  await expect(page.locator("#tipoMovimentacao")).toBeFocused();
  await expect(page.locator("#nomeInvestimentoMovimentacao")).toHaveText(
    "CDB Banco X",
  );
  await page.locator("#valorMovimentacao").fill("15000");
  await expect(page.locator("#valorMovimentacao")).toHaveValue("R$ 150,00");
  await page.locator("#salvarMovimentacao").click();
  await expect(page.locator("#erroTipoMovimentacao")).toHaveText(
    "Selecione o tipo de movimentação.",
  );
  await expect(page.locator("#tipoMovimentacao")).toBeFocused();

  await page.locator("#tipoMovimentacao").selectOption("aporte");
  await page.locator("#contaMovimentacao").selectOption("1");
  await page.locator("#descricaoMovimentacao").fill("Aporte mensal");
  await page.locator("#salvarMovimentacao").click();

  await expect(modalMov).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Movimentação registrada com sucesso.",
  );
  expect(estado.movimentosPost).toHaveLength(1);
  expect(estado.movimentosPost[0]).toMatchObject({
    id: 1,
    tipo: "aporte",
    valor: 150,
    id_conta: 1,
    descricao: "Aporte mensal",
  });
  await expect(
    page.locator("#listaMovimentacoes tr").filter({ hasText: "Aporte mensal" }),
  ).toBeVisible();
  await expect(linhaCdb.locator('button[data-acao="movimentar"]')).toBeFocused();

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("metas: valor acima do permitido e datas inválidas mostram erro inline; cadastro e contribuição atualizam o progresso", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const estado = await montarApiMetas(page, { metas: [] });

  await page.goto(`${servidor.url}/metas.html`);

  const vazio = page.locator("#estadoMetas .estado-vazio");
  await expect(vazio).toBeVisible();
  await expect(vazio).toContainText("Nenhuma meta por aqui ainda.");
  await expect(page.locator("#listaMetas")).toBeHidden();

  await page
    .locator("#estadoMetas button", { hasText: "Criar meta" })
    .click();
  const modal = page.locator("#modalMeta");
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeMeta")).toBeFocused();

  // Validação de obrigatórios.
  await page.locator("#btnSalvarMeta").click();
  await expect(page.locator("#erroNomeMeta")).toHaveText("Informe o nome da meta.");
  await expect(page.locator("#erroValorObjetivo")).toHaveText(
    "Informe um valor maior que zero.",
  );
  await expect(page.locator("#nomeMeta")).toBeFocused();

  // Valor acima do máximo permitido.
  await page.locator("#nomeMeta").fill("Viagem para a praia");
  await page.locator("#descricaoMeta").fill("Férias em família");
  await page.locator("#valorObjetivo").fill("1000000000000");
  await page.locator("#btnSalvarMeta").click();
  await expect(page.locator("#erroValorObjetivo")).toHaveText(
    "O valor máximo é R$ 999.999.999.999,99.",
  );
  await expect(page.locator("#valorObjetivo")).toBeFocused();
  expect(estado.posts).toHaveLength(0);

  // Data limite anterior à data inicial.
  await page.locator("#valorObjetivo").fill("5000");
  await page.locator("#dataInicio").fill("2026-06-01");
  await page.locator("#dataLimite").fill("2026-05-01");
  await page.locator("#btnSalvarMeta").click();
  await expect(page.locator("#erroDataLimite")).toHaveText(
    "O prazo final não pode ser anterior à data de início.",
  );
  await expect(page.locator("#dataLimite")).toBeFocused();

  await page.locator("#dataLimite").fill("2027-01-01");
  await page.locator("#valorAtual").fill("1000");
  await page.locator("#btnSalvarMeta").click();

  await expect(modal).toBeHidden();
  const status = page.locator("#statusPagina");
  await expect(status).toContainText("Meta cadastrada com sucesso.");
  await expect(page.locator("#tituloMetas")).toBeFocused();
  expect(estado.posts).toHaveLength(1);
  expect(estado.posts[0]).toMatchObject({
    nome: "Viagem para a praia",
    descricao: "Férias em família",
    valor_objetivo: 5000,
    valor_atual: 1000,
    data_inicio: "2026-06-01",
    data_limite: "2027-01-01",
  });
  await expect(page.locator("#totalMetas")).toHaveText("1");
  await expect(page.locator("#metasAndamento")).toHaveText("1");
  await expect(page.locator("#metasConcluidas")).toHaveText("0");
  await expect(page.locator("#totalAcumulado")).toContainText("R$ 1.000,00");

  const card = page.locator("#listaMetas .meta-card");
  await expect(card).toBeVisible();
  const barra = card.locator('[role="progressbar"]');
  await expect(barra).toHaveAttribute("aria-valuemin", "0");
  await expect(barra).toHaveAttribute("aria-valuemax", "100");
  await expect(barra).toHaveAttribute("aria-valuenow", "20");
  await expect(card).toContainText("20.0%");
  await expect(card).toContainText("Faltam: R$ 4.000,00");

  // Contribuição acima do restante: erro inline no diálogo.
  await card.locator('button[data-acao="adicionar"]').click();
  const modalAdicionar = page.locator("#modalAdicionar");
  await expect(modalAdicionar).toBeVisible();
  await expect(page.locator("#valorAdicionar")).toBeFocused();
  await expect(page.locator("#nomeMetaAdicionar")).toHaveText(
    "Viagem para a praia",
  );
  await page.locator("#valorAdicionar").fill("4500");
  await page.locator("#btnSalvarAdicionar").click();
  await expect(page.locator("#erroValorAdicionar")).toContainText(
    "O valor excede o que falta para a meta",
  );
  await expect(page.locator("#valorAdicionar")).toBeFocused();
  expect(estado.adicoes).toHaveLength(0);

  // Contribuição válida que conclui a meta.
  await page.locator("#valorAdicionar").fill("4000");
  await page.locator("#btnSalvarAdicionar").click();
  await expect(modalAdicionar).toBeHidden();
  await expect(status).toContainText("Valor adicionado com sucesso.");
  expect(estado.adicoes).toEqual([{ id: 1, valor: 4000 }]);
  await expect(page.locator("#metasConcluidas")).toHaveText("1");
  await expect(page.locator("#metasAndamento")).toHaveText("0");
  await expect(page.locator("#totalAcumulado")).toContainText("R$ 5.000,00");

  await expect(card).toHaveClass(/meta-card-concluida/);
  await expect(card.locator(".badge")).toHaveText("Concluída");
  await expect(card).toContainText("Objetivo alcançado!");
  await expect(card.locator('[role="progressbar"]')).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await expect(card.locator('button[data-acao="adicionar"]')).toHaveCount(0);
  await expect(card.locator('button[data-acao="editar"]')).toHaveCount(0);
  await expect(card.locator('button[data-acao="cancelar"]')).toHaveCount(0);
  await expect(card.locator('button[data-acao="historico"]')).toBeVisible();

  // Edição disponível apenas para metas em andamento.
  await page.locator("#btnNovaMeta").click();
  await page.locator("#nomeMeta").fill("Curso de violão");
  await page.locator("#valorObjetivo").fill("1200");
  await page.locator("#btnSalvarMeta").click();
  await expect(modal).toBeHidden();
  const cardEditar = page
    .locator("#listaMetas .meta-card")
    .filter({ hasText: "Curso de violão" });
  await cardEditar.locator('button[data-acao="editar"]').click();
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeMeta")).toHaveValue("Curso de violão");
  await expect(page.locator("#valorAtual")).toBeDisabled();
  await page.locator("#nomeMeta").fill("Curso de violão avançado");
  await page.locator("#btnSalvarMeta").click();
  await expect(modal).toBeHidden();
  await expect(status).toContainText("Meta atualizada com sucesso.");
  expect(estado.puts).toHaveLength(1);
  expect(estado.puts[0]).toMatchObject({
    id: 2,
    nome: "Curso de violão avançado",
  });
  await expect(
    page
      .locator('button[data-acao="editar"][data-id="2"]'),
  ).toBeFocused();

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("metas: concluídas, filtro sem resultados, erro recuperável e histórico são estados distintos", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const concluida = metaInicial({
    id_meta: 2,
    nome: "Notebook novo",
    valor_objetivo: 4000,
    valor_atual: 4000,
    status: "concluida",
    percentual_concluido: 100,
    valor_restante: 0,
    data_limite: null,
  });
  const andamento = metaInicial();

  await montarApiMetas(page, {
    metas: [andamento, concluida],
    historicos: {
      2: [
        {
          id_historico: 1,
          id_meta: 2,
          valor_adicionado: 1500,
          data_contribuicao: "2026-12-05 14:30:00",
        },
      ],
    },
  });

  await page.goto(`${servidor.url}/metas.html`);
  await expect(page.locator("#listaMetas .meta-card")).toHaveCount(2);
  await expect(page.locator("#totalMetas")).toHaveText("2");
  await expect(page.locator("#metasAndamento")).toHaveText("1");
  await expect(page.locator("#metasConcluidas")).toHaveText("1");

  const cardAndamento = page
    .locator("#listaMetas .meta-card")
    .filter({ hasText: "Reserva de emergência" });
  const cardConcluida = page
    .locator("#listaMetas .meta-card")
    .filter({ hasText: "Notebook novo" });

  await expect(cardAndamento).toHaveClass(/meta-card/);
  await expect(cardAndamento).not.toHaveClass(/meta-card-concluida/);
  await expect(cardAndamento.locator('button[data-acao="adicionar"]')).toBeVisible();
  await expect(cardAndamento.locator('[role="progressbar"]')).toHaveAttribute(
    "aria-valuenow",
    "25",
  );

  await expect(cardConcluida).toHaveClass(/meta-card-concluida/);
  await expect(cardConcluida).toContainText("Objetivo alcançado!");
  await expect(cardConcluida.locator(".badge")).toHaveText("Concluída");
  await expect(cardConcluida.locator('[role="progressbar"]')).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
  await expect(cardConcluida).toContainText("Sem prazo definido");
  await expect(cardConcluida.locator('button[data-acao="adicionar"]')).toHaveCount(0);

  // Filtro sem resultados mostra estado vazio próprio com ação de limpar filtro.
  await page.locator("#filtroStatus").selectOption("cancelada");
  const vazioFiltro = page.locator("#estadoMetas .estado-vazio");
  await expect(vazioFiltro).toBeVisible();
  await expect(vazioFiltro).toContainText("Nenhuma meta com esse filtro.");
  await expect(page.locator("#listaMetas")).toBeHidden();
  await vazioFiltro.locator("button", { hasText: "Ver todas as metas" }).click();
  await expect(page.locator("#filtroStatus")).toHaveValue("todas");
  await expect(page.locator("#listaMetas .meta-card")).toHaveCount(2);

  // Histórico com contribuições e formatação de data/hora.
  await cardConcluida.locator('button[data-acao="historico"]').click();
  const modalHistorico = page.locator("#modalHistorico");
  await expect(modalHistorico).toBeVisible();
  await expect(page.locator("#btnFecharHistorico")).toBeFocused();
  await expect(page.locator("#nomeMetaHistorico")).toHaveText("Notebook novo");
  await expect(page.locator("#quantidadeContribuicoes")).toHaveText("1");
  await expect(page.locator("#totalContribuicoes")).toContainText("R$ 1.500,00");
  const item = modalHistorico.locator(".meta-historico-item");
  await expect(item).toContainText("05/12/2026 às 14:30:00");
  await expect(item).toContainText("+ R$ 1.500,00");
  await page.keyboard.press("Escape");
  await expect(modalHistorico).toBeHidden();
  await expect(cardConcluida.locator('button[data-acao="historico"]')).toBeFocused();

  // Histórico vazio em outra meta.
  await cardAndamento.locator('button[data-acao="historico"]').click();
  await expect(modalHistorico).toBeVisible();
  await expect(modalHistorico.locator(".estado-vazio")).toBeVisible();
  await expect(modalHistorico).toContainText("Ainda não há contribuições.");
  await page.locator("#btnFecharHistoricoRodape").click();
  await expect(modalHistorico).toBeHidden();

  // Recarregar com falha e recuperar via tentar novamente.
  await page.unroute(/\/api\/metas$/);
  await montarApiMetas(page, {
    metas: [concluida],
    falharListagem: 1,
  });
  await page.goto(`${servidor.url}/metas.html`);
  const erro = page.locator("#estadoMetas .estado-erro");
  await expect(erro).toBeVisible();
  await expect(erro).toHaveAttribute("role", "alert");
  await expect(page.locator("#totalMetas")).toHaveText("—");
  await erro.locator("button", { hasText: "Tentar novamente" }).click();
  await expect(page.locator("#listaMetas .meta-card")).toHaveCount(1);
  await expect(page.locator("#totalMetas")).toHaveText("1");

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("metas: cancelar, excluir e sair usam diálogos acessíveis e redirecionam para /entrar.html", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    metas: [metaInicial(), metaInicial({ id_meta: 2, nome: "Outra meta" })],
    cancelamentos: [],
    exclusoes: [],
  };

  await page.route(/\/api\/metas\/\d+\/cancelar$/, (rota) => {
    const id = Number(rota.request().url().match(/metas\/(\d+)\//)[1]);
    estado.cancelamentos.push(id);
    const alvo = estado.metas.find((meta) => meta.id_meta === id);
    if (alvo) {
      alvo.status = "cancelada";
    }
    return rota.fulfill({ json: { mensagem: "Meta cancelada." } });
  });

  await page.route(/\/api\/metas\/\d+$/, (rota) => {
    if (rota.request().method() !== "DELETE") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/metas\/(\d+)$/)[1]);
    estado.exclusoes.push(id);
    estado.metas = estado.metas.filter((meta) => meta.id_meta !== id);
    return rota.fulfill({ json: { mensagem: "Meta excluída." } });
  });

  await page.route(/\/api\/metas$/, (rota) =>
    rota.fulfill({ json: estado.metas }),
  );

  await page.goto(`${servidor.url}/metas.html`);
  await expect(page.locator("#listaMetas .meta-card")).toHaveCount(2);

  const card1 = page.locator('#listaMetas .meta-card[data-id="1"]');
  await card1.locator('button[data-acao="cancelar"]').click();
  const confirmacao = page.locator("dialog.dialogo-confirmacao[open]");
  await expect(confirmacao).toContainText("Cancelar esta meta?");
  await confirmacao.locator('button[data-acao="cancelar"]').click();
  await expect(confirmacao).toBeHidden();
  expect(estado.cancelamentos).toEqual([]);

  await card1.locator('button[data-acao="cancelar"]').click();
  await expect(confirmacao).toContainText("Cancelar esta meta?");
  await confirmacao.locator('button[data-acao="confirmar"]').click();
  await expect(confirmacao).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Meta cancelada com sucesso.",
  );
  await expect(page.locator("#tituloMetas")).toBeFocused();
  expect(estado.cancelamentos).toEqual([1]);
  await expect(card1.locator(".badge")).toHaveText("Cancelada");
  await expect(card1.locator('button[data-acao="cancelar"]')).toHaveCount(0);

  const card2 = page.locator('#listaMetas .meta-card[data-id="2"]');
  await card2.locator('button[data-acao="excluir"]').click();
  await expect(confirmacao).toContainText("Excluir esta meta?");
  await confirmacao.locator('button[data-acao="confirmar"]').click();
  await expect(confirmacao).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Meta excluída com sucesso.",
  );
  expect(estado.exclusoes).toEqual([2]);
  await expect(page.locator("#listaMetas .meta-card")).toHaveCount(1);

  if (page.viewportSize().width <= 900) {
    await page.locator("#btnMenu").click();
  }
  await page.locator("#btnSair").click();
  const modalSair = page.locator("#modalSair");
  await expect(modalSair).toBeVisible();
  await expect(page.locator("#btnCancelarSair")).toBeFocused();
  await page.locator("#btnConfirmarSair").click();
  await page.waitForURL("**/entrar.html");
  expect(new URL(page.url()).pathname).toBe("/entrar.html");
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});
