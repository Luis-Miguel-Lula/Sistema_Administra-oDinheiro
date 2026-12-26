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
  { id_categoria: 10, nome: "Lazer", tipo: "despesa" },
  { id_categoria: 11, nome: "Salário", tipo: "receita" },
];

const CARTAO = {
  id_cartao: 1,
  nome: "Cartão principal",
  banco_emissor: "Nubank",
  bandeira: "Mastercard",
  ultimos_quatro_digitos: "1234",
  limite: 5000,
  status: "ativo",
};

function assinaturaInicial(extra = {}) {
  return {
    id_assinatura: 1,
    id_cartao: 1,
    id_categoria: 10,
    nome: "Spotify",
    descricao: "Plano individual",
    valor: 21.9,
    periodicidade: "mensal",
    data_primeira_cobranca: "2026-01-05",
    proxima_cobranca: "2027-01-05",
    dia_cobranca: 5,
    status: "ativa",
    tentativas_falha: 0,
    ultimo_erro: null,
    nome_cartao: "Cartão principal",
    bandeira: "Mastercard",
    ultimos_quatro_digitos: "1234",
    nome_categoria: "Lazer",
    total_cobrancas: 3,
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

async function montarApi(
  page,
  {
    assinaturas = [],
    cartoes = [CARTAO],
    cobrancas = {},
    falharListagem = 0,
  } = {},
) {
  await mockarUsuario(page);
  await mockarLogout(page);

  const estado = {
    assinaturas: assinaturas.map((a) => ({ ...a })),
    proximoId:
      assinaturas.reduce(
        (maior, a) => Math.max(maior, Number(a.id_assinatura) || 0),
        0,
      ) + 1,
    falhasListagem: falharListagem,
    posts: [],
    puts: [],
    patches: [],
  };

  await page.route(/\/api\/lancamentos\/categorias$/, (rota) =>
    rota.fulfill({ json: CATEGORIAS }),
  );

  await page.route(/\/api\/cartoes$/, (rota) => {
    if (rota.request().method() === "GET") {
      return rota.fulfill({ json: cartoes });
    }
    return rota.fallback();
  });

  await page.route(/\/api\/assinaturas\/\d+\/cobrancas$/, (rota) => {
    const id = Number(rota.request().url().match(/assinaturas\/(\d+)\//)[1]);
    return rota.fulfill({ json: cobrancas[id] || [] });
  });

  await page.route(/\/api\/assinaturas\/\d+\/status$/, async (rota) => {
    if (rota.request().method() !== "PATCH") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/assinaturas\/(\d+)\//)[1]);
    const corpo = rota.request().postDataJSON();
    estado.patches.push({ id, ...corpo });
    const alvo = estado.assinaturas.find((a) => a.id_assinatura === id);
    if (alvo) {
      alvo.status = corpo.status;
      if (corpo.status === "pausada") {
        alvo.ultimo_erro = null;
      }
    }
    return rota.fulfill({
      json: {
        mensagem: `Status alterado para ${corpo.status}.`,
      },
    });
  });

  await page.route(/\/api\/assinaturas\/\d+$/, async (rota) => {
    if (rota.request().method() !== "PUT") {
      return rota.fallback();
    }
    const id = Number(rota.request().url().match(/assinaturas\/(\d+)$/)[1]);
    const corpo = rota.request().postDataJSON();
    estado.puts.push({ id, ...corpo });
    const alvo = estado.assinaturas.find((a) => a.id_assinatura === id);
    if (alvo) {
      alvo.nome = corpo.nome;
      alvo.descricao = corpo.descricao;
      alvo.valor = corpo.valor;
      alvo.periodicidade = corpo.periodicidade;
      alvo.data_primeira_cobranca = corpo.data_primeira_cobranca;
      alvo.proxima_cobranca = corpo.data_primeira_cobranca;
    }
    return rota.fulfill({ json: { mensagem: "Atualizada." } });
  });

  await page.route(/\/api\/assinaturas$/, async (rota) => {
    const metodo = rota.request().method();

    if (metodo === "GET") {
      if (estado.falhasListagem > 0) {
        estado.falhasListagem -= 1;
        return rota.fulfill({
          status: 500,
          json: { mensagem: "Erro interno." },
        });
      }
      return rota.fulfill({ json: estado.assinaturas });
    }

    if (metodo === "POST") {
      const corpo = rota.request().postDataJSON();
      estado.posts.push(corpo);
      const novo = {
        id_assinatura: estado.proximoId++,
        id_cartao: corpo.id_cartao,
        id_categoria: Number(corpo.id_categoria) || null,
        nome: corpo.nome,
        descricao: corpo.descricao,
        valor: corpo.valor,
        periodicidade: corpo.periodicidade,
        data_primeira_cobranca: corpo.data_primeira_cobranca,
        proxima_cobranca: corpo.data_primeira_cobranca,
        status: "ativa",
        ultimo_erro: null,
        nome_cartao: "Cartão principal",
        ultimos_quatro_digitos: "1234",
        nome_categoria: "Lazer",
        total_cobrancas: 0,
      };
      estado.assinaturas.push(novo);
      return rota.fulfill({ status: 201, json: novo });
    }

    return rota.fallback();
  });

  return estado;
}

function contraste(rgbA, rgbB) {
  const luminancia = (rgb) => {
    const [r, g, b] = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminancia(rgbA);
  const b = luminancia(rgbB);
  const claro = Math.max(a, b);
  const escuro = Math.min(a, b);
  return (claro + 0.05) / (escuro + 0.05);
}

test("assinatura pausada por falha exibe ultimo_erro escapado com contraste AA e orientação", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const erroTexto = '<img src=x onerror="window.__xss=1"> Cartão recusou a cobrança.';
  await montarApi(page, {
    assinaturas: [
      assinaturaInicial({
        nome: "<b>Streaming</b>",
        descricao: "Plano <script>alert(1)</script>",
        status: "pausada",
        ultimo_erro: erroTexto,
      }),
    ],
  });

  await page.goto(`${servidor.url}/assinaturas.html`);

  const card = page.locator("#listaAssinaturas .ass-card").first();
  await expect(card).toBeVisible();
  await expect(card.locator("h3")).toHaveText("<b>Streaming</b>");
  await expect(card.locator(".ass-descricao")).toHaveText(
    "Plano <script>alert(1)</script>",
  );

  const alerta = card.locator(".ass-alerta-erro");
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText("Última cobrança falhou");
  await expect(alerta).toContainText("Cartão recusou a cobrança.");
  await expect(alerta).toContainText("Reative ou edite a assinatura");
  await expect(alerta.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();

  const cores = await alerta.evaluate((el) => {
    const estilo = getComputedStyle(el);
    const converter = (cor) => cor.match(/\d+/g).slice(0, 3).map(Number);
    return {
      texto: converter(estilo.color),
      fundo: converter(estilo.backgroundColor),
    };
  });
  expect(contraste(cores.texto, cores.fundo)).toBeGreaterThanOrEqual(4.5);

  await expect(card.locator(".badge")).toContainText("Pausada");
  await expect(card.locator('.ass-acoes button[data-acao="reativar"]')).toBeVisible();
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("cadastro, edição, pausa e reativação mantêm foco, prendem foco no diálogo e confirmam por aria-live", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const estado = await montarApi(page, { assinaturas: [] });

  await page.goto(`${servidor.url}/assinaturas.html`);
  await expect(page.locator("#estadoAssinaturas .estado-vazio")).toBeVisible();
  await expect(page.locator("#estadoAssinaturas")).toContainText(
    "Nenhuma assinatura por aqui ainda.",
  );

  // Abre pelo botão do estado vazio e verifica foco preso no diálogo.
  await page.locator("#estadoAssinaturas button", { hasText: "Criar assinatura" }).click();
  const modal = page.locator("#modalAssinatura");
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeAssinatura")).toBeFocused();

  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press("Tab");
    const dentro = await page.evaluate(() =>
      document.getElementById("modalAssinatura").contains(document.activeElement),
    );
    expect(dentro).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(
    page.locator("#estadoAssinaturas button", { hasText: "Criar assinatura" }),
  ).toBeFocused();

  // Validação inline sem alert.
  await page.locator("#btnNovaAssinatura").click();
  await expect(modal).toBeVisible();
  await page.locator("#btnSalvarAssinatura").click();
  await expect(page.locator("#erroNomeAssinatura")).toHaveText(
    "Informe o nome do serviço.",
  );
  await expect(page.locator("#erroCartaoAssinatura")).toHaveText(
    "Selecione um cartão ativo.",
  );
  await expect(page.locator("#erroValorAssinatura")).toHaveText(
    "Informe um valor maior que zero.",
  );
  await expect(page.locator("#nomeAssinatura")).toBeFocused();

  await page.locator("#nomeAssinatura").fill("Netflix");
  await page.locator("#descricaoAssinatura").fill("Plano padrão");
  await page.locator("#cartaoAssinatura").selectOption("1");
  await page.locator("#categoriaAssinatura").selectOption("10");
  await page.locator("#valorAssinatura").fill("3990");
  await expect(page.locator("#valorAssinatura")).toHaveValue("R$ 39,90");
  await page.locator("#periodicidadeAssinatura").selectOption("mensal");
  await page.locator("#btnSalvarAssinatura").click();

  await expect(modal).toBeHidden();
  const status = page.locator("#statusPagina");
  await expect(status).toHaveAttribute("aria-live", "polite");
  await expect(status).toContainText("Assinatura cadastrada com sucesso.");
  await expect(page.locator("#tituloMinhasAssinaturas")).toBeFocused();
  expect(estado.posts).toHaveLength(1);
  expect(estado.posts[0]).toMatchObject({
    nome: "Netflix",
    descricao: "Plano padrão",
    id_cartao: 1,
    id_categoria: "10",
    valor: 39.9,
    periodicidade: "mensal",
  });
  await expect(page.locator("#listaAssinaturas .ass-card")).toHaveCount(1);
  await expect(page.locator("#totalAtivas")).toHaveText("1");
  await expect(page.locator("#totalMensal")).toContainText("R$ 39,90");

  // Edição: pré-preenchida e foco volta ao botão Editar.
  await page.locator('button[data-acao="editar"]').click();
  await expect(modal).toBeVisible();
  await expect(page.locator("#nomeAssinatura")).toHaveValue("Netflix");
  await expect(page.locator("#valorAssinatura")).toHaveValue("R$ 39,90");
  await page.locator("#nomeAssinatura").fill("Netflix Premium");
  await page.locator("#btnSalvarAssinatura").click();
  await expect(modal).toBeHidden();
  await expect(status).toContainText("Assinatura atualizada com sucesso.");
  await expect(page.locator('button[data-acao="editar"]')).toBeFocused();
  expect(estado.puts).toHaveLength(1);
  expect(estado.puts[0]).toMatchObject({ id: 1, nome: "Netflix Premium" });
  await expect(page.locator("#listaAssinaturas .ass-card h3")).toHaveText(
    "Netflix Premium",
  );

  // Pausar: confirmação acessível e foco vai para Reativar.
  await page.locator('button[data-acao="pausar"]').click();
  const confirmacao = page.locator("dialog.dialogo-confirmacao[open]");
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao).toContainText("Pausar esta assinatura?");
  await confirmacao.locator('button[data-acao="confirmar"]').click();
  await expect(confirmacao).toBeHidden();
  await expect(status).toContainText("Assinatura pausada com sucesso.");
  await expect(page.locator('button[data-acao="reativar"]')).toBeFocused();
  expect(estado.patches).toEqual([{ id: 1, status: "pausada" }]);
  await expect(page.locator("#listaAssinaturas .badge")).toHaveText("Pausada");

  // Reativar.
  await page.locator('button[data-acao="reativar"]').click();
  await expect(confirmacao).toContainText("Reativar esta assinatura?");
  await confirmacao.locator('button[data-acao="confirmar"]').click();
  await expect(confirmacao).toBeHidden();
  await expect(status).toContainText("Assinatura reativada com sucesso.");
  await expect(page.locator('button[data-acao="pausar"]')).toBeFocused();
  await expect(page.locator("#listaAssinaturas .badge")).toHaveText("Ativa");

  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("histórico lista cobranças em diálogo acessível e erro de listagem é recuperável", async ({
  page,
}) => {
  const errosDePagina = [];
  page.on("pageerror", (erro) => errosDePagina.push(String(erro)));
  await prepararSemAlertas(page);

  const assinatura = assinaturaInicial();
  await montarApi(page, {
    assinaturas: [assinatura],
    cobrancas: {
      1: [
        {
          id_cobranca: 9,
          id_assinatura: 1,
          data_cobranca: "2026-12-05",
          valor: 21.9,
          descricao: "Spotify — dezembro",
        },
      ],
    },
    falharListagem: 1,
  });

  await page.goto(`${servidor.url}/assinaturas.html`);

  // Primeira carga falha: erro recuperável com role=alert.
  const erro = page.locator("#estadoAssinaturas .estado-erro");
  await expect(erro).toBeVisible();
  await expect(erro).toHaveAttribute("role", "alert");
  await expect(erro).toContainText("Não consegui carregar suas assinaturas agora.");
  await expect(page.locator("#listaAssinaturas")).toBeHidden();
  await expect(page.locator("#totalAtivas")).toHaveText("—");

  await erro.locator("button", { hasText: "Tentar novamente" }).click();
  await expect(page.locator("#listaAssinaturas .ass-card")).toBeVisible();
  await expect(page.locator("#totalAtivas")).toHaveText("1");
  await expect(page.locator("#totalMensal")).toContainText("R$ 21,90");

  await page.locator('button[data-acao="historico"]').click();
  const modalHistorico = page.locator("#modalHistorico");
  await expect(modalHistorico).toBeVisible();
  await expect(page.locator("#btnFecharHistorico")).toBeFocused();
  const item = modalHistorico.locator(".ass-historico-item");
  await expect(item).toContainText("Spotify — dezembro");
  await expect(item).toContainText("05/12/2026");
  await expect(item).toContainText("R$ 21,90");

  await page.keyboard.press("Escape");
  await expect(modalHistorico).toBeHidden();
  await expect(page.locator('button[data-acao="historico"]')).toBeFocused();

  // Sem cartão ativo: Nova assinatura orienta com alerta + link.
  await page.unroute(/\/api\/cartoes$/);
  await page.route(/\/api\/cartoes$/, (rota) =>
    rota.fulfill({ json: [{ ...CARTAO, status: "inativo" }] }),
  );
  await page.goto(`${servidor.url}/assinaturas.html`);
  await expect(page.locator("#listaAssinaturas .ass-card")).toBeVisible();
  await page.locator("#btnNovaAssinatura").click();
  const alerta = page.locator("#alertaPagina");
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText(
    "Cadastre um cartão ativo antes de criar uma assinatura.",
  );
  await expect(alerta.locator('a[href="cartoes.html"]')).toHaveText(
    "Ir para Cartões",
  );
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
  expect(errosDePagina).toEqual([]);
});

test("sair pela confirmação encerra sessão e redireciona para /entrar.html", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await montarApi(page, { assinaturas: [assinaturaInicial()] });

  await page.goto(`${servidor.url}/assinaturas.html`);
  await expect(page.locator("#listaAssinaturas .ass-card")).toBeVisible();

  if (page.viewportSize().width <= 900) {
    await page.locator("#btnMenu").click();
    await expect(page.locator("#btnMenu")).toHaveAttribute("aria-expanded", "true");
  }

  await page.locator("#btnSair").click();
  const modalSair = page.locator("#modalSair");
  await expect(modalSair).toBeVisible();
  await expect(page.locator("#btnCancelarSaida")).toBeFocused();
  await expect(modalSair).toContainText("Sair da sua conta?");

  await page.locator("#btnCancelarSaida").click();
  await expect(modalSair).toBeHidden();
  await expect(page.locator("#btnSair")).toBeFocused();

  await page.locator("#btnSair").click();
  await page.locator("#btnConfirmarSaida").click();
  await page.waitForURL("**/entrar.html");
  expect(new URL(page.url()).pathname).toBe("/entrar.html");
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});

test("página de assinaturas não transborda e usa tokens no CSS", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await montarApi(page, {
    assinaturas: [assinaturaInicial(), assinaturaInicial({ id_assinatura: 2, nome: "Academia", status: "pausada" })],
  });

  await page.goto(`${servidor.url}/assinaturas.html`);
  await expect(page.locator("#listaAssinaturas .ass-card")).toHaveCount(2);

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);

  // Contraste do alerta de aviso nas cores tokens.
  const aviso = await page.evaluate(() => {
    const sonda = document.createElement("div");
    sonda.className = "alerta alerta-aviso";
    sonda.textContent = "teste";
    document.body.appendChild(sonda);
    const estilo = getComputedStyle(sonda);
    const resultado = { cor: estilo.color, fundo: estilo.backgroundColor };
    sonda.remove();
    return resultado;
  });
  expect(aviso.cor).toBe("rgb(138, 90, 16)");
  expect(aviso.fundo).toBe("rgb(247, 232, 207)");
});
