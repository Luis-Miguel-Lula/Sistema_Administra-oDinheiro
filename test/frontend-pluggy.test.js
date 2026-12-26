const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const pluggy = require("../frontend/js/pluggy.js");

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const raiz = path.join(__dirname, "..");

// =========================================================
// DOM falso mínimo (sem dependências externas)
// =========================================================

function criarElemento(tag) {
  const listeners = {};
  const atributos = {};
  const elemento = {
    tagName: String(tag).toUpperCase(),
    className: "",
    textContent: "",
    type: "",
    hidden: false,
    disabled: false,
    children: [],
    parentNode: null,
    set innerHTML(valor) {
      throw new Error("innerHTML não deve ser usado com dados externos");
    },
    setAttribute(nome, valor) {
      atributos[nome] = String(valor);
    },
    getAttribute(nome) {
      return Object.prototype.hasOwnProperty.call(atributos, nome)
        ? atributos[nome]
        : null;
    },
    removeAttribute(nome) {
      delete atributos[nome];
    },
    addEventListener(tipo, fn) {
      (listeners[tipo] = listeners[tipo] || []).push(fn);
    },
    appendChild(filho) {
      filho.parentNode = this;
      this.children.push(filho);
      return filho;
    },
    removeChild(filho) {
      const indice = this.children.indexOf(filho);
      if (indice >= 0) {
        this.children.splice(indice, 1);
      }
      filho.parentNode = null;
      return filho;
    },
    replaceChildren(...nos) {
      for (const filho of this.children) {
        filho.parentNode = null;
      }
      this.children = [];
      for (const no of nos) {
        this.appendChild(no);
      }
    },
    disparar(tipo) {
      for (const fn of [...(listeners[tipo] || [])]) {
        fn({ type: tipo, target: this });
      }
    },
  };
  return elemento;
}

function criarDocumentoFalso() {
  return { createElement: criarElemento };
}

function textoDe(elemento) {
  let texto = typeof elemento.textContent === "string" ? elemento.textContent : "";
  for (const filho of elemento.children || []) {
    texto += textoDe(filho);
  }
  return texto;
}

function encontrarPorClasse(elemento, classe) {
  const classes = String(elemento.className || "").split(/\s+/);
  if (classes.includes(classe)) {
    return elemento;
  }
  for (const filho of elemento.children || []) {
    const achado = encontrarPorClasse(filho, classe);
    if (achado) {
      return achado;
    }
  }
  return null;
}

function encontrarBotao(elemento, rotulo) {
  if (
    elemento.tagName === "BUTTON" &&
    textoDe(elemento).trim() === rotulo
  ) {
    return elemento;
  }
  for (const filho of elemento.children || []) {
    const achado = encontrarBotao(filho, rotulo);
    if (achado) {
      return achado;
    }
  }
  return null;
}

async function esperarAte(condicao, mensagem = "condição não atingida") {
  const limite = Date.now() + 1500;
  while (!condicao()) {
    if (Date.now() > limite) {
      throw new Error(`Tempo esgotado esperando: ${mensagem}`);
    }
    await new Promise((resolver) => setTimeout(resolver, 1));
  }
}

function criarRegistroWidget() {
  const registro = {
    opcoes: null,
    instancias: [],
    iniciado: false,
  };

  class PluggyConnectFalso {
    constructor(opcoes) {
      registro.opcoes = opcoes;
      registro.instancias.push(this);
    }
    init() {
      registro.iniciado = true;
      return Promise.resolve();
    }
  }

  return { registro, PluggyConnect: PluggyConnectFalso };
}

