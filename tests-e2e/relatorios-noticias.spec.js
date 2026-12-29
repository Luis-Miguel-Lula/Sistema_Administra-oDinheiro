const fs = require("node:fs");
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
  { id_conta: 1, nome: "Conta corrente", saldo: 4200 },
  { id_conta: 2, nome: "Poupança", saldo: 8000 },
];

function relatorioPadrao(extra = {}) {
  return {
    filtros: {
      data_inicio: "2026-01-01",
      data_fim: "2026-02-28",
      id_conta: null,
    },
    resumo: {
      total_receitas: 4000,
      total_despesas: 2500,
      saldo_periodo: 1500,
    },
    evolucao_mensal: [
      { mes: "2026-01", receitas: 3000, despesas: 1500 },
      { mes: "2026-02", receitas: 1000, despesas: 1000 },
    ],
    despesas_por_categoria: [
      { categoria: "Moradia", total: 1800 },
      { categoria: "Alimentação", total: 700 },
    ],
    investimentos: {
      total_aportado: 1000,
      total_resgatado: 200,
      total_rendimentos: 80,
      total_taxas: 20,
      resultado_movimentacoes: -140,
    },
    cartoes: {
      quantidade_compras: 3,
      total_compras: 600,
      parcelas: [
        { status: "paga", quantidade: 2, total: 400 },
        { status: "atrasada", quantidade: 1, total: 200 },
      ],
    },
    ...extra,
  };
}

function relatorioVazio(extra = {}) {
  return {
    filtros: {
      data_inicio: "2026-01-01",
      data_fim: "2026-02-28",
      id_conta: 2,
    },
    resumo: {
      total_receitas: 0,
      total_despesas: 0,
      saldo_periodo: 0,
    },
    evolucao_mensal: [],
    despesas_por_categoria: [],
    investimentos: {
      total_aportado: 0,
      total_resgatado: 0,
      total_rendimentos: 0,
      total_taxas: 0,
      resultado_movimentacoes: 0,
    },
    cartoes: {
      quantidade_compras: 0,
      total_compras: 0,
      parcelas: [],
    },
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

async function mockarChart(page, { disponivel = true } = {}) {
  await page.route("**/vendor/chart.umd.min.js", (rota) => {
    if (!disponivel) {
      return rota.abort();
    }

    return rota.fulfill({
      contentType: "application/javascript",
      body: `
        window.__graficos = [];
        window.__graficosDestruidos = 0;
        window.Chart = class Chart {
          constructor(canvas, configuracao) {
            this.canvas = canvas;
            this.configuracao = configuracao;
            window.__graficos.push({ id: canvas.id, tipo: configuracao.type });
          }
          destroy() {
            window.__graficosDestruidos += 1;
          }
        };
      `,
    });
  });
}

async function montarApiRelatorios(
  page,
  { falharRelatorios = 0, contas = CONTAS } = {},
) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    requisicoes: [],
    falhas: falharRelatorios,
    logoutPosts: 0,
  };

  await page.route(/\/api\/auth\/logout$/, (rota) => {
    estado.logoutPosts += 1;
    return rota.fulfill({ json: { mensagem: "Sessão encerrada." } });
  });

  await page.route(/\/api\/contas$/, (rota) => rota.fulfill({ json: contas }));

  await page.route(/\/api\/relatorios(\?.*)?$/, (rota) => {
    const url = new URL(rota.request().url());
    const consulta = {
      data_inicio: url.searchParams.get("data_inicio"),
      data_fim: url.searchParams.get("data_fim"),
      id_conta: url.searchParams.get("id_conta"),
    };
    estado.requisicoes.push(consulta);

    if (estado.falhas > 0) {
      estado.falhas -= 1;
      return rota.fulfill({
        status: 500,
        json: { erro: "Não foi possível gerar os relatórios." },
      });
    }

    if (consulta.id_conta === "2") {
      return rota.fulfill({ json: relatorioVazio() });
    }

    return rota.fulfill({
      json: relatorioPadrao({
        filtros: {
          data_inicio: consulta.data_inicio,
          data_fim: consulta.data_fim,
          id_conta: consulta.id_conta ? Number(consulta.id_conta) : null,
        },
      }),
    });
  });

  return estado;
}

