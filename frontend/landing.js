/* =========================================================
   Leon$ — Landing page
   Menu mobile acessível: abre/fecha com aria-expanded, fecha
   com Escape e ao escolher um destino.
   ========================================================= */

(function () {
  "use strict";

  const botao = document.getElementById("btnMenuLanding");
  const menu = document.getElementById("menuLanding");

  if (!botao || !menu) {
    return;
  }

  function aberto() {
    return botao.getAttribute("aria-expanded") === "true";
  }

  function abrir() {
    menu.classList.add("aberto");
    botao.setAttribute("aria-expanded", "true");
    botao.setAttribute("aria-label", "Fechar menu de navegação");
  }

  function fechar(devolverFoco) {
    menu.classList.remove("aberto");
    botao.setAttribute("aria-expanded", "false");
    botao.setAttribute("aria-label", "Abrir menu de navegação");

    if (devolverFoco) {
      botao.focus();
    }
  }

  botao.addEventListener("click", () => {
    if (aberto()) {
      fechar(true);
    } else {
      abrir();
    }
  });

  menu.addEventListener("click", (evento) => {
    const link = evento.target.closest && evento.target.closest("a");

    if (link && aberto()) {
      fechar(false);
    }
  });

  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape" && aberto()) {
      fechar(true);
    }
  });

  const consultaDesktop =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 861px)")
      : null;

  if (consultaDesktop && typeof consultaDesktop.addEventListener === "function") {
    consultaDesktop.addEventListener("change", (evento) => {
      if (evento.matches && aberto()) {
        fechar(false);
      }
    });
  }
})();