function criarAmbienteControlador(opcoes = {}) {
  const doc = criarDocumentoFalso();
  const botao = criarElemento("button");
  const regiao = criarElemento("section");
  regiao.hidden = true;

  const { registro, PluggyConnect } = criarRegistroWidget();
  const chamadasRequisicao = [];
  const status = [];
  const finalizacoes = [];

  const requisicao =
    opcoes.requisicao ||
    (async (caminho, config = {}) => {
      chamadasRequisicao.push({ caminho, config });

      if (caminho === "/api/pluggy/connect-token") {
        return { accessToken: "connect-token-teste", includeSandbox: true };
      }

      if (caminho === "/api/pluggy/sincronizar") {
        return criarResultadoPronto();
      }

      throw new Error(`Rota inesperada no teste: ${caminho}`);
    });

  // Liga o clique do botão como `configurar` faz na página.
  const controlador = pluggy.configurar({
    janela: {},
    documento: doc,
    botao,
    regiao,
    requisicao,
    carregar: async () => opcoes.PluggyConnect || PluggyConnect,
    formatarMoeda: (valor) =>
      Number(valor).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      }),
    aoStatus: (mensagem) => status.push(mensagem),
    aoFinalizar: (resultado) => finalizacoes.push(resultado),
  });

  return {
    doc,
    botao,
    regiao,
    registro,
    PluggyConnect,
    controlador,
    chamadasRequisicao,
    status,
    finalizacoes,
  };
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

// =========================================================
// Textos e traduções
// =========================================================

test("mensagemErroPluggy traduz códigos do widget, do backend e executionStatus", () => {
  assert.equal(
    pluggy.mensagemErroPluggy(null),
    "Não foi possível concluir a conexão. Tente novamente em instantes.",
  );

  assert.match(
    pluggy.mensagemErroPluggy({ code: "CONNECT_EMBED_ORIGIN_NOT_ALLOWED" }),
    /domínios autorizados/,
  );
  assert.match(
    pluggy.mensagemErroPluggy({ code: "CONNECT_CONFIG_UNAVAILABLE" }),
    /validar a conexão segura/,
  );

  assert.equal(
    pluggy.mensagemErroPluggy({
      data: { item: { executionStatus: "INVALID_CREDENTIALS" } },
    }),
    pluggy.MENSAGENS_EXECUCAO.INVALID_CREDENTIALS,
  );

  assert.equal(
    pluggy.mensagemErroPluggy({
      dados: { codigo: "PLUGGY_NAO_CONFIGURADO" },
      mensagem: "A integração com o Pluggy ainda não está configurada no servidor.",
    }),
    "A integração com o Pluggy ainda não está configurada no servidor.",
  );

  assert.equal(
    pluggy.mensagemErroPluggy({ mensagem: "Mensagem amigável do servidor." }),
    "Mensagem amigável do servidor.",
  );

  assert.equal(
    pluggy.mensagemErroPluggy({ message: "detalhe técnico cru" }),
    pluggy.MENSAGEM_ERRO_GENERICA,
  );
});

test("descreverResumo usa plural e vírgula antes do e", () => {
  assert.equal(
    pluggy.descreverResumo({
      quantidadeContas: 0,
      quantidadeCartoes: 0,
      quantidadeTransacoes: 0,
    }),
    "Encontrei 0 contas e 0 movimentações.",
  );

  assert.equal(
    pluggy.descreverResumo({
      quantidadeContas: 1,
      quantidadeCartoes: 1,
      quantidadeTransacoes: 3,
    }),
    "Encontrei 1 conta, 1 cartão e 3 movimentações.",
  );

  assert.equal(
    pluggy.descreverResumo({
      quantidadeContas: 0,
      quantidadeCartoes: 2,
      quantidadeTransacoes: 1,
    }),
    "Encontrei 2 cartões e 1 movimentação.",
  );

  assert.equal(
    pluggy.descreverResumo({ quantidadeContas: 2, quantidadeCartoes: 0 }),
    "Encontrei 2 contas e 0 movimentações.",
  );
});

test("rotuloConta distingue conta bancária de cartão de crédito", () => {
  assert.equal(
    pluggy.rotuloConta({ tipo: "BANCO", subtipo: "CHECKING_ACCOUNT" }),
    "Conta corrente",
  );
  assert.equal(
    pluggy.rotuloConta({ tipo: "BANCO", subtipo: "SAVINGS_ACCOUNT" }),
    "Conta poupança",
  );
  assert.equal(
    pluggy.rotuloConta({ tipo: "CARTAO", subtipo: "CREDIT_CARD" }),
    "Cartão de crédito",
  );
  assert.equal(pluggy.rotuloConta({ tipo: "BANCO", subtipo: "X" }), "Conta bancária");
  assert.equal(pluggy.rotuloConta({ tipo: "CARTAO" }), "Cartão de crédito");
});