async function abrirMenuSePreciso(page) {
  if (page.viewportSize().width <= 900) {
    await page.locator("#btnMenu").click();
  }
}

test("relatorios: indicadores, gráficos com tabela acessível, filtros, exportação e saída", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);
  await mockarChart(page, { disponivel: true });
  const estado = await montarApiRelatorios(page);

  await page.goto(`${servidor.url}/relatorios.html`);

  // Indicadores formatados e com sinal semântico.
  await expect(page.locator("#totalReceitas")).toHaveText("R$ 4.000,00");
  await expect(page.locator("#totalDespesas")).toHaveText("R$ 2.500,00");
  await expect(page.locator("#saldoPeriodo")).toHaveText("R$ 1.500,00");
  await expect(page.locator("#saldoPeriodo")).toHaveAttribute(
    "data-sinal",
    "positivo",
  );
  await expect(page.locator("#totalCompras")).toHaveText("R$ 600,00");
  await expect(page.locator("#quantidadeCompras")).toHaveText("3");

  await expect(page.locator("#totalAportado")).toHaveText("R$ 1.000,00");
  await expect(page.locator("#totalResgatado")).toHaveText("R$ 200,00");
  await expect(page.locator("#totalRendimentos")).toHaveText("R$ 80,00");
  await expect(page.locator("#totalTaxas")).toHaveText("R$ 20,00");
  await expect(page.locator("#resultadoInvestimentos")).toHaveText(
    "-R$ 140,00",
  );
  await expect(page.locator("#resultadoInvestimentos")).toHaveAttribute(
    "data-sinal",
    "negativo",
  );

  // Parcelas com badges semânticos.
  await expect(page.locator("#tabelaParcelas tr")).toHaveCount(2);
  await expect(page.locator("#tabelaParcelas")).toContainText("Paga");
  await expect(page.locator("#tabelaParcelas")).toContainText("Atrasada");
  await expect(page.locator("#tabelaParcelas .badge-sucesso")).toHaveText(
    "Paga",
  );
  await expect(page.locator("#tabelaParcelas .badge-despesa")).toHaveText(
    "Atrasada",
  );

  // Gráficos com alternativa textual/tabela sempre disponível.
  await expect(page.locator("#graficoEvolucao")).toBeVisible();
  await expect(page.locator("#graficoEvolucao")).toHaveAttribute("role", "img");
  await expect(page.locator("#detalhesEvolucao")).toBeVisible();
  await expect(page.locator("#detalhesEvolucao summary")).toContainText(
    "Ver dados do gráfico em tabela",
  );
  await expect(page.locator("#tabelaEvolucao tr")).toHaveCount(2);
  await expect(page.locator("#tabelaEvolucao")).toContainText("01/2026");
  await expect(page.locator("#tabelaEvolucao")).toContainText("R$ 3.000,00");

  await expect(page.locator("#graficoCategorias")).toBeVisible();
  await expect(page.locator("#detalhesCategorias")).toBeVisible();
  await expect(page.locator("#tabelaCategorias tr")).toHaveCount(2);
  await expect(page.locator("#tabelaCategorias")).toContainText("Moradia");
  await expect(page.locator("#tabelaCategorias")).toContainText("R$ 1.800,00");

  expect(
    await page.evaluate(() => window.__graficos.map((grafico) => grafico.id)),
  ).toEqual(["graficoEvolucao", "graficoCategorias"]);

  await expect(page.locator("#statusPagina")).toContainText(
    "Relatório atualizado com sucesso.",
  );

  // Filtro com zero resultados: estado vazio próprio com ação de limpar.
  const requisicoesAntes = estado.requisicoes.length;
  await page.locator("#filtroConta").selectOption("2");
  await page.locator("#btnFiltrar").click();

  const estadoVazio = page.locator("#estadoRelatoriosVazio .estado-vazio");
  await expect(estadoVazio).toBeVisible();
  await expect(estadoVazio).toContainText("Nenhum resultado para esse período.");
  await expect(page.locator("#conteudoRelatorio")).toBeHidden();
  await expect(page.locator("#statusPagina")).toContainText(
    "Nenhuma movimentação encontrada para os filtros escolhidos.",
  );
  expect(estado.requisicoes.length).toBe(requisicoesAntes + 1);
  expect(estado.requisicoes.at(-1).id_conta).toBe("2");

  await estadoVazio.locator("button", { hasText: "Limpar filtros" }).click();
  await expect(page.locator("#filtroConta")).toHaveValue("");
  await expect(page.locator("#dataInicio")).toHaveValue("");
  await expect(page.locator("#dataFim")).toHaveValue("");
  await expect(page.locator("#conteudoRelatorio")).toBeVisible();
  await expect(page.locator("#totalReceitas")).toHaveText("R$ 4.000,00");
  await expect(page.locator("#estadoRelatoriosVazio")).toBeHidden();

  // Período inválido: validação inline, sem chamar a API.
  const totalRequisicoes = estado.requisicoes.length;
  await page.locator("#dataInicio").fill("2026-02-01");
  await page.locator("#dataFim").fill("2026-01-01");
  await page.locator("#btnFiltrar").click();
  await expect(page.locator("#erroPeriodo")).toBeVisible();
  await expect(page.locator("#erroPeriodo")).toHaveText(
    "A data inicial não pode ser posterior à data final.",
  );
  await expect(page.locator("#dataInicio")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#dataFim")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#dataInicio")).toBeFocused();
  expect(estado.requisicoes.length).toBe(totalRequisicoes);

  await page.locator("#dataInicio").fill("2026-01-01");
  await page.locator("#dataFim").fill("2026-02-28");
  await page.locator("#btnFiltrar").click();
  await expect(page.locator("#erroPeriodo")).toBeHidden();
  await expect(page.locator("#dataInicio")).not.toHaveAttribute(
    "aria-invalid",
    "true",
  );

  // Exportação CSV gera download real.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#btnExportarCSV").click(),
  ]);
  expect(download.suggestedFilename()).toBe("relatorio-financeiro.csv");
  const csv = fs.readFileSync(await download.path(), "utf8");
  expect(csv).toContain("RELATÓRIO FINANCEIRO");
  expect(csv).toContain("Receitas pagas");
  expect(csv).toContain("Moradia");
  await expect(page.locator("#statusPagina")).toContainText(
    "Relatório CSV exportado com sucesso.",
  );

  // Exportação PDF usa a janela de impressão.
  await page.evaluate(() => {
    window.__impresso = 0;
    window.print = () => {
      window.__impresso += 1;
    };
  });
  await page.locator("#btnExportarPDF").click();
  expect(await page.evaluate(() => window.__impresso)).toBe(1);
  await expect(page.locator("#statusPagina")).toContainText(
    "Abrindo a janela de impressão para salvar em PDF.",
  );

  // Sem transbordo horizontal.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);

  // Saída confirmada em diálogo acessível.
  await abrirMenuSePreciso(page);
  await page.locator("#btnSair").click();
  const modalSair = page.locator("#modalSair");
  await expect(modalSair).toBeVisible();
  await expect(page.locator("#btnCancelarSair")).toBeFocused();
  await page.locator("#btnCancelarSair").click();
  await expect(modalSair).toBeHidden();
  await expect(page.locator("#btnSair")).toBeFocused();

  if (page.viewportSize().width <= 900) {
    // No drawer, o cancelamento mantém o menu aberto para o próximo clique.
    await expect(page.locator("#btnMenu")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  }

  await page.locator("#btnSair").click();
  await expect(modalSair).toBeVisible();
  await page.locator("#btnConfirmarSair").click();
  await page.waitForURL("**/entrar.html");
  expect(new URL(page.url()).pathname).toBe("/entrar.html");
  expect(estado.logoutPosts).toBe(1);

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("relatorios: erro de API é recuperável e sem Chart.js mantém aviso e tabelas", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);
  await mockarChart(page, { disponivel: false });
  const estado = await montarApiRelatorios(page, { falharRelatorios: 1 });

  await page.goto(`${servidor.url}/relatorios.html`);

  const erro = page.locator("#estadoRelatorios .estado-erro");
  await expect(erro).toBeVisible();
  await expect(erro).toHaveAttribute("role", "alert");
  await expect(erro).toContainText("Não consegui carregar o relatório agora.");
  await expect(page.locator("#conteudoRelatorio")).toBeHidden();
  await expect(page.locator("#totalReceitas")).toHaveText("—");
  await expect(page.locator("#totalAportado")).toHaveText("—");

  await erro.locator("button", { hasText: "Tentar novamente" }).click();

  await expect(page.locator("#estadoRelatorios .estado-erro")).toBeHidden();
  await expect(page.locator("#conteudoRelatorio")).toBeVisible();
  await expect(page.locator("#totalReceitas")).toHaveText("R$ 4.000,00");
  expect(estado.requisicoes).toHaveLength(2);

  // Sem Chart.js: canvases ocultos, aviso acessível e dados em tabela.
  await expect(page.locator("#graficoEvolucao")).toBeHidden();
  await expect(page.locator("#graficoCategorias")).toBeHidden();
  await expect(page.locator("#avisoGraficoEvolucao")).toBeVisible();
  await expect(page.locator("#avisoGraficoEvolucao")).toHaveText(
    "Não foi possível carregar o gráfico. Consulte os dados na tabela abaixo.",
  );
  await expect(page.locator("#avisoGraficoCategorias")).toBeVisible();
  await expect(page.locator("#detalhesEvolucao")).toBeVisible();
  await expect(page.locator("#tabelaEvolucao tr")).toHaveCount(2);
  await expect(page.locator("#detalhesCategorias")).toBeVisible();
  await expect(page.locator("#tabelaCategorias tr")).toHaveCount(2);

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

function noticiasDeTeste() {
  return {
    versaoFiltro: 1,
    total: 2,
    aviso: "Conteúdo de teste para a tela de notícias.",
    noticias: [
      {
        titulo: '<img src=x onerror="window.__xss=1">',
        descricao: '<script>window.__xss=2</script> Resumo com <b>tags</b>',
        fonte: "Fonte <b>Teste</b>",
        link: "javascript:window.__xss=3",
        imagem: `${"https://exemplo.invalid"}/quebrada.jpg`,
        publicadoEm: "2026-12-20",
      },
      {
        titulo: "Economia em alta no trimestre",
        descricao: "Resumo da notícia em texto simples.",
        fonte: "Agência Leon$",
        link: "https://exemplo.com/noticia",
        imagem: "",
        publicadoEm: "2026-12-19T10:30:00",
      },
    ],
  };
}

async function montarApiNoticias(page, respostas) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    requisicoes: 0,
    logoutPosts: 0,
  };

  await page.route(/\/api\/auth\/logout$/, (rota) => {
    estado.logoutPosts += 1;
    return rota.fulfill({ json: { mensagem: "Sessão encerrada." } });
  });

  await page.route("**/quebrada.jpg", (rota) =>
    rota.fulfill({ status: 404, contentType: "text/plain", body: "" }),
  );

  await page.route(/\/api\/noticias$/, (rota) => {
    const indice = Math.min(estado.requisicoes, respostas.length - 1);
    const resposta = respostas[indice];
    estado.requisicoes += 1;

    if (resposta.status) {
      return rota.fulfill({
        status: resposta.status,
        json: resposta.json || { erro: "Falha ao consultar notícias." },
      });
    }

    return rota.fulfill({ json: resposta });
  });

  return estado;
}

