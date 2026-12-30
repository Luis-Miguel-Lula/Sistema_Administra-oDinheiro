/* =========================================================
   Leon$ — Notícias do mercado
   Usa MF.requisicao, MF.estados e MF.dialogos.
   URLs externas são sanitizadas e todo texto entra por DOM API.
   ========================================================= */

const elemento = (id) => document.getElementById(id);

const listaNoticias = elemento("listaNoticias");
const estadoNoticias = elemento("estadoNoticias");
const statusNoticias = elemento("statusNoticias");
const avisoNoticias = elemento("avisoNoticias");
const btnAtualizarNoticias = elemento("btnAtualizarNoticias");
const statusPagina = elemento("statusPagina");

let carregandoNoticias = false;

// =====================================================
// DATAS E URLS
// =====================================================

function formatarDataNoticia(valor) {
  if (!valor) {
    return "Data não disponível";
  }

  const texto = String(valor).trim();
  const somenteData = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (somenteData) {
    const data = new Date(
      Number(somenteData[1]),
      Number(somenteData[2]) - 1,
      Number(somenteData[3]),
    );
    return data.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  }

  const data = new Date(texto.includes(" ") ? texto.replace(" ", "T") : texto);

  if (Number.isNaN(data.getTime())) {
    const formatada = MF.dataBR(texto);
    return formatada || "Data não disponível";
  }

  return data.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

/**
 * Aceita apenas http(s) (inclusive caminhos relativos resolvidos para o
 * mesmo esquema). Descarta javascript:, data:, blob:, etc.
 */
function sanitizarUrl(valor) {
  if (typeof valor !== "string" || !valor.trim()) {
    return "";
  }

  try {
    const url = new URL(valor.trim(), window.location.href);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.href;
    }
  } catch (erro) {
    return "";
  }

  return "";
}

// =====================================================
// FEEDBACK DA PÁGINA
// =====================================================

function mostrarStatusPagina(mensagem) {
  if (!statusPagina) {
    return;
  }
  statusPagina.textContent = mensagem;
  statusPagina.hidden = false;
}

function limparStatusPagina() {
  if (!statusPagina) {
    return;
  }
  statusPagina.textContent = "";
  statusPagina.hidden = true;
}

function limparAviso() {
  if (!avisoNoticias) {
    return;
  }
  avisoNoticias.textContent = "";
  avisoNoticias.hidden = true;
}

// =====================================================
// ESTADOS
// =====================================================

function mostrarEsqueleto() {
  if (estadoNoticias) {
    estadoNoticias.hidden = true;
    estadoNoticias.replaceChildren();
  }

  if (avisoNoticias) {
    limparAviso();
  }

  if (listaNoticias) {
    listaNoticias.hidden = false;
    listaNoticias.setAttribute("aria-busy", "true");
    listaNoticias.innerHTML =
      '<div class="skeleton-grupo noticias-esqueleto" role="status">' +
      '<span class="sr-only">Carregando notícias do mercado financeiro</span>' +
      '<span class="skeleton noticias-esqueleto-cartao" aria-hidden="true"></span>' +
      '<span class="skeleton noticias-esqueleto-cartao" aria-hidden="true"></span>' +
      "</div>";
  }

  if (statusNoticias) {
    statusNoticias.textContent = "Atualizando notícias...";
  }
}

function mostrarEstadoVazio() {
  if (listaNoticias) {
    listaNoticias.hidden = true;
    listaNoticias.replaceChildren();
    listaNoticias.removeAttribute("aria-busy");
  }

  if (estadoNoticias) {
    estadoNoticias.hidden = false;
    estadoNoticias.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma notícia por aqui agora.",
      descricao:
        "O radar está tranquilo neste momento. Tente atualizar em instantes.",
      acao: {
        rotulo: "Atualizar notícias",
        aoClicar: () => {
          limparStatusPagina();
          carregarNoticias();
        },
      },
    });
  }

  if (statusNoticias) {
    statusNoticias.textContent = "Nenhuma notícia disponível.";
  }
}