// =========================================================
// Carregamento do script do widget
// =========================================================

function criarJanelaFalsa() {
  const head = criarElemento("head");
  const janela = {
    document: {
      head,
      createElement: criarElemento,
    },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
  return { janela, head };
}

test("carregarWidget reaproveita PluggyConnect já disponível sem criar script", async () => {
  const { janela, head } = criarJanelaFalsa();
  function PluggyConnectExistente() {}

  janela.PluggyConnect = PluggyConnectExistente;

  const carregado = await pluggy.carregarWidget({ janela });
  assert.equal(carregado, PluggyConnectExistente);
  assert.equal(head.children.length, 0);
});

test("carregarWidget deduplica chamadas concorrentes e injeta o script fixado do CDN", async () => {
  const { janela, head } = criarJanelaFalsa();

  const p1 = pluggy.carregarWidget({ janela });
  const p2 = pluggy.carregarWidget({ janela });

  assert.equal(p1, p2);
  assert.equal(head.children.length, 1);

  const script = head.children[0];
  assert.equal(script.tagName, "SCRIPT");
  assert.equal(script.src, pluggy.URL_SCRIPT_WIDGET);
  assert.match(script.src, /^https:\/\/cdn\.pluggy\.ai\/pluggy-connect\/v2\.10\.1\//);
  assert.equal(script.async, true);
  assert.equal(script.getAttribute("data-leon-pluggy"), "true");

  function PluggyConnectCarregado() {}
  janela.PluggyConnect = PluggyConnectCarregado;
  script.onload();

  assert.equal(await p1, PluggyConnectCarregado);
  assert.equal(await p2, PluggyConnectCarregado);
  assert.equal(head.children.length, 1);
});

test("carregarWidget remove o script e permite nova tentativa após erro ou timeout", async () => {
  const { janela, head } = criarJanelaFalsa();

  const primeira = pluggy.carregarWidget({ janela });
  assert.equal(head.children.length, 1);
  head.children[0].onerror();

  await assert.rejects(primeira, /Não consegui carregar a conexão segura/);
  assert.equal(head.children.length, 0);

  const segunda = pluggy.carregarWidget({ janela });
  assert.notEqual(segunda, primeira);
  assert.equal(head.children.length, 1);
  function PluggyConnectRecarregado() {}
  janela.PluggyConnect = PluggyConnectRecarregado;
  head.children[0].onload();
  assert.equal(await segunda, PluggyConnectRecarregado);

  // Script carregado sem expor a classe global também falha e é removido.
  const { janela: janelaVazia, head: headVazia } = criarJanelaFalsa();
  const semClasse = pluggy.carregarWidget({ janela: janelaVazia });
  headVazia.children[0].onload();
  await assert.rejects(semClasse, /não carregou corretamente/);
  assert.equal(headVazia.children.length, 0);

  // Timeout remove o script pendente.
  const { janela: janelaLenta, head: headLenta } = criarJanelaFalsa();
  await assert.rejects(
    pluggy.carregarWidget({ janela: janelaLenta, tempoLimiteMs: 10 }),
    /demorou para carregar/,
  );
  assert.equal(headLenta.children.length, 0);
});

// =========================================================
// Controlador (fluxo do botão + região)
// =========================================================

test("clique abre o widget com token temporário e sincroniza ao receber item.id", async () => {
  const ambiente = criarAmbienteControlador();

  ambiente.botao.disparar("click");

  await esperarAte(
    () => ambiente.registro.instancias.length === 1,
    "widget instanciado",
  );

  const { opcoes } = ambiente.registro;
  assert.equal(opcoes.connectToken, "connect-token-teste");
  assert.equal(opcoes.includeSandbox, true);
  assert.equal(opcoes.language, "pt");
  assert.equal(opcoes.theme, "light");
  assert.equal(ambiente.registro.iniciado, true);
  assert.equal(ambiente.controlador.obterEstado().tipo, "carregando");
  assert.equal(ambiente.regiao.hidden, false);
  assert.equal(ambiente.botao.disabled, true);
  assert.equal(ambiente.botao.getAttribute("aria-busy"), "true");

  opcoes.onSuccess({ item: { id: ITEM_ID } });

  await esperarAte(
    () =>
      ambiente.controlador.obterEstado().tipo === "sucesso" &&
      !ambiente.controlador.estaOcupado(),
    "estado de sucesso",
  );

  assert.equal(ambiente.chamadasRequisicao.length, 2);
  assert.equal(
    ambiente.chamadasRequisicao[0].caminho,
    "/api/pluggy/connect-token",
  );
  assert.equal(ambiente.chamadasRequisicao[0].config.method, "POST");
  assert.deepEqual(ambiente.chamadasRequisicao[1], {
    caminho: "/api/pluggy/sincronizar",
    config: { method: "POST", body: { itemId: ITEM_ID } },
  });

  assert.equal(ambiente.status.length, 1);
  assert.equal(ambiente.status[0], "Conexão concluída com sucesso!");
  assert.equal(ambiente.finalizacoes.length, 1);
  assert.equal(ambiente.finalizacoes[0].situacao, "pronto");

  const texto = textoDe(ambiente.regiao);
  assert.match(texto, /Conexão com Banco Exemplo concluída/);
  assert.match(texto, /Encontrei 1 conta, 1 cartão e 3 movimentações\./);
  assert.match(texto, /Conta Principal/);
  assert.match(texto, /Conta corrente/);
  assert.match(texto, /Saldo: R\$\s1\.500,50/);
  assert.match(texto, /2 movimentações/);
  assert.match(texto, /Cartão Principal/);
  assert.match(texto, /Cartão de crédito/);
  assert.match(texto, /Fatura atual: R\$\s320,40/);
  assert.match(
    texto,
    /Limite: R\$\s5\.000,00 \(disponível: R\$\s4\.679,60\)/,
  );
  assert.match(texto, /1 movimentação(?!ões)/);

  assert.equal(ambiente.botao.disabled, false);
  assert.equal(ambiente.botao.getAttribute("aria-busy"), null);
  assert.equal(encontrarBotao(ambiente.regiao, "Fechar aviso") !== null, true);

  // onClose depois do sucesso não substitui o resumo.
  opcoes.onClose();
  assert.equal(ambiente.controlador.obterEstado().tipo, "sucesso");

  // Fechar aviso limpa e esconde a região.
  encontrarBotao(ambiente.regiao, "Fechar aviso").disparar("click");
  assert.equal(ambiente.controlador.obterEstado().tipo, "ocioso");
  assert.equal(ambiente.regiao.hidden, true);
  assert.equal(ambiente.regiao.children.length, 0);
});

test("sincronização pendente mostra aviso e Verificar conexão reconsulta o mesmo item", async () => {
  let chamadasSync = 0;
  const ambiente = criarAmbienteControlador({
    requisicao: async (caminho, config = {}) => {
      if (caminho === "/api/pluggy/connect-token") {
        return { accessToken: "token-pendente", includeSandbox: false };
      }

      if (caminho === "/api/pluggy/sincronizar") {
        chamadasSync += 1;
        if (chamadasSync === 1) {
          return {
            situacao: "processando",
            mensagem: "A sincronização ainda está em andamento.",
            item: { id: config.body.itemId },
          };
        }
        return criarResultadoPronto();
      }

      throw new Error(`Rota inesperada: ${caminho}`);
    },
  });

  ambiente.botao.disparar("click");
  await esperarAte(() => ambiente.registro.instancias.length === 1, "widget");
  assert.equal(ambiente.registro.opcoes.includeSandbox, false);

  ambiente.registro.opcoes.onSuccess({ item: { id: ITEM_ID } });

  await esperarAte(
    () => ambiente.controlador.obterEstado().tipo === "atencao",
    "aviso de processamento",
  );

  let texto = textoDe(ambiente.regiao);
  assert.match(texto, /Sincronização em andamento/);
  assert.match(texto, /A sincronização ainda está em andamento\./);
  assert.equal(ambiente.finalizacoes.length, 0);
  assert.equal(ambiente.botao.disabled, false);

  const verificar = encontrarBotao(ambiente.regiao, "Verificar conexão");
  assert.ok(verificar, "deve existir o botão Verificar conexão");
  verificar.disparar("click");

  await esperarAte(
    () =>
      ambiente.controlador.obterEstado().tipo === "sucesso" &&
      !ambiente.controlador.estaOcupado(),
    "sucesso após verificar",
  );

  assert.equal(chamadasSync, 2);
  assert.equal(ambiente.finalizacoes.length, 1);
  assert.match(textoDe(ambiente.regiao), /Conexão com Banco Exemplo concluída/);
});

test("onError com USER_AUTHORIZATION_PENDING vira pendência e permite verificar", async () => {
  let tokenChamado = 0;
  let syncChamado = 0;
  const ambiente = criarAmbienteControlador({
    requisicao: async (caminho) => {
      if (caminho === "/api/pluggy/connect-token") {
        tokenChamado += 1;
        return { accessToken: "token-oauth", includeSandbox: false };
      }

      if (caminho === "/api/pluggy/sincronizar") {
        syncChamado += 1;
        return criarResultadoPronto();
      }

      throw new Error(`Rota inesperada: ${caminho}`);
    },
  });

  ambiente.botao.disparar("click");
  await esperarAte(() => ambiente.registro.instancias.length === 1, "widget");

  ambiente.registro.opcoes.onError({
    message: "Pending authorization",
    code: "USER_AUTHORIZATION_PENDING",
    data: {
      item: {
        id: ITEM_ID,
        executionStatus: "USER_AUTHORIZATION_PENDING",
      },
    },
  });

  assert.equal(ambiente.controlador.obterEstado().tipo, "atencao");
  const texto = textoDe(ambiente.regiao);
  assert.match(texto, /Falta autorizar sua instituição/);
  assert.match(texto, /Falta autorizar o acesso no aplicativo ou site/);
  assert.equal(ambiente.botao.disabled, false);
  assert.equal(syncChamado, 0);

  encontrarBotao(ambiente.regiao, "Verificar conexão").disparar("click");

  await esperarAte(
    () =>
      ambiente.controlador.obterEstado().tipo === "sucesso" &&
      !ambiente.controlador.estaOcupado(),
    "sucesso após autorização",
  );

  assert.equal(tokenChamado, 1);
  assert.equal(syncChamado, 1);
  assert.equal(ambiente.finalizacoes.length, 1);
});

test("onError mapeia erros do widget, oculta retentativa quando definitivo e permite tentar de novo", async () => {
  const ambiente = criarAmbienteControlador();

  ambiente.botao.disparar("click");
  await esperarAte(() => ambiente.registro.instancias.length === 1, "widget 1");

  // Erro definitivo de domínio: sem "Tentar novamente".
  ambiente.registro.opcoes.onError({
    code: "CONNECT_EMBED_ORIGIN_NOT_ALLOWED",
    message: "Embed origin not allowed",
  });

  assert.equal(ambiente.controlador.obterEstado().tipo, "erro");
  assert.equal(ambiente.botao.disabled, false);
  assert.match(textoDe(ambiente.regiao), /domínios autorizados/);
  assert.equal(encontrarBotao(ambiente.regiao, "Tentar novamente"), null);
  assert.ok(encontrarBotao(ambiente.regiao, "Fechar aviso"));

  // Erro de credenciais: mensagem amigável + Tentar novamente.
  ambiente.botao.disparar("click");
  await esperarAte(() => ambiente.registro.instancias.length === 2, "widget 2");

  ambiente.registro.opcoes.onError({
    message: "Login error",
    data: { item: { executionStatus: "INVALID_CREDENTIALS" } },
  });

  const texto = textoDe(ambiente.regiao);
  assert.match(texto, /Não conseguimos entrar na sua instituição/);
  const tentar = encontrarBotao(ambiente.regiao, "Tentar novamente");
  assert.ok(tentar);

  tentar.disparar("click");
  await esperarAte(() => ambiente.registro.instancias.length === 3, "widget 3");
  assert.equal(ambiente.chamadasRequisicao.length, 3);
  assert.equal(ambiente.controlador.obterEstado().tipo, "carregando");
});

test("falha ao obter token mantém o botão utilizável e mostra a mensagem do servidor", async () => {
  const ambiente = criarAmbienteControlador({
    requisicao: async () => {
      const mensagem =
        "A integração com o Pluggy ainda não está configurada no servidor.";
      const erro = new Error(mensagem);
      erro.mensagem = mensagem;
      erro.codigo = "PLUGGY_NAO_CONFIGURADO";
      throw erro;
    },
  });

  ambiente.botao.disparar("click");

  await esperarAte(
    () => ambiente.controlador.obterEstado().tipo === "erro",
    "erro de configuração",
  );

  assert.match(
    textoDe(ambiente.regiao),
    /A integração com o Pluggy ainda não está configurada no servidor\./,
  );
  assert.equal(encontrarBotao(ambiente.regiao, "Tentar novamente"), null);
  assert.equal(ambiente.botao.disabled, false);
  assert.equal(ambiente.botao.getAttribute("aria-busy"), null);
});

test("onClose antes de concluir reabilita o botão e mostra aviso neutro", async () => {
  const ambiente = criarAmbienteControlador();

  ambiente.botao.disparar("click");
  await esperarAte(() => ambiente.registro.instancias.length === 1, "widget");

  ambiente.registro.opcoes.onClose();

  assert.equal(ambiente.controlador.obterEstado().tipo, "atencao");
  const texto = textoDe(ambiente.regiao);
  assert.match(texto, /Conexão não concluída/);
  assert.match(texto, /Você fechou a janela antes de terminar/);
  assert.equal(ambiente.botao.disabled, false);
  assert.equal(ambiente.finalizacoes.length, 0);
});

test("init do widget que rejeita vira erro com retentativa e libera o botão", async () => {
  class PluggyConnectComFalha {
    init() {
      return Promise.reject(new Error("init falhou"));
    }
  }
  const ambiente = criarAmbienteControlador({
    PluggyConnect: PluggyConnectComFalha,
  });

  ambiente.botao.disparar("click");

  await esperarAte(
    () => ambiente.controlador.obterEstado().tipo === "erro",
    "erro no init",
  );

  assert.equal(ambiente.botao.disabled, false);
  assert.equal(ambiente.botao.getAttribute("aria-busy"), null);
  assert.ok(encontrarBotao(ambiente.regiao, "Tentar novamente"));
});

// =========================================================
// Integração nas páginas e restrições do projeto
// =========================================================

test("páginas de contas e cartões incluem botão, região, CSS e script do Pluggy", () => {
  for (const pagina of ["contas", "cartoes"]) {
    const html = fs.readFileSync(
      path.join(raiz, "frontend", `${pagina}.html`),
      "utf8",
    );

    assert.match(html, /id="btnConectarPluggy"/, `${pagina}.html sem botão`);
    assert.match(html, /id="pluggyRegiao"/, `${pagina}.html sem região`);
    assert.match(
      html,
      /<link rel="stylesheet" href="css\/pluggy\.css" \/>/,
      `${pagina}.html sem pluggy.css`,
    );
    assert.ok(
      html.indexOf('src="js/pluggy.js"') > 0 &&
        html.indexOf('src="js/pluggy.js"') <
          html.indexOf(`src="${pagina}.js"`),
      `${pagina}.html deve carregar pluggy.js antes de ${pagina}.js`,
    );
    assert.match(
      html,
      /id="pluggyRegiao"[\s\S]*?aria-live="polite"[\s\S]*?hidden/,
      `${pagina}.html: região deve ser aria-live e começar oculta`,
    );
  }
});

test("dashboard oferece telinha de boas-vindas pós-cadastro com Pluggy ou pular", () => {
  const authScript = fs.readFileSync(
    path.join(raiz, "frontend", "script.js"),
    "utf8",
  );
  const dashboardHtml = fs.readFileSync(
    path.join(raiz, "frontend", "dashboard.html"),
    "utf8",
  );
  const dashboardScript = fs.readFileSync(
    path.join(raiz, "frontend", "dashboard.js"),
    "utf8",
  );

  assert.match(authScript, /leon\.boasVindasPluggy/);
  assert.match(
    authScript,
    /sessionStorage\.setItem\(\s*CHAVE_BOAS_VINDAS,\s*"1"\s*\)/,
  );

  assert.match(dashboardHtml, /id="dialogoBoasVindas"/);
  assert.match(dashboardHtml, /id="btnConectarBoasVindas"/);
  assert.match(dashboardHtml, /id="btnPularBoasVindas"/);
  assert.match(dashboardHtml, /Agora não/);
  assert.match(
    dashboardHtml,
    /<link rel="stylesheet" href="css\/pluggy\.css" \/>/,
  );
  assert.ok(
    dashboardHtml.indexOf('src="js/pluggy.js"') > 0 &&
      dashboardHtml.indexOf('src="js/pluggy.js"') <
        dashboardHtml.indexOf('src="dashboard.js"'),
    "dashboard.html deve carregar pluggy.js antes de dashboard.js",
  );
  assert.match(
    dashboardHtml,
    /id="pluggyBoasVindasRegiao"[\s\S]*?aria-live="polite"[\s\S]*?hidden/,
    "região da telinha deve ser aria-live e começar oculta",
  );
  assert.match(dashboardHtml, /janela oficial do Pluggy/);
  assert.match(dashboardHtml, /Sua senha nunca passa pelo Leon/);
  assert.match(dashboardHtml, /O Leon apenas lê os dados que você autorizar/);

  assert.match(dashboardScript, /leon\.boasVindasPluggy/);
  assert.match(dashboardScript, /sessionStorage\.getItem/);
  assert.match(dashboardScript, /sessionStorage\.removeItem/);
  assert.match(dashboardScript, /MF\.pluggy\.configurar\(/);
  assert.match(dashboardScript, /MF\.abrirDialogo\(dialogo/);
  assert.match(dashboardScript, /MF\.fecharDialogo\(dialogo\)/);
  assert.ok(
    !/\biniciarConexao\s*\(/.test(dashboardScript),
    "a telinha não deve abrir o widget automaticamente",
  );
  const semComentarios = dashboardScript
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  assert.ok(
    !/\b(alert|confirm|prompt)\s*\(/.test(semComentarios),
    "dashboard.js não deve usar alert/confirm/prompt",
  );
});

test("pluggy.js e pluggy.css respeitam as restrições da identidade Leon", () => {
  const script = fs.readFileSync(
    path.join(raiz, "frontend", "js", "pluggy.js"),
    "utf8",
  );
  const css = fs.readFileSync(
    path.join(raiz, "frontend", "css", "pluggy.css"),
    "utf8",
  );
  const svg = fs.readFileSync(
    path.join(raiz, "frontend", "assets", "icones", "conectar.svg"),
    "utf8",
  );

  assert.ok(!script.includes("innerHTML"), "pluggy.js não deve usar innerHTML");
  assert.ok(
    !/\b(alert|confirm|prompt)\s*\(/.test(script),
    "pluggy.js não deve usar alert/confirm/prompt",
  );
  assert.match(
    script,
    /https:\/\/cdn\.pluggy\.ai\/pluggy-connect\/v2\.10\.1\/pluggy-connect\.js/,
  );
  assert.ok(
    !/cdn\.pluggy\.ai\/pluggy-connect\/latest/.test(script),
    "CDN do widget deve ser fixado, não latest",
  );
  assert.ok(
    !/api\.pluggy\.ai\/auth/.test(script),
    "frontend nunca chama /auth diretamente",
  );
  assert.match(svg, /stroke="currentColor"/);
  assert.ok(
    !/#[0-9a-fA-F]{3,8}\b/.test(css),
    "pluggy.css não deve conter cores hard-coded",
  );
  assert.ok(!/\brgba?\(/.test(css), "pluggy.css não deve conter rgba/rgb");
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /url\("\.\.\/assets\/icones\/conectar\.svg"\)/);
});
