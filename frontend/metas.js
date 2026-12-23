let metasCarregadas = [];
let metaEmEdicao = null;
let metaParaAdicionar = null;

const elemento = (id) => document.getElementById(id);

function moeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function mostrarMensagem(mensagem, erro) {
  const campo = elemento("mensagemMetas");

  campo.textContent = mensagem;
  campo.style.color = erro ? "#b45309" : "#176b43";
}

function dataHoje() {
  const hoje = new Date();

  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function formatarData(data) {
  if (!data) {
    return "Sem prazo definido";
  }

  const partes = String(data).slice(0, 10).split("-");

  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

async function requisicao(url, metodo, dados) {
  const configuracao = {
    method: metodo,
    credentials: "same-origin",
    headers: {},
  };

  if (dados !== undefined) {
    configuracao.headers["Content-Type"] = "application/json";
    configuracao.body = JSON.stringify(dados);
  }

  const resposta = await fetch(url, configuracao);

  if (resposta.status === 401) {
    window.location.href = "login.html";
    throw new Error("Sua sessão expirou.");
  }

  const resultado = await resposta.json();

  if (!resposta.ok) {
    throw new Error(resultado.erro || "Não foi possível concluir a operação.");
  }

  return resultado;
}

// CARREGAR METAS
async function carregarMetas() {
  try {
    const dados = await requisicao("/api/metas", "GET");

    metasCarregadas = Array.isArray(dados) ? dados : [];

    atualizarIndicadores();
    renderizarMetas();

    mostrarMensagem("Metas atualizadas.", false);
  } catch (erro) {
    console.error("Erro ao carregar metas:", erro);
    mostrarMensagem(erro.message, true);

    elemento("listaMetas").innerHTML =
      '<p class="estado-vazio">Não foi possível carregar as metas.</p>';
  }
}

// INDICADORES
function atualizarIndicadores() {
  const total = metasCarregadas.length;

  const andamento = metasCarregadas.filter(function (meta) {
    return meta.status === "em_andamento";
  });

  const concluidas = metasCarregadas.filter(function (meta) {
    return meta.status === "concluida";
  });

  const acumulado = metasCarregadas.reduce(function (soma, meta) {
    return soma + Number(meta.valor_atual);
  }, 0);

  elemento("totalMetas").textContent = total;
  elemento("metasAndamento").textContent = andamento.length;
  elemento("metasConcluidas").textContent = concluidas.length;
  elemento("totalAcumulado").textContent = moeda(acumulado);
}

// RENDERIZAR METAS
function renderizarMetas() {
  const lista = elemento("listaMetas");
  const filtro = elemento("filtroStatus").value;

  lista.innerHTML = "";

  const metasFiltradas = metasCarregadas.filter(function (meta) {
    return filtro === "todas" || meta.status === filtro;
  });

  if (metasFiltradas.length === 0) {
    lista.innerHTML =
      '<p class="estado-vazio">Nenhuma meta encontrada. Cadastre seu primeiro objetivo!</p>';
    return;
  }

  metasFiltradas.forEach(function (meta) {
    const objetivo = Number(meta.valor_objetivo);
    const atual = Number(meta.valor_atual);

    const percentual = Math.min(100, Number(meta.percentual_concluido || 0));

    const restante = Math.max(0, objetivo - atual);

    const statusTexto = {
      em_andamento: "Em andamento",
      concluida: "Concluída",
      cancelada: "Cancelada",
    };

    const card = document.createElement("article");
    card.className = "card-meta";

    const topo = document.createElement("div");
    topo.className = "card-meta-topo";

    const tituloArea = document.createElement("div");

    const titulo = document.createElement("h3");
    titulo.textContent = meta.nome;

    const descricao = document.createElement("p");
    descricao.className = "descricao-meta";
    descricao.textContent = meta.descricao || "Sem descrição.";

    tituloArea.appendChild(titulo);
    tituloArea.appendChild(descricao);

    const status = document.createElement("span");
    status.className = "status-meta status-" + meta.status;
    status.textContent = statusTexto[meta.status] || meta.status;

    topo.appendChild(tituloArea);
    topo.appendChild(status);

    const valores = document.createElement("div");
    valores.className = "valores-meta";

    const valorAtual = document.createElement("div");
    const atualLabel = document.createElement("span");
    const atualTexto = document.createElement("strong");

    atualLabel.textContent = "Já acumulado";
    atualTexto.textContent = moeda(atual);

    valorAtual.appendChild(atualLabel);
    valorAtual.appendChild(atualTexto);

    const valorObjetivo = document.createElement("div");
    const objetivoLabel = document.createElement("span");
    const objetivoTexto = document.createElement("strong");

    objetivoLabel.textContent = "Objetivo";
    objetivoTexto.textContent = moeda(objetivo);

    valorObjetivo.appendChild(objetivoLabel);
    valorObjetivo.appendChild(objetivoTexto);

    valores.appendChild(valorAtual);
    valores.appendChild(valorObjetivo);

    const progressoInfo = document.createElement("div");
    progressoInfo.className = "progresso-info";

    const progressoLabel = document.createElement("span");
    progressoLabel.textContent = "Progresso";

    const progressoValor = document.createElement("strong");
    progressoValor.textContent = percentual.toFixed(1) + "%";

    progressoInfo.appendChild(progressoLabel);
    progressoInfo.appendChild(progressoValor);

    const barra = document.createElement("div");
    barra.className = "barra-progresso";

    const preenchimento = document.createElement("div");
    preenchimento.className = "barra-progresso-preenchida";
    preenchimento.style.width = percentual + "%";

    barra.appendChild(preenchimento);

    const detalhes = document.createElement("div");
    detalhes.className = "detalhes-meta";

    const restanteTexto = document.createElement("span");
    restanteTexto.textContent = "Faltam: " + moeda(restante);

    const prazoTexto = document.createElement("span");
    prazoTexto.textContent = meta.data_limite
      ? "Prazo: " + formatarData(meta.data_limite)
      : "Sem prazo";

    detalhes.appendChild(restanteTexto);
    detalhes.appendChild(prazoTexto);

    const acoes = document.createElement("div");
    acoes.className = "acoes-meta";

    if (meta.status === "em_andamento") {
      criarBotao(acoes, "Adicionar valor", "destaque", function () {
        abrirModalAdicionar(meta);
      });

      criarBotao(acoes, "Editar", "", function () {
        abrirModalEditar(meta);
      });

      criarBotao(acoes, "Cancelar meta", "perigo", function () {
        cancelarMeta(meta.id_meta);
      });
    }

    criarBotao(acoes, "Ver histórico", "", function () {
      abrirHistorico(meta);
    });

    criarBotao(acoes, "Excluir", "perigo", function () {
      excluirMeta(meta.id_meta);
    });

    card.appendChild(topo);
    card.appendChild(valores);
    card.appendChild(progressoInfo);
    card.appendChild(barra);
    card.appendChild(detalhes);
    card.appendChild(acoes);

    lista.appendChild(card);
  });
}

function criarBotao(container, texto, classe, acao) {
  const botao = document.createElement("button");

  botao.type = "button";
  botao.className = "botao-acao-meta " + classe;
  botao.textContent = texto;
  botao.addEventListener("click", acao);

  container.appendChild(botao);
}

// ABRIR MODAL DE NOVA META
function abrirModalNovaMeta() {
  metaEmEdicao = null;

  elemento("tituloModalMeta").textContent = "Nova meta financeira";
  elemento("btnSalvarMeta").textContent = "Salvar meta";

  elemento("formMeta").reset();

  elemento("valorAtual").value = "0";
  elemento("valorAtual").disabled = false;
  elemento("dataInicio").value = dataHoje();

  elemento("modalMeta").classList.add("aberto");
  elemento("modalMeta").setAttribute("aria-hidden", "false");
}

// ABRIR MODAL DE EDIÇÃO
function abrirModalEditar(meta) {
  metaEmEdicao = meta.id_meta;

  elemento("tituloModalMeta").textContent = "Editar meta";
  elemento("btnSalvarMeta").textContent = "Salvar alterações";

  elemento("nomeMeta").value = meta.nome;
  elemento("descricaoMeta").value = meta.descricao || "";
  elemento("valorObjetivo").value = Number(meta.valor_objetivo).toFixed(2);
  elemento("valorAtual").value = Number(meta.valor_atual).toFixed(2);
  elemento("valorAtual").disabled = true;
  elemento("dataInicio").value = String(meta.data_inicio).slice(0, 10);
  elemento("dataLimite").value = meta.data_limite
    ? String(meta.data_limite).slice(0, 10)
    : "";

  elemento("modalMeta").classList.add("aberto");
  elemento("modalMeta").setAttribute("aria-hidden", "false");
}

function fecharModalMeta() {
  elemento("modalMeta").classList.remove("aberto");
  elemento("modalMeta").setAttribute("aria-hidden", "true");
  elemento("valorAtual").disabled = false;
  metaEmEdicao = null;
}

// SALVAR META
async function salvarMeta(evento) {
  evento.preventDefault();

  const dados = {
    nome: elemento("nomeMeta").value.trim(),
    descricao: elemento("descricaoMeta").value.trim(),
    valor_objetivo: Number(elemento("valorObjetivo").value),
    data_inicio: elemento("dataInicio").value,
    data_limite: elemento("dataLimite").value || null,
  };

  if (!metaEmEdicao) {
    dados.valor_atual = Number(elemento("valorAtual").value);
  }

  try {
    if (metaEmEdicao) {
      await requisicao("/api/metas/" + metaEmEdicao, "PUT", dados);

      mostrarMensagem("Meta atualizada com sucesso.", false);
    } else {
      await requisicao("/api/metas", "POST", dados);

      mostrarMensagem("Meta cadastrada com sucesso.", false);
    }

    fecharModalMeta();
    await carregarMetas();
  } catch (erro) {
    mostrarMensagem(erro.message, true);
  }
}

// ADICIONAR VALOR
function abrirModalAdicionar(meta) {
  metaParaAdicionar = meta.id_meta;

  elemento("nomeMetaAdicionar").textContent = meta.nome;
  elemento("valorAdicionar").value = "";

  elemento("modalAdicionar").classList.add("aberto");
  elemento("modalAdicionar").setAttribute("aria-hidden", "false");
}

function fecharModalAdicionar() {
  elemento("modalAdicionar").classList.remove("aberto");
  elemento("modalAdicionar").setAttribute("aria-hidden", "true");

  metaParaAdicionar = null;
}

async function adicionarValor(evento) {
  evento.preventDefault();

  const valor = Number(elemento("valorAdicionar").value);

  if (!metaParaAdicionar || !Number.isFinite(valor) || valor <= 0) {
    mostrarMensagem("Informe um valor válido.", true);
    return;
  }

  try {
    await requisicao(
      "/api/metas/" + metaParaAdicionar + "/adicionar",
      "PATCH",
      { valor: valor },
    );

    fecharModalAdicionar();
    await carregarMetas();

    mostrarMensagem("Valor adicionado com sucesso.", false);
  } catch (erro) {
    mostrarMensagem(erro.message, true);
  }
}

// CANCELAR META
async function cancelarMeta(id) {
  const confirmar = window.confirm("Deseja realmente cancelar esta meta?");

  if (!confirmar) {
    return;
  }

  try {
    await requisicao("/api/metas/" + id + "/cancelar", "PATCH");

    await carregarMetas();
    mostrarMensagem("Meta cancelada com sucesso.", false);
  } catch (erro) {
    mostrarMensagem(erro.message, true);
  }
}

// EXCLUIR META
async function excluirMeta(id) {
  const confirmar = window.confirm(
    "Deseja realmente excluir esta meta? Esta ação não poderá ser desfeita.",
  );

  if (!confirmar) {
    return;
  }

  try {
    await requisicao("/api/metas/" + id, "DELETE");

    await carregarMetas();
    mostrarMensagem("Meta excluída com sucesso.", false);
  } catch (erro) {
    mostrarMensagem(erro.message, true);
  }
}

// ABRIR HISTÓRICO DE CONTRIBUIÇÕES
async function abrirHistorico(meta) {
  const modal = elemento("modalHistorico");

  elemento("nomeMetaHistorico").textContent = meta.nome;

  elemento("quantidadeContribuicoes").textContent = "0";
  elemento("totalContribuicoes").textContent = moeda(0);

  elemento("listaHistorico").innerHTML =
    '<p class="estado-vazio">Carregando histórico...</p>';

  modal.classList.add("aberto");
  modal.setAttribute("aria-hidden", "false");

  try {
    const resultado = await requisicao(
      "/api/metas/" + meta.id_meta + "/historico",
      "GET",
    );

    const historico = Array.isArray(resultado.historico)
      ? resultado.historico
      : [];

    const total = historico.reduce(function (soma, item) {
      return soma + Number(item.valor_adicionado);
    }, 0);

    elemento("quantidadeContribuicoes").textContent = historico.length;

    elemento("totalContribuicoes").textContent = moeda(total);

    renderizarHistorico(historico);
  } catch (erro) {
    console.error("Erro ao carregar histórico:", erro);

    elemento("listaHistorico").innerHTML =
      '<p class="estado-vazio">Não foi possível carregar o histórico.</p>';

    mostrarMensagem(erro.message, true);
  }
}

// RENDERIZAR HISTÓRICO
function renderizarHistorico(historico) {
  const lista = elemento("listaHistorico");

  lista.innerHTML = "";

  if (historico.length === 0) {
    lista.innerHTML =
      '<p class="estado-vazio">Ainda não existem contribuições registradas para esta meta.</p>';

    return;
  }

  historico.forEach(function (item) {
    const registro = document.createElement("div");
    registro.className = "item-historico";

    const informacoes = document.createElement("div");
    informacoes.className = "informacoes-historico";

    const titulo = document.createElement("strong");
    titulo.textContent = "Contribuição";

    const data = document.createElement("span");
    data.textContent = formatarDataHora(item.data_contribuicao);

    const valor = document.createElement("strong");
    valor.className = "valor-historico";
    valor.textContent = "+ " + moeda(item.valor_adicionado);

    informacoes.appendChild(titulo);
    informacoes.appendChild(data);

    registro.appendChild(informacoes);
    registro.appendChild(valor);

    lista.appendChild(registro);
  });
}

// FORMATAR DATA E HORA DO MYSQL
function formatarDataHora(data) {
  if (!data) {
    return "Data não informada";
  }

  const texto = String(data);
  const partes = texto.split(" ");
  const dataPartes = partes[0].slice(0, 10).split("-");

  if (dataPartes.length !== 3) {
    return texto;
  }

  const hora = partes[1] ? partes[1].slice(0, 8) : "";

  return (
    dataPartes[2] +
    "/" +
    dataPartes[1] +
    "/" +
    dataPartes[0] +
    (hora ? " às " + hora : "")
  );
}

// FECHAR HISTÓRICO
function fecharHistorico() {
  const modal = elemento("modalHistorico");

  modal.classList.remove("aberto");
  modal.setAttribute("aria-hidden", "true");
}

// MODAL DE SAÍDA
function configurarModalSair() {
  const modal = elemento("modalSair");

  elemento("btnSair").addEventListener("click", function () {
    modal.classList.add("aberto");
    modal.setAttribute("aria-hidden", "false");
  });

  elemento("btnCancelarSair").addEventListener("click", function () {
    modal.classList.remove("aberto");
    modal.setAttribute("aria-hidden", "true");
  });

  elemento("btnConfirmarSair").addEventListener("click", async function () {
    const botao = elemento("btnConfirmarSair");

    botao.disabled = true;
    botao.textContent = "Saindo...";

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

      alert(erro.message);

      botao.disabled = false;
      botao.textContent = "Sim, sair";
    }
  });

  modal.addEventListener("click", function (evento) {
    if (evento.target === modal) {
      modal.classList.remove("aberto");
      modal.setAttribute("aria-hidden", "true");
    }
  });
}

// INICIALIZAÇÃO
document.addEventListener("DOMContentLoaded", function () {
  elemento("btnNovaMeta").addEventListener("click", abrirModalNovaMeta);

  elemento("btnCancelarMeta").addEventListener("click", fecharModalMeta);

  elemento("formMeta").addEventListener("submit", salvarMeta);

  elemento("btnCancelarAdicionar").addEventListener(
    "click",
    fecharModalAdicionar,
  );

  elemento("formAdicionar").addEventListener("submit", adicionarValor);

  elemento("btnFecharHistorico").addEventListener("click", fecharHistorico);

  elemento("modalHistorico").addEventListener("click", function (evento) {
    if (evento.target === elemento("modalHistorico")) {
      fecharHistorico();
    }
  });

  elemento("filtroStatus").addEventListener("change", renderizarMetas);

  elemento("modalMeta").addEventListener("click", function (evento) {
    if (evento.target === elemento("modalMeta")) {
      fecharModalMeta();
    }
  });

  elemento("modalAdicionar").addEventListener("click", function (evento) {
    if (evento.target === elemento("modalAdicionar")) {
      fecharModalAdicionar();
    }
  });

  configurarModalSair();
  carregarMetas();
});