function mostrarEstadoErro(mensagem) {
  if (listaNoticias) {
    listaNoticias.hidden = true;
    listaNoticias.replaceChildren();
    listaNoticias.removeAttribute("aria-busy");
  }

  if (estadoNoticias) {
    estadoNoticias.hidden = false;
    estadoNoticias.innerHTML = MF.estadoErro({
      titulo: "Não consegui carregar as notícias agora.",
      descricao:
        mensagem || "Verifique sua conexão e tente novamente em instantes.",
      aoTentarNovamente: () => {
        limparStatusPagina();
        carregarNoticias();
      },
    });
  }

  if (statusNoticias) {
    statusNoticias.textContent = "Falha ao consultar as notícias.";
  }
}

// =====================================================
// CARDS
// =====================================================

function criarFallbackImagem() {
  const alternativa = document.createElement("div");
  alternativa.className = "noticia-sem-imagem";

  const ilustracao = document.createElement("img");
  ilustracao.className = "noticia-sem-imagem-ilustracao";
  ilustracao.src = "assets/mascote/leon-dica.svg";
  ilustracao.alt = "";
  ilustracao.setAttribute("aria-hidden", "true");
  ilustracao.width = 56;
  ilustracao.height = 67;

  const rotulo = document.createElement("span");
  rotulo.textContent = "Imagem não disponível";

  alternativa.append(ilustracao, rotulo);
  return alternativa;
}

/**
 * Imagens externas nunca são carregadas diretamente pelo navegador: passam
 * pelo proxy autenticado do backend (/api/noticias/imagem), que valida a URL,
 * bloqueia destinos internos e evita expor o IP do usuário a terceiros.
 */
function obterUrlImagem(noticia) {
  const proxy = noticia && noticia.imagemProxy;

  if (
    typeof proxy === "string" &&
    proxy.startsWith("/api/noticias/imagem?url=")
  ) {
    return proxy;
  }

  const direta = sanitizarUrl(noticia && noticia.imagem);

  if (!direta) {
    return "";
  }

  return `/api/noticias/imagem?url=${encodeURIComponent(direta)}`;
}

function anexarImagem(card, noticia) {
  const url = obterUrlImagem(noticia);

  if (!url) {
    card.appendChild(criarFallbackImagem());
    return;
  }

  const imagem = document.createElement("img");
  imagem.className = "noticia-imagem";
  imagem.src = url;
  imagem.alt = "Imagem relacionada à notícia";
  imagem.loading = "lazy";
  imagem.decoding = "async";
  imagem.referrerPolicy = "no-referrer";
  imagem.width = 400;
  imagem.height = 190;

  imagem.addEventListener("error", () => {
    imagem.replaceWith(criarFallbackImagem());
  });

  card.appendChild(imagem);
}

function criarCardNoticia(noticia) {
  const registro = noticia && typeof noticia === "object" ? noticia : {};
  const card = document.createElement("article");
  card.className = "noticia-card";

  anexarImagem(card, registro);

  const corpo = document.createElement("div");
  corpo.className = "noticia-corpo";

  const fonte = document.createElement("span");
  fonte.className = "noticia-fonte";
  fonte.textContent = String(registro.fonte || "Fonte não identificada");

  const titulo = document.createElement("h3");
  titulo.className = "noticia-titulo";
  titulo.textContent = String(registro.titulo || "Sem título");

  const descricao = document.createElement("p");
  descricao.className = "noticia-descricao";
  descricao.textContent = String(
    registro.descricao || "Descrição não disponível.",
  );

  const rodape = document.createElement("div");
  rodape.className = "noticia-rodape";

  const data = document.createElement("span");
  data.className = "noticia-data";
  data.textContent = formatarDataNoticia(registro.publicadoEm);
  rodape.appendChild(data);

  const linkUrl = sanitizarUrl(registro.link);
  if (linkUrl) {
    const link = document.createElement("a");
    link.className = "btn btn-secundario btn-pequeno noticia-link";
    link.href = linkUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer nofollow";
    link.referrerPolicy = "no-referrer";
    link.textContent = "Ler notícia";
    rodape.appendChild(link);
  }

  corpo.append(fonte, titulo, descricao, rodape);
  card.appendChild(corpo);

  return card;
}

