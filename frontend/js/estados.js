/* =========================================================
   Leon$ — Estados de interface (vazio, erro, carregamento)
   Retornam HTML seguro (textos escapados) e usam as ilustrações
   oficiais do Leon$. Ações são registradas por delegação de clique.
   ========================================================= */

(function (raiz, fabrica) {
  const api = fabrica(raiz);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    raiz.MF = raiz.MF || {};
    Object.assign(raiz.MF, api);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (raiz) {
  "use strict";

  const acoes = new Map();
  let contador = 0;
  let delegacaoInstalada = false;

  function escapar(valor) {
    if (raiz.MF && typeof raiz.MF.escaparHTML === "function") {
      return raiz.MF.escaparHTML(valor);
    }

    if (valor === null || valor === undefined) {
      return "";
    }

    const mapa = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return String(valor).replace(
      /[&<>"']/g,
      (caractere) => mapa[caractere],
    );
  }

  /**
   * Trata cliques em botões com [data-estado-acao].
   * @param {{ target?: any }} evento
   * @returns {boolean}
   */
  function tratarEventoClique(evento) {
    const alvo =
      evento &&
      evento.target &&
      typeof evento.target.closest === "function"
        ? evento.target.closest("[data-estado-acao]")
        : null;

    if (!alvo) {
      return false;
    }

    const token =
      typeof alvo.getAttribute === "function"
        ? alvo.getAttribute("data-estado-acao")
        : alvo.dataset && alvo.dataset.estadoAcao;

    if (!token || !acoes.has(token)) {
      return false;
    }

    const acao = acoes.get(token);
    acao(evento);
    return true;
  }

  function instalarDelegacao() {
    if (delegacaoInstalada) {
      return;
    }

    const doc = raiz.document;
    if (!doc || typeof doc.addEventListener !== "function") {
      return;
    }

    delegacaoInstalada = true;
    doc.addEventListener("click", tratarEventoClique);
  }

  function registrarAcao(funcao) {
    contador += 1;
    const token = `estado-acao-${contador}`;
    acoes.set(token, funcao);
    instalarDelegacao();
    return token;
  }

  function montarIlustracao(caminho, classe = "estado-ilustracao") {
    return (
      `<img class="${classe}" src="${escapar(caminho)}" alt="" ` +
      `aria-hidden="true" width="140" height="197">`
    );
  }

  /**
   * Estado vazio com o mascote Leon$.
   * @param {{ titulo?: string, descricao?: string, ilustracao?: string, acao?: { rotulo: string, href?: string, aoClicar?: Function } }} [opcoes]
   * @returns {string}
   */
  function estadoVazio(opcoes = {}) {
    const {
      titulo = "Nada por aqui ainda.",
      descricao = "Quando você adicionar seus primeiros registros, eles aparecem aqui.",
      ilustracao = "assets/mascote/leon-vazio.svg",
      acao = null,
    } = opcoes;

    let acaoHtml = "";

    if (acao && acao.rotulo) {
      if (acao.href) {
        acaoHtml =
          `<div class="estado-acoes">` +
          `<a class="btn btn-primario" href="${escapar(acao.href)}">${escapar(acao.rotulo)}</a>` +
          `</div>`;
      } else if (typeof acao.aoClicar === "function") {
        const token = registrarAcao(acao.aoClicar);
        acaoHtml =
          `<div class="estado-acoes">` +
          `<button type="button" class="btn btn-primario" data-estado-acao="${token}">${escapar(acao.rotulo)}</button>` +
          `</div>`;
      }
    }

    return (
      `<div class="estado estado-vazio">` +
      montarIlustracao(ilustracao) +
      `<h3 class="estado-titulo">${escapar(titulo)}</h3>` +
      `<p class="estado-descricao">${escapar(descricao)}</p>` +
      acaoHtml +
      `</div>`
    );
  }

  /**
   * Estado de erro recuperável no tom de voz do Leon$.
   * @param {{ titulo?: string, descricao?: string, rotulo?: string, ilustracao?: string, aoTentarNovamente?: Function }} [opcoes]
   * @returns {string}
   */
  function estadoErro(opcoes = {}) {
    const {
      titulo = "Não consegui carregar seus dados agora.",
      descricao = "Confira sua conexão e tente novamente em instantes.",
      rotulo = "Tentar novamente",
      ilustracao = "assets/mascote/leon-erro.svg",
      aoTentarNovamente = null,
    } = opcoes;

    let atributoAcao = "";

    if (typeof aoTentarNovamente === "function") {
      const token = registrarAcao(aoTentarNovamente);
      atributoAcao = ` data-estado-acao="${token}"`;
    }

    return (
      `<div class="estado estado-erro" role="alert">` +
      montarIlustracao(ilustracao, "estado-ilustracao estado-ilustracao-erro") +
      `<h3 class="estado-titulo">${escapar(titulo)}</h3>` +
      `<p class="estado-descricao">${escapar(descricao)}</p>` +
      `<div class="estado-acoes">` +
      `<button type="button" class="btn btn-primario"${atributoAcao}>${escapar(rotulo)}</button>` +
      `</div>` +
      `</div>`
    );
  }

  /**
   * Bloco de carregamento (skeleton) com rótulo para leitor de tela.
   * @param {{ linhas?: number, rotulo?: string }} [opcoes]
   * @returns {string}
   */
  function skeleton(opcoes = {}) {
    const { linhas = 3, rotulo = "Carregando..." } = opcoes;
    const total = Math.max(1, Number(linhas) || 1);

    let linhasHtml = "";
    for (let i = 0; i < total; i += 1) {
      linhasHtml += '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';
    }

    return (
      `<div class="skeleton-grupo" role="status" aria-live="polite">` +
      `<span class="sr-only">${escapar(rotulo)}</span>` +
      linhasHtml +
      `</div>`
    );
  }

  const api = {
    estadoVazio,
    estadoErro,
    skeleton,
    tratarEventoClique,
  };
  api.estados = api;
  return api;
});
