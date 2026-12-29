const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { abrirDialogo, fecharDialogo } = require("../frontend/js/dialogos.js");
const {
  estadoVazio,
  estadoErro,
  skeleton,
  tratarEventoClique,
} = require("../frontend/js/estados.js");

const raiz = path.join(__dirname, "..");

function criarFakeDialogo() {
  const listeners = {};
  const atributos = {};

  function criarCampo(nome) {
    return {
      nome,
      disabled: false,
      hidden: false,
      focus() {
        global.document.activeElement = this;
      },
    };
  }

  const campos = [criarCampo("nome"), criarCampo("valor"), criarCampo("salvar")];

  const dialogo = {
    open: false,
    chamouShowModal: false,
    classList: { add() {}, remove() {} },
    addEventListener(tipo, fn) {
      (listeners[tipo] = listeners[tipo] || []).push(fn);
    },
    removeEventListener(tipo, fn) {
      listeners[tipo] = (listeners[tipo] || []).filter((f) => f !== fn);
    },
    showModal() {
      this.chamouShowModal = true;
      this.open = true;
    },
    close() {
      this.open = false;
      for (const fn of [...(listeners.close || [])]) {
        fn({ type: "close" });
      }
    },
    querySelector(seletor) {
      if (seletor === "#nome") return campos[0];
      if (seletor === "#valor") return campos[1];
      return null;
    },
    querySelectorAll() {
      return campos;
    },
    setAttribute(chave, valor) {
      atributos[chave] = valor;
    },
    removeAttribute(chave) {
      delete atributos[chave];
    },
    getAttribute(chave) {
      return atributos[chave];
    },
    contains(el) {
      return campos.includes(el) || el === this;
    },
    focus() {
      global.document.activeElement = this;
    },
  };

  return { dialogo, campos, listeners, atributos };
}

function comDocumentoFalso(fn) {
  const documentOriginal = global.document;
  global.document = {
    activeElement: null,
    body: { classList: { add() {}, remove() {} } },
  };

  try {
    return fn();
  } finally {
    global.document = documentOriginal;
  }
}

test("abrirDialogo usa showModal, move o foco inicial e prende o Tab dentro do diálogo", () => {
  comDocumentoFalso(() => {
    const { dialogo, campos, listeners, atributos } = criarFakeDialogo();
    const origem = { focus() {} };
    global.document.activeElement = origem;

    abrirDialogo(dialogo, { focoInicial: "#nome" });

    assert.equal(dialogo.open, true);
    assert.equal(dialogo.chamouShowModal, true);
    assert.equal(global.document.activeElement, campos[0]);
    assert.equal(atributos["aria-modal"], "true");

    let preventDefaultChamado = false;
    global.document.activeElement = campos[2];
    const teclado = listeners.keydown[0];
    teclado({
      key: "Tab",
      shiftKey: false,
      preventDefault() {
        preventDefaultChamado = true;
      },
    });
    assert.equal(preventDefaultChamado, true);
    assert.equal(global.document.activeElement, campos[0], "Tab no último campo volta ao primeiro");

    global.document.activeElement = campos[0];
    teclado({
      key: "Tab",
      shiftKey: true,
      preventDefault() {},
    });
    assert.equal(global.document.activeElement, campos[2], "Shift+Tab no primeiro campo vai ao último");
  });
});

test("Escape fecha o diálogo e devolve o foco ao botão de origem", () => {
  comDocumentoFalso(() => {
    const { dialogo, listeners } = criarFakeDialogo();
    const origem = { recebeuFoco: false, focus() { this.recebeuFoco = true; } };
    global.document.activeElement = origem;

    abrirDialogo(dialogo, { focoInicial: "#nome" });
    let preventDefaultChamado = false;
    listeners.keydown[0]({
      key: "Escape",
      preventDefault() {
        preventDefaultChamado = true;
      },
    });

    assert.equal(preventDefaultChamado, true);
    assert.equal(dialogo.open, false);
    assert.equal(origem.recebeuFoco, true);
    assert.equal(dialogo.getAttribute("aria-modal"), undefined);
  });
});