function renderizarNoticias(noticias) {
  if (!listaNoticias) {
    return;
  }

  const fragmento = document.createDocumentFragment();
  noticias.forEach((noticia) => {
    fragmento.appendChild(criarCardNoticia(noticia));
  });

  listaNoticias.replaceChildren(fragmento);
  listaNoticias.hidden = false;
  listaNoticias.removeAttribute("aria-busy");
}

// =====================================================
// CARREGAMENTO
// =====================================================

async function carregarNoticias() {
  if (carregandoNoticias) {
    return;
  }

  carregandoNoticias = true;
  limparStatusPagina();
  mostrarEsqueleto();

  if (btnAtualizarNoticias) {
    btnAtualizarNoticias.disabled = true;
    btnAtualizarNoticias.setAttribute("aria-busy", "true");
  }

  try {
    const dados = await MF.requisicao("/api/noticias");
    const resposta = dados && typeof dados === "object" ? dados : {};
    const noticias = Array.isArray(resposta.noticias) ? resposta.noticias : [];

    if (resposta.aviso && avisoNoticias) {
      avisoNoticias.textContent = String(resposta.aviso);
      avisoNoticias.hidden = false;
    }

    if (noticias.length === 0) {
      mostrarEstadoVazio();
      return;
    }

    renderizarNoticias(noticias);

    const total = Number.isFinite(Number(resposta.total))
      ? Number(resposta.total)
      : noticias.length;

    if (statusNoticias) {
      statusNoticias.textContent =
        total === 1
          ? "1 notícia encontrada."
          : `${total} notícias encontradas.`;
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status >= 400 && erro.status < 500 && erro.message
        ? erro.message
        : "Verifique sua conexão e tente novamente.";
    mostrarEstadoErro(mensagem);
  } finally {
    carregandoNoticias = false;
    if (btnAtualizarNoticias) {
      btnAtualizarNoticias.disabled = false;
      btnAtualizarNoticias.removeAttribute("aria-busy");
    }
  }
}

// =====================================================
// SAÍDA
// =====================================================

function configurarSaida() {
  const modalSair = elemento("modalSair");
  const btnSair = elemento("btnSair");
  const btnCancelarSair = elemento("btnCancelarSair");
  const btnConfirmarSair = elemento("btnConfirmarSair");
  const erroSair = elemento("erroSair");

  if (!modalSair || !btnSair || !btnCancelarSair || !btnConfirmarSair) {
    return;
  }

  btnSair.addEventListener("click", () => {
    if (erroSair) {
      erroSair.textContent = "";
      erroSair.hidden = true;
    }
    btnConfirmarSair.disabled = false;
    btnConfirmarSair.removeAttribute("aria-busy");
    btnConfirmarSair.textContent = "Sim, sair";
    MF.abrirDialogo(modalSair, { focoInicial: "#btnCancelarSair" });
  });

  btnCancelarSair.addEventListener("click", () => {
    MF.fecharDialogo(modalSair);
  });

  modalSair.addEventListener("click", (evento) => {
    if (evento.target === modalSair) {
      MF.fecharDialogo(modalSair);
    }
  });

  btnConfirmarSair.addEventListener("click", async () => {
    btnConfirmarSair.disabled = true;
    btnConfirmarSair.setAttribute("aria-busy", "true");
    btnConfirmarSair.textContent = "Saindo...";
    if (erroSair) {
      erroSair.hidden = true;
    }

    try {
      await MF.requisicao("/api/auth/logout", { method: "POST" });
      window.location.replace("/entrar.html");
    } catch (erro) {
      if (erro && erro.status === 401) {
        return;
      }

      if (erroSair) {
        erroSair.textContent =
          "Não foi possível encerrar a sessão. Tente novamente.";
        erroSair.hidden = false;
      }
      btnConfirmarSair.disabled = false;
      btnConfirmarSair.removeAttribute("aria-busy");
      btnConfirmarSair.textContent = "Sim, sair";
    }
  });
}

// =====================================================
// INICIALIZAÇÃO
// =====================================================

function iniciar() {
  configurarSaida();

  if (btnAtualizarNoticias) {
    btnAtualizarNoticias.addEventListener("click", () => {
      limparStatusPagina();
      carregarNoticias();
    });
  }

  // O shell (montado por shell.js) verifica a sessão via /api/auth/me
  // e redireciona para /entrar.html quando não autenticado.
  carregarNoticias();
}

iniciar();
