/* =========================================================
   Leon$ — Shell único (sidebar, topo e menu mobile)
   Exposto em globalThis.MF no navegador e module.exports no Node.
   ========================================================= */

(function (raiz, fabrica) {
  const shell = fabrica(raiz);

  if (typeof module === "object" && module.exports) {
    module.exports = shell;
  } else {
    raiz.MF = raiz.MF || {};
    Object.assign(raiz.MF, shell);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (raiz) {
  "use strict";

  const NAVEGACAO = [
    { id: "dashboard", href: "dashboard.html", rotulo: "Dashboard", icone: "inicio" },
    { id: "contas", href: "contas.html", rotulo: "Minhas contas", icone: "contas" },
    { id: "movimentacoes", href: "movimentacoes.html", rotulo: "Movimentações", icone: "movimentacoes" },
    { id: "cartoes", href: "cartoes.html", rotulo: "Cartões", icone: "cartoes" },
    { id: "assinaturas", href: "assinaturas.html", rotulo: "Assinaturas", icone: "assinaturas" },
    { id: "investimentos", href: "investimentos.html", rotulo: "Investimentos", icone: "investimentos" },
    { id: "noticias", href: "noticias.html", rotulo: "Notícias do Mercado", icone: "noticias" },
    { id: "relatorios", href: "relatorios.html", rotulo: "Relatórios", icone: "relatorios" },
    { id: "metas", href: "metas.html", rotulo: "Metas financeiras", icone: "metas" },
    { id: "conta", href: "conta.html", rotulo: "Minha conta", icone: "conta" },
  ];

  const ICONES = {
    inicio: '<path d="M6 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1Z"/><path d="M5 17.5A2 2 0 0 1 7 16h12"/><path d="M9 4v6l2-1.5L13 10V4"/>',
    contas: '<path d="M4 7a2 2 0 0 1 2-2h11v3"/><path d="M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2Z"/><circle cx="16" cy="14.5" r="1.2" fill="currentColor" stroke="none"/>',
    movimentacoes: '<path d="M4 8h15"/><path d="m15 4 4 4-4 4"/><path d="M20 16H5"/><path d="m9 12-4 4 4 4"/>',
    cartoes: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M3 10h18"/><path d="M7 15h4"/>',
    assinaturas: '<path d="M20 11a8 8 0 1 0-2.5 6"/><path d="M20 4v5h-5"/><path d="M12 8v4.5l3 2"/>',
    investimentos: '<path d="M12 21V11"/><path d="M12 11c0-4.5-3.5-7-8-7 0 4.5 2.5 8 8 8"/><path d="M12 11c0-4 3.5-6.5 8-6.5 0 4.5-3 7.5-8 7.5"/><path d="M8 21h8"/>',
    noticias: '<path d="M5 5h11a2 2 0 0 1 2 2v12H6a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1Z"/><path d="M18 9h1a1 1 0 0 1 1 1v8a2 2 0 0 1-2 2"/><path d="M7 9h9"/><path d="M7 13h9"/><path d="M7 16.5h5"/>',
    relatorios: '<path d="M4 20V5"/><path d="M4 20h16"/><path d="M8.5 16.5V12"/><path d="M13 16.5V8"/><path d="M17.5 16.5v-6"/>',
    metas: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
    sair: '<path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4"/><path d="M15 8l4 4-4 4"/><path d="M19 12H9"/>',
    conta: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7"/>',
    menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
  };

  const MAPA_ESCAPE = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  function escapar(valor) {
    if (valor === null || valor === undefined) {
      return "";
    }

    return String(valor).replace(
      /[&<>"']/g,
      (caractere) => MAPA_ESCAPE[caractere],
    );
  }

  function icone(nome, classe) {
    const conteudo = ICONES[nome] || "";
    const classeCss = classe ? ` class="${classe}"` : "";

    return (
      `<svg${classeCss} viewBox="0 0 24 24" width="20" height="20" fill="none" ` +
      `stroke="currentColor" stroke-width="2" stroke-linecap="round" ` +
      `stroke-linejoin="round" aria-hidden="true" focusable="false">${conteudo}</svg>`
    );
  }

  function montarNavegacao(paginaAtiva) {
    const itens = NAVEGACAO.map((item) => {
      const ativo = item.id === paginaAtiva;
      const atual = ativo ? ' aria-current="page"' : "";
      const classe = ativo ? "shell-nav-link shell-nav-link-ativo" : "shell-nav-link";

      return (
        `<a class="${classe}" href="${item.href}"${atual}>` +
        `<span class="shell-nav-icone" aria-hidden="true">${icone(item.icone)}</span>` +
        `<span class="shell-nav-rotulo">${escapar(item.rotulo)}</span>` +
        `</a>`
      );
    });

    return itens.join("");
  }

  function montarUsuario(usuario) {
    if (!usuario) {
      return "";
    }

    return (
      `<div class="usuario shell-usuario">` +
      `<div class="usuario-informacao">` +
      `<strong id="nomeUsuario">Minha conta</strong>` +
      `<span>Finanças pessoais</span>` +
      `</div>` +
      `<div class="avatar" id="avatarUsuario" aria-hidden="true">L</div>` +
      `</div>`
    );
  }

  /**
   * Monta o HTML do shell (sidebar + topo) para a página informada.
   * @param {{ pagina?: string, titulo?: string, subtitulo?: string, usuario?: boolean }} opcoes
   * @returns {string}
   */
  function montarShell(opcoes = {}) {
    const {
      pagina = "",
      titulo = "Leon$",
      subtitulo = "",
      usuario = false,
    } = opcoes;

    const subtituloHtml = subtitulo
      ? `<p class="shell-topo-subtitulo">${escapar(subtitulo)}</p>`
      : "";

    return (
      `<aside class="shell-sidebar" aria-label="Navegação lateral">` +
      `<div class="shell-marca">` +
      `<img class="shell-marca-simbolo" src="assets/mascote/leon-logo.svg" alt="" width="40" height="40">` +
      `<div class="shell-marca-texto">` +
      `<img class="shell-marca-wordmark" src="assets/logo/leon-wordmark-claro.svg" alt="Leon$" width="104" height="38">` +
      `<span class="shell-marca-descritor">Finanças pessoais</span>` +
      `</div>` +
      `</div>` +
      `<p class="shell-nav-titulo">Menu principal</p>` +
      `<nav id="menuPrincipal" aria-label="Menu principal">` +
      montarNavegacao(pagina) +
      `</nav>` +
      `<div class="shell-rodape">` +
      `<div class="shell-status">` +
      `<span class="shell-status-indicador" aria-hidden="true"></span>` +
      `<span>Finanças pessoais</span>` +
      `</div>` +
      `<button id="btnSair" class="shell-btn-sair" type="button">` +
      icone("sair") +
      `<span>Sair da conta</span>` +
      `</button>` +
      `</div>` +
      `</aside>` +
      `<header class="shell-topo">` +
      `<div class="shell-topo-inicio">` +
      `<button id="btnMenu" class="shell-btn-menu" type="button" aria-expanded="false" aria-controls="menuPrincipal" aria-label="Abrir menu de navegação">` +
      icone("menu") +
      `</button>` +
      `<div class="shell-topo-titulo">` +
      `<h1>${escapar(titulo)}</h1>` +
      subtituloHtml +
      `</div>` +
      `</div>` +
      montarUsuario(usuario) +
      `</header>`
    );
  }

  function iniciaisDe(nome) {
    const partes = String(nome || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (partes.length === 0) {
      return "L";
    }

    if (partes.length === 1) {
      return partes[0].charAt(0).toUpperCase();
    }

    return (
      partes[0].charAt(0) + partes[partes.length - 1].charAt(0)
    ).toUpperCase();
  }

  function iniciarComportamentoShell(doc) {
    const botaoMenu = doc.getElementById("btnMenu");
    const sidebar = doc.querySelector(".shell-sidebar");
    const overlay = doc.querySelector(".shell-overlay");
    const corpo = doc.body;

    if (!botaoMenu || !sidebar || !overlay) {
      return;
    }

    const menuAberto = () => corpo.classList.contains("shell-menu-aberto");

    function abrirMenu() {
      corpo.classList.add("shell-menu-aberto");
      botaoMenu.setAttribute("aria-expanded", "true");
      botaoMenu.setAttribute("aria-label", "Fechar menu de navegação");
      overlay.hidden = false;

      const primeiroLink = sidebar.querySelector("a");
      if (primeiroLink) {
        primeiroLink.focus();
      }
    }

    function fecharMenu(devolverFoco = true) {
      corpo.classList.remove("shell-menu-aberto");
      botaoMenu.setAttribute("aria-expanded", "false");
      botaoMenu.setAttribute("aria-label", "Abrir menu de navegação");
      overlay.hidden = true;

      if (devolverFoco) {
        botaoMenu.focus();
      }
    }

    botaoMenu.addEventListener("click", () => {
      if (menuAberto()) {
        fecharMenu();
      } else {
        abrirMenu();
      }
    });

    overlay.addEventListener("click", () => fecharMenu());

    doc.addEventListener("keydown", (evento) => {
      if (evento.key === "Escape" && menuAberto()) {
        fecharMenu();
      }
    });

    sidebar.addEventListener("click", (evento) => {
      const link = evento.target.closest && evento.target.closest("a");
      if (link && menuAberto()) {
        fecharMenu(false);
      }
    });

    const consultaDesktop =
      typeof raiz.matchMedia === "function"
        ? raiz.matchMedia("(min-width: 901px)")
        : null;

    if (consultaDesktop) {
      const aoMudar = (evento) => {
        if (evento.matches && menuAberto()) {
          fecharMenu(false);
        }
      };

      if (typeof consultaDesktop.addEventListener === "function") {
        consultaDesktop.addEventListener("change", aoMudar);
      } else if (typeof consultaDesktop.addListener === "function") {
        consultaDesktop.addListener(aoMudar);
      }
    }
  }

  async function preencherUsuario(doc) {
    const nomeEl = doc.getElementById("nomeUsuario");
    const avatarEl = doc.getElementById("avatarUsuario");

    if (!nomeEl || !avatarEl) {
      return;
    }

    const requisicao =
      (raiz.MF && raiz.MF.requisicao) || null;

    if (typeof requisicao !== "function") {
      return;
    }

    try {
      const dados = await requisicao("/api/auth/me");

      if (dados && dados.termos && dados.termos.pendente) {
        if (
          raiz.location &&
          typeof raiz.location.replace === "function"
        ) {
          raiz.location.replace("/aceitar-termos.html");
        }
        return;
      }

      if (
        dados &&
        dados.verificacaoEmail &&
        dados.verificacaoEmail.pendente
      ) {
        const caminho =
          raiz.location && typeof raiz.location.pathname === "string"
            ? raiz.location.pathname
            : "";

        if (
          !caminho.endsWith("/verificar-email.html") &&
          raiz.location &&
          typeof raiz.location.replace === "function"
        ) {
          raiz.location.replace("/verificar-email.html");
        }
        return;
      }

      const nome = dados && dados.usuario && dados.usuario.nome;

      if (nome) {
        nomeEl.textContent = nome;
        avatarEl.textContent = iniciaisDe(nome);
      }
    } catch (erro) {
      // A própria requisicao já trata sessão expirada (401).
    }
  }

  function iniciarShell() {
    if (typeof document === "undefined") {
      return;
    }

    const doc = document;
    const alvo = doc.getElementById("shell");

    if (!alvo) {
      return;
    }

    const html = montarShell({
      pagina: alvo.dataset.pagina || "",
      titulo: alvo.dataset.titulo || "",
      subtitulo: alvo.dataset.subtitulo || "",
      usuario: alvo.dataset.usuario === "1",
    });

    const modelo = doc.createElement("template");
    modelo.innerHTML = html;
    const sidebar = modelo.content.querySelector(".shell-sidebar");
    const topo = modelo.content.querySelector(".shell-topo");
    const main = doc.querySelector("main");

    if (sidebar) {
      alvo.replaceWith(sidebar);
    }

    if (topo && main) {
      main.prepend(topo);
    }

    const overlay = doc.createElement("button");
    overlay.type = "button";
    overlay.className = "shell-overlay";
    overlay.setAttribute("aria-label", "Fechar menu de navegação");
    overlay.hidden = true;
    doc.body.appendChild(overlay);

    iniciarComportamentoShell(doc);

    if (alvo.dataset.usuario === "1") {
      preencherUsuario(doc);
    }
  }

  if (typeof document !== "undefined" && raiz.document === document) {
    if (document.getElementById("shell")) {
      iniciarShell();
    } else if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", iniciarShell, {
        once: true,
      });
    } else {
      iniciarShell();
    }
  }

  return { montarShell, iniciarShell, NAVEGACAO };
});
