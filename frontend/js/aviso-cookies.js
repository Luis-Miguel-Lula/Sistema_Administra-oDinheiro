/* =========================================================
   Leon$ — Aviso de cookies
   Barra informativa, não modal. Só usa cookie essencial de sessão;
   a preferência de dispensa fica em localStorage sem dados pessoais.
   ========================================================= */

(function () {
  "use strict";

  if (typeof document === "undefined" || typeof window === "undefined") {
    return;
  }

  var CHAVE = "leon_aviso_cookies";
  var VALOR = "aceito";

  function jaAceito() {
    try {
      return window.localStorage.getItem(CHAVE) === VALOR;
    } catch (erro) {
      return false;
    }
  }

  function marcarAceito() {
    try {
      window.localStorage.setItem(CHAVE, VALOR);
    } catch (erro) {
      // Sem armazenamento local o aviso volta a aparecer na próxima visita.
    }
  }

  function montarAviso() {
    if (document.querySelector("[data-aviso-cookies]") || jaAceito()) {
      return;
    }

    var aviso = document.createElement("div");
    aviso.className = "aviso-cookies";
    aviso.setAttribute("role", "region");
    aviso.setAttribute("aria-label", "Aviso de cookies");
    aviso.setAttribute("data-aviso-cookies", "");

    var texto = document.createElement("p");
    texto.className = "aviso-cookies-texto";
    texto.appendChild(
      document.createTextNode(
        "Usamos apenas um cookie essencial de sessão para manter você conectado. Não usamos cookies de publicidade, análise ou rastreamento. ",
      ),
    );

    var link = document.createElement("a");
    link.href = "cookies.html";
    link.textContent = "Saiba mais";
    texto.appendChild(link);
    texto.appendChild(document.createTextNode("."));

    var botao = document.createElement("button");
    botao.type = "button";
    botao.className = "aviso-cookies-botao";
    botao.textContent = "Entendi";
    botao.addEventListener("click", function () {
      marcarAceito();
      if (aviso.parentNode) {
        aviso.parentNode.removeChild(aviso);
      }
    });

    aviso.appendChild(texto);
    aviso.appendChild(botao);
    document.body.appendChild(aviso);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", montarAviso, { once: true });
  } else {
    montarAviso();
  }
})();
