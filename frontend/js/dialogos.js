/* =========================================================
   Leon$ — Diálogos acessíveis
   Usa <dialog>.showModal() com fallback por atributo [open].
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

  const estados = new WeakMap();

  const SELETOR_FOCAVEIS = [
    "a[href]",
    "button:not([disabled])",
    'input:not([disabled]):not([type="hidden"])',
    "select:not([disabled])",
    "textarea:not([disabled])",
    '[tabindex]:not([tabindex="-1"])',
  ].join(",");

  function obterDocumento() {
    return raiz.document || (typeof document !== "undefined" ? document : null);
  }

  function focar(elemento) {
    if (elemento && typeof elemento.focus === "function") {
      elemento.focus();
      return true;
    }
    return false;
  }

  function focaveis(dialogo) {
    if (!dialogo || typeof dialogo.querySelectorAll !== "function") {
      return [];
    }

    return Array.from(dialogo.querySelectorAll(SELETOR_FOCAVEIS)).filter(
      (elemento) =>
        !elemento.disabled &&
        !elemento.hidden &&
        (!elemento.getAttribute ||
          elemento.getAttribute("aria-hidden") !== "true"),
    );
  }

  function resolverFoco(dialogo, focoInicial) {
    if (!focoInicial) {
      return null;
    }

    if (typeof focoInicial === "string") {
      return typeof dialogo.querySelector === "function"
        ? dialogo.querySelector(focoInicial)
        : null;
    }

    if (typeof focoInicial.focus === "function") {
      return focoInicial;
    }

    return null;
  }

  function finalizar(dialogo, registro, devolverFoco = true) {
    if (!registro || registro.finalizado) {
      return;
    }

    registro.finalizado = true;
    estados.delete(dialogo);

    dialogo.removeEventListener("keydown", registro.aoTeclar);
    dialogo.removeEventListener("cancel", registro.aoCancelar);
    dialogo.removeEventListener("close", registro.aoFechar);

    if (typeof dialogo.removeAttribute === "function") {
      dialogo.removeAttribute("aria-modal");
    }

    const doc = obterDocumento();
    if (doc && doc.body && doc.body.classList) {
      doc.body.classList.remove("dialogo-aberto");
    }

    if (
      devolverFoco &&
      registro.origem &&
      registro.origem.isConnected !== false
    ) {
      focar(registro.origem);
    }
  }

  /**
   * Abre um <dialog> de forma acessível: foco inicial, armadilha de Tab,
   * Escape fecha e o foco retorna ao elemento de origem.
   * @param {HTMLDialogElement} dialogo
   * @param {{ focoInicial?: string | HTMLElement, origem?: HTMLElement }} [opcoes]
   */
  function abrirDialogo(dialogo, opcoes = {}) {
    if (!dialogo) {
      return;
    }

    if (estados.has(dialogo)) {
      const existente = resolverFoco(dialogo, opcoes.focoInicial);
      focar(existente || focaveis(dialogo)[0] || dialogo);
      return;
    }

    const doc = obterDocumento();
    const origem =
      opcoes.origem || (doc && doc.activeElement ? doc.activeElement : null);

    const registro = { origem, finalizado: false };

    registro.aoTeclar = (evento) => {
      if (evento.key === "Escape") {
        if (typeof evento.preventDefault === "function") {
          evento.preventDefault();
        }
        fecharDialogo(dialogo);
        return;
      }

      if (evento.key !== "Tab") {
        return;
      }

      const lista = focaveis(dialogo);

      if (lista.length === 0) {
        if (typeof evento.preventDefault === "function") {
          evento.preventDefault();
        }
        focar(dialogo);
        return;
      }

      const primeiro = lista[0];
      const ultimo = lista[lista.length - 1];
      const atual = doc && doc.activeElement ? doc.activeElement : null;
      const foraDoDialogo =
        !atual ||
        (typeof dialogo.contains === "function" && !dialogo.contains(atual));

      if (evento.shiftKey) {
        if (atual === primeiro || foraDoDialogo) {
          evento.preventDefault();
          focar(ultimo);
        }
      } else if (atual === ultimo || foraDoDialogo) {
        evento.preventDefault();
        focar(primeiro);
      }
    };

    registro.aoCancelar = (evento) => {
      if (typeof evento.preventDefault === "function") {
        evento.preventDefault();
      }
      fecharDialogo(dialogo);
    };

    registro.aoFechar = () => {
      finalizar(dialogo, registro, true);
    };

    dialogo.addEventListener("keydown", registro.aoTeclar);
    dialogo.addEventListener("cancel", registro.aoCancelar);
    dialogo.addEventListener("close", registro.aoFechar);

    estados.set(dialogo, registro);

    if (typeof dialogo.showModal === "function") {
      try {
        dialogo.showModal();
      } catch (erro) {
        if (typeof dialogo.setAttribute === "function") {
          dialogo.setAttribute("open", "");
        }
        if (dialogo.classList) {
          dialogo.classList.add("dialogo-aberto");
        }
      }
    } else {
      if (typeof dialogo.setAttribute === "function") {
        dialogo.setAttribute("open", "");
      }
      if (dialogo.classList) {
        dialogo.classList.add("dialogo-aberto");
      }
    }

    if (typeof dialogo.setAttribute === "function") {
      dialogo.setAttribute("aria-modal", "true");
    }

    if (doc && doc.body && doc.body.classList) {
      doc.body.classList.add("dialogo-aberto");
    }

    const alvo =
      resolverFoco(dialogo, opcoes.focoInicial) ||
      focaveis(dialogo)[0] ||
      dialogo;

    if (!alvo.hasAttribute && typeof dialogo.setAttribute === "function") {
      dialogo.setAttribute("tabindex", "-1");
    }

    focar(alvo);
  }

  /**
   * Fecha o diálogo aberto e devolve o foco ao elemento de origem.
   * @param {HTMLDialogElement} dialogo
   */
  function fecharDialogo(dialogo) {
    if (!dialogo) {
      return;
    }

    const registro = estados.get(dialogo);

    if (typeof dialogo.close === "function" && dialogo.open) {
      dialogo.close();
    } else if (typeof dialogo.close === "function" && registro) {
      try {
        dialogo.close();
      } catch (erro) {
        // Diálogo já estava fechado.
      }
    } else {
      if (typeof dialogo.removeAttribute === "function") {
        dialogo.removeAttribute("open");
      }
      if (dialogo.classList) {
        dialogo.classList.remove("dialogo-aberto");
      }
    }

    if (registro) {
      finalizar(dialogo, registro, true);
    }
  }

  function escapar(valor) {
    if (raiz.MF && typeof raiz.MF.escaparHTML === "function") {
      return raiz.MF.escaparHTML(valor);
    }

    const mapa = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return String(valor ?? "").replace(
      /[&<>"']/g,
      (caractere) => mapa[caractere],
    );
  }

  let contadorDialogos = 0;

  /**
   * Abre uma confirmação acessível e resolve true (confirmar) ou false (cancelar).
   * @param {{ titulo?: string, descricao?: string, rotuloConfirmar?: string, rotuloCancelar?: string }} [opcoes]
   * @returns {Promise<boolean>}
   */
  function confirmarAcao(opcoes = {}) {
    const {
      titulo = "Confirmar ação",
      descricao = "",
      rotuloConfirmar = "Confirmar",
      rotuloCancelar = "Cancelar",
    } = opcoes;

    const doc = obterDocumento();

    if (!doc || typeof doc.createElement !== "function") {
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      contadorDialogos += 1;
      const idTitulo = `dialogo-confirmacao-titulo-${contadorDialogos}`;
      const idDescricao = `dialogo-confirmacao-descricao-${contadorDialogos}`;

      const dialogo = doc.createElement("dialog");
      dialogo.className = "dialogo dialogo-confirmacao";
      dialogo.setAttribute("aria-labelledby", idTitulo);
      if (descricao) {
        dialogo.setAttribute("aria-describedby", idDescricao);
      }

      dialogo.innerHTML =
        `<div class="dialogo-conteudo">` +
        `<h2 class="dialogo-titulo" id="${idTitulo}">${escapar(titulo)}</h2>` +
        (descricao
          ? `<p class="dialogo-descricao" id="${idDescricao}">${escapar(descricao)}</p>`
          : "") +
        `<div class="dialogo-acoes">` +
        `<button type="button" class="btn btn-secundario" data-acao="cancelar">${escapar(rotuloCancelar)}</button>` +
        `<button type="button" class="btn btn-perigo" data-acao="confirmar">${escapar(rotuloConfirmar)}</button>` +
        `</div>` +
        `</div>`;

      let resolvido = false;

      function concluir(valor) {
        if (resolvido) {
          return;
        }
        resolvido = true;
        resolve(valor);
        fecharDialogo(dialogo);
        if (typeof raiz.setTimeout === "function") {
          raiz.setTimeout(() => {
            if (typeof dialogo.remove === "function") {
              dialogo.remove();
            }
          }, 0);
        } else if (typeof dialogo.remove === "function") {
          dialogo.remove();
        }
      }

      dialogo.addEventListener("click", (evento) => {
        if (evento.target === dialogo) {
          concluir(false);
          return;
        }

        const botao =
          evento.target &&
          typeof evento.target.closest === "function" &&
          evento.target.closest("[data-acao]");

        if (!botao) {
          return;
        }

        if (botao.getAttribute("data-acao") === "confirmar") {
          concluir(true);
        } else {
          concluir(false);
        }
      });

      dialogo.addEventListener("close", () => {
        if (!resolvido) {
          resolvido = true;
          resolve(false);
          if (typeof dialogo.remove === "function") {
            dialogo.remove();
          }
        }
      });

      dialogo.addEventListener("keydown", (evento) => {
        if (evento.key === "Escape" && !resolvido) {
          concluir(false);
        }
      });

      dialogo.addEventListener("cancel", () => {
        if (!resolvido) {
          concluir(false);
        }
      });

      if (doc.body && typeof doc.body.appendChild === "function") {
        doc.body.appendChild(dialogo);
      }

      abrirDialogo(dialogo, {
        focoInicial: '[data-acao="cancelar"]',
      });
    });
  }

  const api = { abrirDialogo, fecharDialogo, confirmarAcao };
  api.dialogos = api;
  return api;
});