test("evento cancel do diálogo nativo fecha e restaura o foco", () => {
  comDocumentoFalso(() => {
    const { dialogo, listeners } = criarFakeDialogo();
    const origem = { foco: 0, focus() { this.foco += 1; } };
    global.document.activeElement = origem;

    abrirDialogo(dialogo);
    listeners.cancel[0]({ preventDefault() {} });

    assert.equal(dialogo.open, false);
    assert.equal(origem.foco, 1);
  });
});

test("fecharDialogo sem diálogo aberto não lança erro", () => {
  const { dialogo } = criarFakeDialogo();
  assert.doesNotThrow(() => fecharDialogo(dialogo));
  assert.doesNotThrow(() => abrirDialogo(null));
});

test("estadoErro usa o tom de voz do Leon$ e dispara o callback de tentar novamente", () => {
  let tentativas = 0;
  const html = estadoErro({
    aoTentarNovamente() {
      tentativas += 1;
    },
  });

  assert.ok(html.includes("Não consegui carregar seus dados agora."));
  assert.ok(html.includes("Tentar novamente"));
  assert.ok(html.includes("assets/mascote/leon-erro.svg"));
  assert.ok(html.includes('role="alert"'));
  assert.ok(html.includes('alt=""'));

  const token = html.match(/data-estado-acao="([^"]+)"/);
  assert.ok(token, "botão deve ter token de ação");

  const tratado = tratarEventoClique({
    target: {
      closest(seletor) {
        if (seletor !== "[data-estado-acao]") return null;
        return {
          getAttribute(nome) {
            return nome === "data-estado-acao" ? token[1] : null;
          },
        };
      },
    },
  });

  assert.equal(tratado, true);
  assert.equal(tentativas, 1);
});

test("estadoVazio renderiza ilustração, textos escapados e ação opcional", () => {
  const html = estadoVazio({
    titulo: "Seu caderno está <em>em branco</em>.",
    descricao: "Adicione sua primeira conta.",
    acao: { rotulo: "Nova conta", href: "contas.html" },
  });

  assert.ok(html.includes("assets/mascote/leon-vazio.svg"));
  assert.ok(html.includes("Seu caderno está &lt;em&gt;em branco&lt;/em&gt;."));
  assert.ok(html.includes('href="contas.html"'));
  assert.ok(html.includes("Nova conta"));
  assert.ok(html.includes('aria-hidden="true"'));

  const semAcao = estadoVazio({});
  assert.ok(!semAcao.includes("<a "));
  assert.ok(!semAcao.includes("<button"));
});

test("skeleton gera linhas acessíveis com rótulo para leitor de tela", () => {
  const html = skeleton({ linhas: 4, rotulo: "Carregando contas" });

  assert.equal((html.match(/class="skeleton skeleton-linha"/g) || []).length, 4);
  assert.ok(html.includes('role="status"'));
  assert.ok(html.includes("Carregando contas"));
  assert.ok(html.includes("sr-only"));
});

test("components.css define componentes pedidos com os tokens da marca", () => {
  const css = fs.readFileSync(
    path.join(raiz, "frontend", "css", "components.css"),
    "utf8",
  );

  for (const seletor of [
    ".btn-primario",
    ".btn-secundario",
    ".btn-perigo",
    ".campo",
    ".tabela",
    ".badge",
    ".skeleton",
    ".estado-vazio",
    ".estado-erro",
    "dialog",
  ]) {
    assert.ok(css.includes(seletor), `seletor ausente: ${seletor}`);
  }

  assert.match(css, /\.btn-primario\s*\{[^}]*background:\s*var\(--cor-tigre\)/s);
  assert.match(css, /\.btn-primario\s*\{[^}]*color:\s*var\(--cor-carvao\)/s);
  assert.match(css, /\.campo input[\s\S]*?\{[^}]*border-radius:\s*var\(--raio-controle\)/);
  assert.match(css, /\.estado-erro\s*\{/);
  assert.match(css, /border-radius:\s*var\(--raio-dialogo\)/);
});
