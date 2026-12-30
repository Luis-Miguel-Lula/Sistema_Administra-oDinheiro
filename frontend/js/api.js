/* =========================================================
   Leon$ — Cliente HTTP padronizado
   - Sempre envia credenciais same-origin.
   - Em 401, redireciona para a tela de login ("/entrar.html") e lança ErroApi.
   - Lança ErroApi com a mensagem de erro devolvida pela API.
   Exposto em globalThis.MF no navegador e module.exports no Node.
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

  class ErroApi extends Error {
    constructor(mensagem, status, dados) {
      super(mensagem);
      this.name = "ErroApi";
      this.mensagem = mensagem;
      this.status = status;
      this.dados = dados ?? null;
    }
  }

  function estaNaTelaDeLogin() {
    const janela = raiz.window || raiz;
    const caminho =
      janela && janela.location && typeof janela.location.pathname === "string"
        ? janela.location.pathname
        : "";

    return caminho.endsWith("/entrar.html");
  }

  function redirecionarParaLogin() {
    const janela = raiz.window || raiz;

    if (janela && janela.location && typeof janela.location.replace === "function") {
      janela.location.replace("/entrar.html");
    }
  }

  function estaNaTelaDeTermos() {
    const janela = raiz.window || raiz;
    const caminho =
      janela && janela.location && typeof janela.location.pathname === "string"
        ? janela.location.pathname
        : "";

    return caminho.endsWith("/aceitar-termos.html");
  }

  function redirecionarParaTermos() {
    const janela = raiz.window || raiz;

    if (
      janela &&
      janela.location &&
      typeof janela.location.replace === "function" &&
      !estaNaTelaDeTermos()
    ) {
      janela.location.replace("/aceitar-termos.html");
    }
  }

  function estaNaTelaDeVerificacaoEmail() {
    const janela = raiz.window || raiz;
    const caminho =
      janela && janela.location && typeof janela.location.pathname === "string"
        ? janela.location.pathname
        : "";

    return caminho.endsWith("/verificar-email.html");
  }

  function redirecionarParaVerificacaoEmail() {
    const janela = raiz.window || raiz;

    if (
      janela &&
      janela.location &&
      typeof janela.location.replace === "function" &&
      !estaNaTelaDeVerificacaoEmail()
    ) {
      janela.location.replace("/verificar-email.html");
    }
  }

  // Rotas de reautenticação usam 401 para senha/código incorretos; nelas o
  // 401 não significa sessão expirada e deve chegar como erro ao formulário.
  function ehRotaReautenticacao(caminho) {
    const caminhoTexto = String(caminho || "").split("?")[0];

    return (
      caminhoTexto.endsWith("/api/auth/2fa/desativar") ||
      caminhoTexto.endsWith("/api/auth/conta") ||
      caminhoTexto.endsWith("/api/auth/exportar")
    );
  }

  function possuiCabecalho(cabecalhos, nome) {
    const procurado = nome.toLowerCase();
    return Object.keys(cabecalhos).some(
      (chave) => chave.toLowerCase() === procurado,
    );
  }

  function ehCorpoBinario(corpo) {
    if (corpo === null || corpo === undefined) {
      return false;
    }

    if (typeof ArrayBuffer !== "undefined") {
      if (corpo instanceof ArrayBuffer) {
        return true;
      }
      if (
        typeof ArrayBuffer.isView === "function" &&
        ArrayBuffer.isView(corpo)
      ) {
        return true;
      }
    }

    return typeof Blob !== "undefined" && corpo instanceof Blob;
  }

  /**
   * Executa uma requisição à API do Leon$.
   * @param {string} caminho
   * @param {RequestInit & { body?: unknown }} [opcoes]
   * @returns {Promise<unknown>}
   */
  async function requisicao(caminho, opcoes = {}) {
    const { method = "GET", headers = {}, body, ...restante } = opcoes;

    const ehFormData =
      typeof FormData !== "undefined" && body instanceof FormData;
    const corpoBinario = ehCorpoBinario(body);
    const cabecalhos = { ...headers };
    let corpoFinal = body;

    if (corpoBinario) {
      if (!possuiCabecalho(cabecalhos, "content-type")) {
        const tipoBlob =
          typeof Blob !== "undefined" && body instanceof Blob ? body.type : "";
        cabecalhos["Content-Type"] = tipoBlob || "application/octet-stream";
      }
    } else if (
      body !== undefined &&
      body !== null &&
      !ehFormData &&
      typeof body !== "string"
    ) {
      corpoFinal = JSON.stringify(body);
      if (!possuiCabecalho(cabecalhos, "content-type")) {
        cabecalhos["Content-Type"] = "application/json";
      }
    }

    const opcoesFetch = {
      credentials: "same-origin",
      method,
      headers: cabecalhos,
      ...restante,
    };

    if (corpoFinal !== undefined && corpoFinal !== null) {
      opcoesFetch.body = corpoFinal;
    }

    let resposta;
    try {
      if (typeof raiz.fetch === "function") {
        resposta = await raiz.fetch.call(raiz, caminho, opcoesFetch);
      } else {
        resposta = await fetch(caminho, opcoesFetch);
      }
    } catch (erro) {
      throw new ErroApi(
        "Não foi possível conectar ao servidor. Verifique sua internet.",
        0,
        null,
      );
    }

    // 401 fora da tela de login = sessão expirada: volta para entrar.
    // Na própria tela de login, o 401 é credencial inválida e segue para
    // a leitura normal da mensagem devolvida pela API.
    if (
      resposta.status === 401 &&
      !estaNaTelaDeLogin() &&
      !ehRotaReautenticacao(caminho)
    ) {
      redirecionarParaLogin();
      throw new ErroApi(
        "Sua sessão expirou. Entre novamente para continuar.",
        401,
        null,
      );
    }

    let dados = null;
    const cabecalhoTipo =
      resposta.headers && typeof resposta.headers.get === "function"
        ? resposta.headers.get("content-type") || ""
        : "";

    if (
      resposta.status !== 204 &&
      (cabecalhoTipo.includes("application/json") || cabecalhoTipo === "")
    ) {
      try {
        dados = await resposta.json();
      } catch (erro) {
        dados = null;
      }
    }

    if (!resposta.ok) {
      if (
        resposta.status === 403 &&
        dados &&
        typeof dados === "object" &&
        dados.codigo === "TERMOS_PENDENTES"
      ) {
        redirecionarParaTermos();
      } else if (
        resposta.status === 403 &&
        dados &&
        typeof dados === "object" &&
        dados.codigo === "EMAIL_NAO_VERIFICADO"
      ) {
        redirecionarParaVerificacaoEmail();
      }

      const mensagemApi =
        dados && typeof dados === "object"
          ? dados.erro || dados.mensagem
          : null;
      const mensagem =
        typeof mensagemApi === "string" && mensagemApi.trim()
          ? mensagemApi
          : "Não foi possível concluir a operação.";
      throw new ErroApi(mensagem, resposta.status, dados);
    }

    return dados;
  }

  return { requisicao, ErroApi };
});
