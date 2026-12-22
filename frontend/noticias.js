const listaNoticias = document.getElementById("listaNoticias");
const statusNoticias = document.getElementById("statusNoticias");
const btnAtualizarNoticias = document.getElementById("btnAtualizarNoticias");

// Formatação da data
function formatarData(data) {
  if (!data) {
    return "Data não disponível";
  }

  const dataFormatada = new Date(data);

  if (isNaN(dataFormatada.getTime())) {
    return "Data não disponível";
  }

  return dataFormatada.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

// Criar um card de notícia
function criarCardNoticia(noticia) {
  const card = document.createElement("article");
  card.className = "noticia-card";

  if (noticia.imagem) {
    const imagem = document.createElement("img");

    imagem.className = "noticia-imagem";
    imagem.src = noticia.imagem;
    imagem.alt = "Imagem relacionada à notícia";
    imagem.loading = "lazy";

    imagem.onerror = function () {
      const alternativa = document.createElement("div");
      alternativa.className = "noticia-sem-imagem";
      alternativa.textContent = "Imagem não disponível";

      imagem.replaceWith(alternativa);
    };

    card.appendChild(imagem);
  } else {
    const alternativa = document.createElement("div");

    alternativa.className = "noticia-sem-imagem";
    alternativa.textContent = "Imagem não disponível";

    card.appendChild(alternativa);
  }

  const corpo = document.createElement("div");
  corpo.className = "noticia-corpo";

  const fonte = document.createElement("span");
  fonte.className = "noticia-fonte";
  fonte.textContent = noticia.fonte || "Fonte não identificada";

  const titulo = document.createElement("h3");
  titulo.className = "noticia-titulo";
  titulo.textContent = noticia.titulo || "Sem título";

  const descricao = document.createElement("p");
  descricao.className = "noticia-descricao";
  descricao.textContent = noticia.descricao || "Descrição não disponível.";

  const rodape = document.createElement("div");
  rodape.className = "noticia-rodape";

  const data = document.createElement("span");
  data.className = "noticia-data";
  data.textContent = formatarData(noticia.publicadoEm);

  rodape.appendChild(data);

  if (noticia.link) {
    const link = document.createElement("a");

    link.className = "noticia-link";
    link.href = noticia.link;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Ler notícia";

    rodape.appendChild(link);
  }

  corpo.appendChild(fonte);
  corpo.appendChild(titulo);
  corpo.appendChild(descricao);
  corpo.appendChild(rodape);

  card.appendChild(corpo);

  return card;
}

// Buscar notícias no backend
async function carregarNoticias() {
  listaNoticias.innerHTML = "";

  const carregando = document.createElement("p");
  carregando.className = "noticias-carregando";
  carregando.textContent = "Buscando notícias do mercado financeiro...";

  listaNoticias.appendChild(carregando);

  statusNoticias.textContent = "Atualizando notícias...";

  btnAtualizarNoticias.disabled = true;
  btnAtualizarNoticias.textContent = "Atualizando...";

  try {
    const resposta = await fetch("/api/noticias", {
      method: "GET",
      credentials: "same-origin",
    });

    const dados = await resposta.json();

    if (resposta.status === 401 || resposta.status === 403) {
      window.location.replace("/");
      return;
    }

    if (!resposta.ok) {
      throw new Error(dados.erro || "Não foi possível carregar as notícias.");
    }

    listaNoticias.innerHTML = "";

    if (!dados.noticias || dados.noticias.length === 0) {
      const mensagem = document.createElement("p");

      mensagem.className = "noticias-mensagem";
      mensagem.textContent = "Nenhuma notícia encontrada no momento.";

      listaNoticias.appendChild(mensagem);

      statusNoticias.textContent = "Nenhuma notícia disponível.";

      return;
    }

    dados.noticias.forEach(function (noticia) {
      listaNoticias.appendChild(criarCardNoticia(noticia));
    });

    statusNoticias.textContent = dados.total + " notícias encontradas.";
  } catch (erro) {
    console.error("Erro ao carregar notícias:", erro);

    listaNoticias.innerHTML = "";

    const mensagem = document.createElement("p");

    mensagem.className = "noticias-mensagem";
    mensagem.textContent =
      "Não foi possível carregar as notícias. Tente novamente.";

    listaNoticias.appendChild(mensagem);

    statusNoticias.textContent = "Falha ao consultar as notícias.";
  } finally {
    btnAtualizarNoticias.disabled = false;
    btnAtualizarNoticias.textContent = "Atualizar notícias";
  }
}

// Atualizar manualmente
btnAtualizarNoticias.addEventListener("click", carregarNoticias);

// Sistema de saída segura
const btnSair = document.getElementById("btnSair");
const modalSair = document.getElementById("modalSair");
const btnCancelarSair = document.getElementById("btnCancelarSair");
const btnConfirmarSair = document.getElementById("btnConfirmarSair");

function abrirModalSair() {
  modalSair.classList.add("ativo");
  modalSair.setAttribute("aria-hidden", "false");
}

function fecharModalSair() {
  modalSair.classList.remove("ativo");
  modalSair.setAttribute("aria-hidden", "true");
}

if (btnSair && modalSair && btnCancelarSair && btnConfirmarSair) {
  btnSair.addEventListener("click", function () {
    abrirModalSair();
  });

  btnCancelarSair.addEventListener("click", function () {
    fecharModalSair();
  });

  modalSair.addEventListener("click", function (evento) {
    if (evento.target === modalSair) {
      fecharModalSair();
    }
  });

  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape" && modalSair.classList.contains("ativo")) {
      fecharModalSair();
    }
  });

  btnConfirmarSair.addEventListener("click", async function () {
    btnConfirmarSair.disabled = true;
    btnConfirmarSair.textContent = "Saindo...";

    try {
      const resposta = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (!resposta.ok) {
        throw new Error("Não foi possível encerrar a sessão.");
      }

      window.location.replace("/");
    } catch (erro) {
      console.error("Erro ao sair:", erro);

      alert("Erro ao sair da conta. Tente novamente.");

      btnConfirmarSair.disabled = false;
      btnConfirmarSair.textContent = "Sim, sair";
    }
  });
} else {
  console.error("Não foi possível localizar os elementos do modal de saída.");
}

// Verificar sessão e carregar notícias
async function iniciarPagina() {
  try {
    const resposta = await fetch("/api/auth/me", {
      credentials: "same-origin",
    });

    if (!resposta.ok) {
      window.location.replace("/");
      return;
    }

    carregarNoticias();
  } catch (erro) {
    console.error("Erro ao verificar sessão:", erro);
    window.location.replace("/");
  }
}

iniciarPagina();