test("noticias: escapa dados, sanitiza links e aplica fallback a imagens quebradas", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);
  await montarApiNoticias(page, [noticiasDeTeste()]);

  await page.goto(`${servidor.url}/noticias.html`);

  const cards = page.locator("#listaNoticias .noticia-card");
  await expect(cards).toHaveCount(2);
  await expect(page.locator("#statusNoticias")).toHaveText(
    "2 notícias encontradas.",
  );
  await expect(page.locator("#avisoNoticias")).toBeVisible();
  await expect(page.locator("#avisoNoticias")).toHaveText(
    "Conteúdo de teste para a tela de notícias.",
  );

  // Textos do usuário/API entram como texto, nunca como HTML executável.
  const primeiro = cards.nth(0);
  await expect(primeiro.locator(".noticia-titulo")).toHaveText(
    '<img src=x onerror="window.__xss=1">',
  );
  await expect(primeiro.locator(".noticia-fonte")).toHaveText(
    "Fonte <b>Teste</b>",
  );
  await expect(primeiro.locator(".noticia-descricao")).toContainText(
    "<script>window.__xss=2</script>",
  );
  await expect(page.locator("#listaNoticias img[src='x']")).toHaveCount(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();

  // Imagem quebrada e imagem ausente caem no mesmo fallback estável.
  await expect(primeiro.locator("img.noticia-imagem")).toHaveCount(0);
  await expect(primeiro.locator(".noticia-sem-imagem")).toBeVisible();
  await expect(primeiro.locator(".noticia-sem-imagem")).toContainText(
    "Imagem não disponível",
  );
  const fallbackBox = await primeiro.locator(".noticia-sem-imagem").boundingBox();
  expect(fallbackBox.height).toBeGreaterThan(100);

  const segundo = cards.nth(1);
  await expect(segundo.locator(".noticia-sem-imagem")).toBeVisible();
  await expect(segundo.locator(".noticia-titulo")).toHaveText(
    "Economia em alta no trimestre",
  );

  // Link javascript: é descartado; link https é seguro e abre em nova aba.
  await expect(primeiro.locator("a")).toHaveCount(0);
  const link = segundo.locator("a.noticia-link");
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "https://exemplo.com/noticia");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  await expect(link).toHaveText("Ler notícia");

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBe(true);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("noticias: falha recuperável, estado vazio, atualização e saída para /entrar.html", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const estado = await montarApiNoticias(page, [
    { status: 500, json: { erro: "Serviço de notícias indisponível." } },
    { versaoFiltro: 1, total: 0, noticias: [] },
    {
      versaoFiltro: 1,
      total: 1,
      noticias: [
        {
          titulo: "Mercado em recuperação",
          descricao: "Indicadores avançam no dia.",
          fonte: "Agência Leon$",
          link: "https://exemplo.com/mercado",
          imagem: "",
          publicadoEm: "2026-12-21",
        },
      ],
    },
  ]);

  await page.goto(`${servidor.url}/noticias.html`);

  // Falha inicial: erro recuperável, sem alert().
  const erro = page.locator("#estadoNoticias .estado-erro");
  await expect(erro).toBeVisible();
  await expect(erro).toHaveAttribute("role", "alert");
  await expect(erro).toContainText("Não consegui carregar as notícias agora.");
  await expect(page.locator("#listaNoticias")).toBeHidden();
  await expect(page.locator("#statusNoticias")).toHaveText(
    "Falha ao consultar as notícias.",
  );
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);

  // Retry encontra estado vazio com próxima ação.
  await erro.locator("button", { hasText: "Tentar novamente" }).click();
  const vazio = page.locator("#estadoNoticias .estado-vazio");
  await expect(vazio).toBeVisible();
  await expect(vazio).toContainText("Nenhuma notícia por aqui agora.");
  await expect(page.locator("#statusNoticias")).toHaveText(
    "Nenhuma notícia disponível.",
  );

  // Ação do estado vazio atualiza e renderiza o card.
  await vazio.locator("button", { hasText: "Atualizar notícias" }).click();
  await expect(page.locator("#listaNoticias .noticia-card")).toHaveCount(1);
  await expect(page.locator("#listaNoticias")).toContainText(
    "Mercado em recuperação",
  );
  await expect(page.locator("#statusNoticias")).toHaveText(
    "1 notícia encontrada.",
  );
  expect(estado.requisicoes).toBe(3);

  // Botão de atualizar dispara nova consulta.
  await page.locator("#btnAtualizarNoticias").click();
  await expect(page.locator("#listaNoticias .noticia-card")).toHaveCount(1);
  expect(estado.requisicoes).toBe(4);

  // Saída por diálogo acessível.
  await abrirMenuSePreciso(page);
  await page.locator("#btnSair").click();
  const modalSair = page.locator("#modalSair");
  await expect(modalSair).toBeVisible();
  await expect(page.locator("#btnCancelarSair")).toBeFocused();
  await page.locator("#btnCancelarSair").click();
  await expect(modalSair).toBeHidden();
  await expect(page.locator("#btnSair")).toBeFocused();

  await page.locator("#btnSair").click();
  await expect(modalSair).toBeVisible();
  await page.locator("#btnConfirmarSair").click();
  await page.waitForURL("**/entrar.html");
  expect(new URL(page.url()).pathname).toBe("/entrar.html");
  expect(estado.logoutPosts).toBe(1);

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});
