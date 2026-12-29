/* =========================================================
   Leon$ — Metas financeiras
   Usa MF.requisicao, MF.moedaBRL, MF.dataBR, MF.estados e MF.dialogos.
   Sem alert()/confirm()/prompt(): validação inline e diálogos nativos.
   ========================================================= */

const API_METAS = "/api/metas";

const listaMetas = document.getElementById("listaMetas");
const estadoMetas = document.getElementById("estadoMetas");
const alertaPagina = document.getElementById("alertaPagina");
const statusPagina = document.getElementById("statusPagina");
const filtroStatus = document.getElementById("filtroStatus");
const tituloMetas = document.getElementById("tituloMetas");
const btnNovaMeta = document.getElementById("btnNovaMeta");

const totalMetas = document.getElementById("totalMetas");
const metasAndamento = document.getElementById("metasAndamento");
const metasConcluidas = document.getElementById("metasConcluidas");
const totalAcumulado = document.getElementById("totalAcumulado");

const modalMeta = document.getElementById("modalMeta");
const formMeta = document.getElementById("formMeta");
const tituloModalMeta = document.getElementById("tituloModalMeta");
const btnSalvarMeta = document.getElementById("btnSalvarMeta");
const btnCancelarMeta = document.getElementById("btnCancelarMeta");
const btnFecharModalMeta = document.getElementById("fecharModalMeta");
const mensagemMeta = document.getElementById("mensagemMeta");
const campoIdMeta = document.getElementById("idMeta");
const campoNomeMeta = document.getElementById("nomeMeta");
const campoDescricaoMeta = document.getElementById("descricaoMeta");
const campoValorObjetivo = document.getElementById("valorObjetivo");
const campoValorAtual = document.getElementById("valorAtual");
const campoDataInicio = document.getElementById("dataInicio");
const campoDataLimite = document.getElementById("dataLimite");

const errosMeta = {
  nome: document.getElementById("erroNomeMeta"),
  valorObjetivo: document.getElementById("erroValorObjetivo"),
  valorAtual: document.getElementById("erroValorAtual"),
  dataInicio: document.getElementById("erroDataInicio"),
  dataLimite: document.getElementById("erroDataLimite"),
};

const modalAdicionar = document.getElementById("modalAdicionar");
const formAdicionar = document.getElementById("formAdicionar");
const nomeMetaAdicionar = document.getElementById("nomeMetaAdicionar");
const campoValorAdicionar = document.getElementById("valorAdicionar");
const erroValorAdicionar = document.getElementById("erroValorAdicionar");
const mensagemAdicionar = document.getElementById("mensagemAdicionar");
const btnCancelarAdicionar = document.getElementById("btnCancelarAdicionar");
const btnFecharModalAdicionar = document.getElementById("fecharModalAdicionar");
const btnSalvarAdicionar = document.getElementById("btnSalvarAdicionar");

const modalHistorico = document.getElementById("modalHistorico");
const nomeMetaHistorico = document.getElementById("nomeMetaHistorico");
const quantidadeContribuicoes = document.getElementById("quantidadeContribuicoes");
const totalContribuicoes = document.getElementById("totalContribuicoes");
const listaHistorico = document.getElementById("listaHistorico");
const btnFecharHistorico = document.getElementById("btnFecharHistorico");
const btnFecharHistoricoRodape = document.getElementById("btnFecharHistoricoRodape");

const modalSair = document.getElementById("modalSair");
const btnSair = document.getElementById("btnSair");
const btnCancelarSair = document.getElementById("btnCancelarSair");
const btnConfirmarSair = document.getElementById("btnConfirmarSair");
const erroSair = document.getElementById("erroSair");

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';
const VALOR_MAXIMO = 999999999999.99;
const VALOR_MAXIMO_TEXTO = "R$ 999.999.999.999,99";
const REGEX_MONETARIO = /^\d+(\.\d{1,2})?$/;

let metasCarregadas = [];
let metaEmEdicao = null;
let metaParaAdicionar = null;
let carregandoMetas = false;

// =====================================================
// DATAS E FORMATAÇÃO
// =====================================================

function dataHoje() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function formatarData(data) {
  return MF.dataBR(data) || "Sem prazo definido";
}

function formatarDataHora(data) {
  if (!data) {
    return "Data não informada";
  }

  const texto = String(data);
  const [dataParte, horaParte] = texto.split(" ");
  const dataFormatada = MF.dataBR(dataParte);

  if (!dataFormatada) {
    return texto;
  }

  const hora = horaParte ? horaParte.slice(0, 8) : "";
  return hora ? `${dataFormatada} às ${hora}` : dataFormatada;
}

// =====================================================
// FEEDBACK DA PÁGINA
// =====================================================

function mostrarStatus(mensagem) {
  if (!statusPagina) {
    return;
  }

  statusPagina.textContent = mensagem;
  statusPagina.hidden = false;
}

function limparAlerta() {
  if (!alertaPagina) {
    return;
  }

  alertaPagina.replaceChildren();
  alertaPagina.hidden = true;
}

function mostrarAlerta(mensagem) {
  if (!alertaPagina) {
    return;
  }

  alertaPagina.replaceChildren();
  const texto = document.createElement("span");
  texto.textContent = mensagem;
  alertaPagina.appendChild(texto);
  alertaPagina.hidden = false;
}

// =====================================================
// VALIDAÇÃO INLINE
// =====================================================

function definirErroCampo(campo, elementoErro, mensagem) {
  if (!campo || !elementoErro) {
    return;
  }

  if (mensagem) {
    campo.setAttribute("aria-invalid", "true");
    elementoErro.textContent = mensagem;
    elementoErro.hidden = false;
    return;
  }

  campo.removeAttribute("aria-invalid");
  elementoErro.textContent = "";
  elementoErro.hidden = true;
}

function limparErrosMeta() {
  definirErroCampo(campoNomeMeta, errosMeta.nome, "");
  definirErroCampo(campoValorObjetivo, errosMeta.valorObjetivo, "");
  definirErroCampo(campoValorAtual, errosMeta.valorAtual, "");
  definirErroCampo(campoDataInicio, errosMeta.dataInicio, "");
  definirErroCampo(campoDataLimite, errosMeta.dataLimite, "");

  if (mensagemMeta) {
    mensagemMeta.textContent = "";
    mensagemMeta.hidden = true;
  }
}

function limparErrosAdicionar() {
  definirErroCampo(campoValorAdicionar, erroValorAdicionar, "");

  if (mensagemAdicionar) {
    mensagemAdicionar.textContent = "";
    mensagemAdicionar.hidden = true;
  }
}

// =====================================================
// CARREGAMENTO
// =====================================================

function mostrarCarregandoMetas() {
  limparAlerta();

  if (estadoMetas) {
    estadoMetas.hidden = true;
    estadoMetas.replaceChildren();
  }

  if (listaMetas) {
    listaMetas.hidden = false;
    listaMetas.setAttribute("aria-busy", "true");
    listaMetas.innerHTML = MF.skeleton({
      linhas: 4,
      rotulo: "Carregando metas",
    });
  }

  [totalMetas, metasAndamento, metasConcluidas, totalAcumulado].forEach(
    (elemento) => {
      if (elemento) {
        elemento.innerHTML = SKELETON_INLINE;
        elemento.setAttribute("aria-busy", "true");
      }
    },
  );
}

function mostrarErroMetas() {
  if (listaMetas) {
    listaMetas.hidden = true;
    listaMetas.removeAttribute("aria-busy");
  }

  [totalMetas, metasAndamento, metasConcluidas, totalAcumulado].forEach(
    (elemento) => {
      if (elemento) {
        elemento.textContent = "—";
        elemento.removeAttribute("aria-busy");
      }
    },
  );

  if (!estadoMetas) {
    return;
  }

  estadoMetas.hidden = false;
  estadoMetas.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar suas metas agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: () => carregarMetas(),
  });
}

async function carregarMetas() {
  if (carregandoMetas) {
    return;
  }

  carregandoMetas = true;
  mostrarCarregandoMetas();

  try {
    const dados = await MF.requisicao(API_METAS);
    metasCarregadas = Array.isArray(dados) ? dados : [];
    atualizarIndicadores();
    renderizarMetas();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroMetas();
  } finally {
    carregandoMetas = false;
  }
}

// =====================================================
// INDICADORES
// =====================================================

function atualizarIndicadores() {
  const total = metasCarregadas.length;
  const andamento = metasCarregadas.filter(
    (meta) => meta.status === "em_andamento",
  ).length;
  const concluidas = metasCarregadas.filter(
    (meta) => meta.status === "concluida",
  ).length;
  const acumulado = metasCarregadas.reduce(
    (soma, meta) => soma + Number(meta.valor_atual || 0),
    0,
  );

  const preencher = (elemento, texto) => {
    if (!elemento) {
      return;
    }
    elemento.textContent = texto;
    elemento.removeAttribute("aria-busy");
  };

  preencher(totalMetas, String(total));
  preencher(metasAndamento, String(andamento));
  preencher(metasConcluidas, String(concluidas));
  preencher(totalAcumulado, MF.moedaBRL(acumulado));
}

// =====================================================
// LISTAGEM
// =====================================================

function obterMeta(id) {
  return metasCarregadas.find((meta) => Number(meta.id_meta) === Number(id));
}

function criarBadgeStatus(status) {
  const badge = document.createElement("span");
  badge.className = "badge";

  if (status === "concluida") {
    badge.classList.add("badge-sucesso");
    badge.textContent = "Concluída";
  } else if (status === "cancelada") {
    badge.classList.add("badge-neutro");
    badge.textContent = "Cancelada";
  } else {
    badge.classList.add("badge-aviso");
    badge.textContent = "Em andamento";
  }

  return badge;
}

function criarBotaoAcao(rotulo, acao, id, classe) {
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = `btn btn-pequeno ${classe || "btn-secundario"}`;
  botao.dataset.acao = acao;
  botao.dataset.id = String(id);
  botao.textContent = rotulo;
  return botao;
}

function criarCartaoMeta(meta) {
  const id = Number(meta.id_meta);
  const status = meta.status || "em_andamento";
  const objetivo = Number(meta.valor_objetivo || 0);
  const atual = Number(meta.valor_atual || 0);
  const percentual = Math.max(
    0,
    Math.min(100, Number(meta.percentual_concluido || 0)),
  );
  const restante = Math.max(0, Number(meta.valor_restante || objetivo - atual));
  const concluida = status === "concluida";
  const cancelada = status === "cancelada";

  const card = document.createElement("article");
  card.className = "meta-card";
  card.dataset.id = String(id);
  card.dataset.status = status;
  if (concluida) {
    card.classList.add("meta-card-concluida");
  } else if (cancelada) {
    card.classList.add("meta-card-cancelada");
  }
  card.setAttribute("aria-labelledby", `titulo-meta-${id}`);

  const topo = document.createElement("div");
  topo.className = "meta-card-topo";

  const titulos = document.createElement("div");
  const nome = document.createElement("h3");
  nome.id = `titulo-meta-${id}`;
  nome.textContent = meta.nome || "Meta";
  const descricao = document.createElement("p");
  descricao.className = "meta-descricao";
  descricao.textContent = meta.descricao || "Sem descrição.";
  titulos.append(nome, descricao);

  topo.append(titulos, criarBadgeStatus(status));
  card.appendChild(topo);

  if (concluida) {
    const aviso = document.createElement("p");
    aviso.className = "meta-parabens";
    aviso.innerHTML = '<span aria-hidden="true">✓</span> Objetivo alcançado!';
    card.appendChild(aviso);
  }

  const valores = document.createElement("div");
  valores.className = "meta-valores";

  const blocoAtual = document.createElement("div");
  const rotuloAtual = document.createElement("span");
  rotuloAtual.textContent = "Já acumulado";
  const valorAtual = document.createElement("strong");
  valorAtual.textContent = MF.moedaBRL(atual);
  blocoAtual.append(rotuloAtual, valorAtual);

  const blocoObjetivo = document.createElement("div");
  const rotuloObjetivo = document.createElement("span");
  rotuloObjetivo.textContent = "Objetivo";
  const valorObjetivo = document.createElement("strong");
  valorObjetivo.textContent = MF.moedaBRL(objetivo);
  blocoObjetivo.append(rotuloObjetivo, valorObjetivo);

  valores.append(blocoAtual, blocoObjetivo);
  card.appendChild(valores);

  const progressoInfo = document.createElement("div");
  progressoInfo.className = "meta-progresso-info";
  const progressoRotulo = document.createElement("span");
  progressoRotulo.textContent = "Progresso";
  const progressoValor = document.createElement("strong");
  progressoValor.textContent = `${percentual.toFixed(1)}%`;
  progressoInfo.append(progressoRotulo, progressoValor);
  card.appendChild(progressoInfo);

  const barra = document.createElement("div");
  barra.className = "meta-progresso";
  barra.setAttribute("role", "progressbar");
  barra.setAttribute("aria-label", `Progresso da meta ${meta.nome || ""}`);
  barra.setAttribute("aria-valuemin", "0");
  barra.setAttribute("aria-valuemax", "100");
  barra.setAttribute("aria-valuenow", String(Math.round(percentual)));
  barra.setAttribute(
    "aria-valuetext",
    `${percentual.toFixed(1)}% concluído`,
  );
  const preenchimento = document.createElement("span");
  preenchimento.className = "meta-progresso-preenchida";
  preenchimento.style.width = `${percentual}%`;
  barra.appendChild(preenchimento);
  card.appendChild(barra);

  const detalhes = document.createElement("div");
  detalhes.className = "meta-detalhes";
  const restanteTexto = document.createElement("span");
  restanteTexto.textContent = concluida
    ? "Meta concluída"
    : `Faltam: ${MF.moedaBRL(restante)}`;
  const prazoTexto = document.createElement("span");
  prazoTexto.textContent = meta.data_limite
    ? `Prazo: ${formatarData(meta.data_limite)}`
    : "Sem prazo definido";
  detalhes.append(restanteTexto, prazoTexto);
  card.appendChild(detalhes);

  const acoes = document.createElement("div");
  acoes.className = "meta-acoes";

  if (status === "em_andamento") {
    acoes.appendChild(
      criarBotaoAcao("Adicionar valor", "adicionar", id, "btn-primario"),
    );
    acoes.appendChild(criarBotaoAcao("Editar", "editar", id));
    acoes.appendChild(
      criarBotaoAcao("Cancelar meta", "cancelar", id, "meta-btn-perigo"),
    );
  }

  acoes.appendChild(criarBotaoAcao("Ver histórico", "historico", id));
  acoes.appendChild(
    criarBotaoAcao("Excluir", "excluir", id, "meta-btn-perigo"),
  );

  card.appendChild(acoes);
  return card;
}

function renderizarMetas() {
  if (!listaMetas || !estadoMetas) {
    return;
  }

  const filtro = filtroStatus ? filtroStatus.value : "todas";
  listaMetas.replaceChildren();
  listaMetas.removeAttribute("aria-busy");
  listaMetas.hidden = false;
  estadoMetas.replaceChildren();
  estadoMetas.hidden = true;

  if (metasCarregadas.length === 0) {
    listaMetas.hidden = true;
    estadoMetas.hidden = false;
    estadoMetas.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma meta por aqui ainda.",
      descricao:
        "Crie seu primeiro objetivo e eu acompanho cada passo com você.",
      acao: {
        rotulo: "Criar meta",
        aoClicar: () => abrirNovaMeta(),
      },
    });
    return;
  }

  const metasFiltradas = metasCarregadas.filter(
    (meta) => filtro === "todas" || meta.status === filtro,
  );

  if (metasFiltradas.length === 0) {
    listaMetas.hidden = true;
    estadoMetas.hidden = false;
    estadoMetas.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma meta com esse filtro.",
      descricao:
        "Troque o filtro para ver outras metas ou cadastre um novo objetivo.",
      acao: {
        rotulo: "Ver todas as metas",
        aoClicar: () => {
          if (filtroStatus) {
            filtroStatus.value = "todas";
          }
          renderizarMetas();
        },
      },
    });
    return;
  }

  const fragmento = document.createDocumentFragment();
  metasFiltradas.forEach((meta) => {
    fragmento.appendChild(criarCartaoMeta(meta));
  });
  listaMetas.appendChild(fragmento);
}

// =====================================================
// DIÁLOGO DE META (CRIAR / EDITAR)
// =====================================================

function abrirNovaMeta() {
  limparAlerta();
  formMeta.reset();
  limparErrosMeta();

  metaEmEdicao = null;
  campoIdMeta.value = "";
  tituloModalMeta.textContent = "Nova meta financeira";
  btnSalvarMeta.textContent = "Salvar meta";
  campoValorAtual.value = "0";
  campoValorAtual.disabled = false;
  campoDataInicio.value = dataHoje();

  MF.abrirDialogo(modalMeta, { focoInicial: "#nomeMeta" });
}

function abrirEditarMeta(meta) {
  limparAlerta();
  formMeta.reset();
  limparErrosMeta();

  metaEmEdicao = meta.id_meta;
  campoIdMeta.value = String(meta.id_meta);
  tituloModalMeta.textContent = "Editar meta";
  btnSalvarMeta.textContent = "Salvar alterações";

  campoNomeMeta.value = meta.nome || "";
  campoDescricaoMeta.value = meta.descricao || "";
  campoValorObjetivo.value = Number(meta.valor_objetivo || 0).toFixed(2);
  campoValorAtual.value = Number(meta.valor_atual || 0).toFixed(2);
  campoValorAtual.disabled = true;
  campoDataInicio.value = String(meta.data_inicio || "").slice(0, 10);
  campoDataLimite.value = meta.data_limite
    ? String(meta.data_limite).slice(0, 10)
    : "";

  MF.abrirDialogo(modalMeta, { focoInicial: "#nomeMeta" });
}

function fecharModalMeta() {
  MF.fecharDialogo(modalMeta);
}

btnNovaMeta.addEventListener("click", () => {
  limparAlerta();
  abrirNovaMeta();
});

btnFecharModalMeta.addEventListener("click", fecharModalMeta);
btnCancelarMeta.addEventListener("click", fecharModalMeta);

modalMeta.addEventListener("click", (evento) => {
  if (evento.target === modalMeta) {
    fecharModalMeta();
  }
});

modalMeta.addEventListener("close", () => {
  formMeta.reset();
  limparErrosMeta();
  campoValorAtual.disabled = false;
  metaEmEdicao = null;
});

[
  [campoNomeMeta, errosMeta.nome],
  [campoValorObjetivo, errosMeta.valorObjetivo],
  [campoValorAtual, errosMeta.valorAtual],
  [campoDataInicio, errosMeta.dataInicio],
  [campoDataLimite, errosMeta.dataLimite],
].forEach(([campo, erro]) => {
  campo.addEventListener("input", () => definirErroCampo(campo, erro, ""));
  campo.addEventListener("change", () => definirErroCampo(campo, erro, ""));
});

formMeta.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosMeta();

  let primeiroInvalido = null;
  const marcarInvalido = (campo, elementoErro, mensagem) => {
    definirErroCampo(campo, elementoErro, mensagem);
    primeiroInvalido = primeiroInvalido || campo;
  };

  const nome = campoNomeMeta.value.trim();
  if (!nome) {
    marcarInvalido(campoNomeMeta, errosMeta.nome, "Informe o nome da meta.");
  } else if (nome.length > 100) {
    marcarInvalido(campoNomeMeta, errosMeta.nome, "Use no máximo 100 caracteres.");
  }

  const objetivoBruto = campoValorObjetivo.value.trim();
  const objetivo = Number(objetivoBruto);
  if (!objetivoBruto || !Number.isFinite(objetivo) || objetivo <= 0) {
    marcarInvalido(
      campoValorObjetivo,
      errosMeta.valorObjetivo,
      "Informe um valor maior que zero.",
    );
  } else if (!REGEX_MONETARIO.test(objetivoBruto)) {
    marcarInvalido(
      campoValorObjetivo,
      errosMeta.valorObjetivo,
      "Use no máximo 2 casas decimais.",
    );
  } else if (objetivo > VALOR_MAXIMO) {
    marcarInvalido(
      campoValorObjetivo,
      errosMeta.valorObjetivo,
      `O valor máximo é ${VALOR_MAXIMO_TEXTO}.`,
    );
  }

  const dados = {
    nome,
    descricao: campoDescricaoMeta.value.trim(),
    valor_objetivo: objetivo,
    data_inicio: campoDataInicio.value,
    data_limite: campoDataLimite.value || null,
  };

  if (!metaEmEdicao) {
    const atualBruto = campoValorAtual.value.trim() || "0";
    const atual = Number(atualBruto);
    if (!Number.isFinite(atual) || atual < 0) {
      marcarInvalido(
        campoValorAtual,
        errosMeta.valorAtual,
        "O valor já acumulado não pode ser negativo.",
      );
    } else if (!REGEX_MONETARIO.test(atualBruto)) {
      marcarInvalido(
        campoValorAtual,
        errosMeta.valorAtual,
        "Use no máximo 2 casas decimais.",
      );
    } else if (atual > VALOR_MAXIMO) {
      marcarInvalido(
        campoValorAtual,
        errosMeta.valorAtual,
        `O valor máximo é ${VALOR_MAXIMO_TEXTO}.`,
      );
    }
    dados.valor_atual = atual;
  }

  if (!dados.data_inicio) {
    marcarInvalido(
      campoDataInicio,
      errosMeta.dataInicio,
      "Informe a data de início.",
    );
  }

  if (dados.data_limite && dados.data_inicio && dados.data_limite < dados.data_inicio) {
    marcarInvalido(
      campoDataLimite,
      errosMeta.dataLimite,
      "O prazo final não pode ser anterior à data de início.",
    );
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  btnSalvarMeta.disabled = true;
  btnSalvarMeta.setAttribute("aria-busy", "true");
  btnSalvarMeta.textContent = "Salvando...";

  try {
    const id = metaEmEdicao;
    await MF.requisicao(id ? `${API_METAS}/${id}` : API_METAS, {
      method: id ? "PUT" : "POST",
      body: id ? { ...dados } : dados,
    });

    fecharModalMeta();
    mostrarStatus(
      id ? "Meta atualizada com sucesso." : "Meta cadastrada com sucesso.",
    );
    await carregarMetas();

    if (id) {
      const botaoEditar = listaMetas.querySelector(
        `button[data-acao="editar"][data-id="${id}"]`,
      );
      if (botaoEditar) {
        botaoEditar.focus();
        return;
      }
    }

    if (tituloMetas) {
      tituloMetas.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui salvar sua meta agora. Seus dados continuam aqui — tente novamente.";
    mensagemMeta.textContent = mensagem;
    mensagemMeta.hidden = false;
  } finally {
    btnSalvarMeta.disabled = false;
    btnSalvarMeta.removeAttribute("aria-busy");
    btnSalvarMeta.textContent = metaEmEdicao
      ? "Salvar alterações"
      : "Salvar meta";
  }
});

// =====================================================
// ADICIONAR VALOR
// =====================================================

function abrirAdicionarValor(meta) {
  limparAlerta();
  formAdicionar.reset();
  limparErrosAdicionar();

  metaParaAdicionar = meta;
  nomeMetaAdicionar.textContent = meta.nome || "Meta";
  MF.abrirDialogo(modalAdicionar, { focoInicial: "#valorAdicionar" });
}

function fecharModalAdicionar() {
  MF.fecharDialogo(modalAdicionar);
}

btnFecharModalAdicionar.addEventListener("click", fecharModalAdicionar);
btnCancelarAdicionar.addEventListener("click", fecharModalAdicionar);

modalAdicionar.addEventListener("click", (evento) => {
  if (evento.target === modalAdicionar) {
    fecharModalAdicionar();
  }
});

modalAdicionar.addEventListener("close", () => {
  formAdicionar.reset();
  limparErrosAdicionar();
  metaParaAdicionar = null;
});

campoValorAdicionar.addEventListener("input", () => {
  definirErroCampo(campoValorAdicionar, erroValorAdicionar, "");
});

formAdicionar.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosAdicionar();

  const bruto = campoValorAdicionar.value.trim();
  const valor = Number(bruto);

  const marcarInvalido = (mensagem) => {
    definirErroCampo(campoValorAdicionar, erroValorAdicionar, mensagem);
    campoValorAdicionar.focus();
  };

  if (!bruto || !Number.isFinite(valor) || valor <= 0) {
    marcarInvalido("Informe um valor maior que zero.");
    return;
  }

  if (!REGEX_MONETARIO.test(bruto)) {
    marcarInvalido("Use no máximo 2 casas decimais.");
    return;
  }

  if (valor > VALOR_MAXIMO) {
    marcarInvalido(`O valor máximo é ${VALOR_MAXIMO_TEXTO}.`);
    return;
  }

  if (metaParaAdicionar) {
    const restante = Number(
      metaParaAdicionar.valor_restante !== undefined
        ? metaParaAdicionar.valor_restante
        : Number(metaParaAdicionar.valor_objetivo) -
            Number(metaParaAdicionar.valor_atual),
    );
    if (valor > restante) {
      marcarInvalido(
        `O valor excede o que falta para a meta (${MF.moedaBRL(restante)}).`,
      );
      return;
    }
  }

  const meta = metaParaAdicionar;
  if (!meta) {
    return;
  }

  btnSalvarAdicionar.disabled = true;
  btnSalvarAdicionar.setAttribute("aria-busy", "true");
  btnSalvarAdicionar.textContent = "Adicionando...";

  try {
    await MF.requisicao(`${API_METAS}/${meta.id_meta}/adicionar`, {
      method: "PATCH",
      body: { valor },
    });

    fecharModalAdicionar();
    mostrarStatus("Valor adicionado com sucesso.");
    await carregarMetas();

    const botaoAdicionar = listaMetas.querySelector(
      `button[data-acao="adicionar"][data-id="${meta.id_meta}"]`,
    );
    if (botaoAdicionar) {
      botaoAdicionar.focus();
    } else {
      const botaoHistorico = listaMetas.querySelector(
        `button[data-acao="historico"][data-id="${meta.id_meta}"]`,
      );
      if (botaoHistorico) {
        botaoHistorico.focus();
      } else if (tituloMetas) {
        tituloMetas.focus();
      }
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui adicionar o valor agora. Tente novamente.";
    mensagemAdicionar.textContent = mensagem;
    mensagemAdicionar.hidden = false;
  } finally {
    btnSalvarAdicionar.disabled = false;
    btnSalvarAdicionar.removeAttribute("aria-busy");
    btnSalvarAdicionar.textContent = "Adicionar valor";
  }
});

// =====================================================
// HISTÓRICO DE CONTRIBUIÇÕES
// =====================================================

function renderizarHistorico(historico) {
  listaHistorico.replaceChildren();

  if (historico.length === 0) {
    listaHistorico.innerHTML = MF.estadoVazio({
      titulo: "Ainda não há contribuições.",
      descricao:
        "Quando você adicionar valor a esta meta, cada contribuição aparece aqui.",
      ilustracao: "assets/mascote/leon-vazio.svg",
    });
    return;
  }

  historico.forEach((item) => {
    const registro = document.createElement("article");
    registro.className = "meta-historico-item";

    const info = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent = "Contribuição";
    const data = document.createElement("span");
    data.textContent = formatarDataHora(item.data_contribuicao);
    info.append(titulo, data);

    const valor = document.createElement("strong");
    valor.className = "meta-historico-valor";
    valor.textContent = `+ ${MF.moedaBRL(item.valor_adicionado)}`;

    registro.append(info, valor);
    listaHistorico.appendChild(registro);
  });
}

async function carregarHistorico(meta) {
  if (!meta) {
    return;
  }

  listaHistorico.innerHTML = MF.skeleton({
    linhas: 3,
    rotulo: "Carregando histórico de contribuições",
  });

  try {
    const resultado = await MF.requisicao(`${API_METAS}/${meta.id_meta}/historico`);
    const historico =
      resultado && Array.isArray(resultado.historico) ? resultado.historico : [];
    const total = historico.reduce(
      (soma, item) => soma + Number(item.valor_adicionado || 0),
      0,
    );

    quantidadeContribuicoes.textContent = String(historico.length);
    totalContribuicoes.textContent = MF.moedaBRL(total);
    renderizarHistorico(historico);
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    quantidadeContribuicoes.textContent = "—";
    totalContribuicoes.textContent = "—";
    listaHistorico.innerHTML = MF.estadoErro({
      titulo: "Não consegui carregar o histórico agora.",
      descricao: "Verifique sua conexão e tente novamente.",
      aoTentarNovamente: () => carregarHistorico(meta),
    });
  }
}

async function abrirHistorico(meta, origem) {
  limparAlerta();
  nomeMetaHistorico.textContent = meta.nome || "Meta";
  quantidadeContribuicoes.textContent = "0";
  totalContribuicoes.textContent = MF.moedaBRL(0);
  MF.abrirDialogo(modalHistorico, {
    origem,
    focoInicial: "#btnFecharHistorico",
  });
  await carregarHistorico(meta);
}

function fecharHistorico() {
  MF.fecharDialogo(modalHistorico);
}

btnFecharHistorico.addEventListener("click", fecharHistorico);
btnFecharHistoricoRodape.addEventListener("click", fecharHistorico);

modalHistorico.addEventListener("click", (evento) => {
  if (evento.target === modalHistorico) {
    fecharHistorico();
  }
});

modalHistorico.addEventListener("close", () => {
  if (listaHistorico) {
    listaHistorico.replaceChildren();
  }
});

// =====================================================
// CANCELAR E EXCLUIR
// =====================================================

async function cancelarMeta(meta) {
  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: "Cancelar esta meta?",
    descricao: `"${meta.nome || "Meta"}" será marcada como cancelada e não receberá novos valores.`,
    rotuloConfirmar: "Sim, cancelar meta",
    rotuloCancelar: "Voltar",
  });

  if (!confirmado) {
    return;
  }

  try {
    await MF.requisicao(`${API_METAS}/${meta.id_meta}/cancelar`, {
      method: "PATCH",
    });
    mostrarStatus("Meta cancelada com sucesso.");
    await carregarMetas();
    if (tituloMetas) {
      tituloMetas.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarAlerta(
      "Não consegui cancelar essa meta agora. Tente novamente em instantes.",
    );
  }
}

async function excluirMeta(meta) {
  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: "Excluir esta meta?",
    descricao: `"${meta.nome || "Meta"}" será excluída permanentemente. Essa ação não poderá ser desfeita.`,
    rotuloConfirmar: "Sim, excluir",
    rotuloCancelar: "Voltar",
  });

  if (!confirmado) {
    return;
  }

  try {
    await MF.requisicao(`${API_METAS}/${meta.id_meta}`, { method: "DELETE" });
    mostrarStatus("Meta excluída com sucesso.");
    await carregarMetas();
    if (tituloMetas) {
      tituloMetas.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarAlerta(
      "Não consegui excluir essa meta agora. Tente novamente em instantes.",
    );
  }
}

// =====================================================
// AÇÕES DOS CARTÕES
// =====================================================

listaMetas.addEventListener("click", async (evento) => {
  const botao = evento.target.closest("button[data-acao]");
  if (!botao) {
    return;
  }

  const acao = botao.dataset.acao;
  const id = Number(botao.dataset.id);
  const meta = obterMeta(id);

  if (!meta) {
    return;
  }

  if (acao === "adicionar") {
    abrirAdicionarValor(meta);
    return;
  }

  if (acao === "editar") {
    abrirEditarMeta(meta);
    return;
  }

  if (acao === "historico") {
    await abrirHistorico(meta, botao);
    return;
  }

  if (acao === "cancelar") {
    await cancelarMeta(meta);
    return;
  }

  if (acao === "excluir") {
    await excluirMeta(meta);
  }
});

if (filtroStatus) {
  filtroStatus.addEventListener("change", renderizarMetas);
}

// =====================================================
// SAÍDA
// =====================================================

if (btnSair && modalSair) {
  btnSair.addEventListener("click", () => {
    erroSair.textContent = "";
    erroSair.hidden = true;
    btnConfirmarSair.disabled = false;
    btnConfirmarSair.textContent = "Sim, sair";
    btnConfirmarSair.removeAttribute("aria-busy");
    MF.abrirDialogo(modalSair, { focoInicial: "#btnCancelarSair" });
  });

  btnCancelarSair.addEventListener("click", () => MF.fecharDialogo(modalSair));

  modalSair.addEventListener("click", (evento) => {
    if (evento.target === modalSair) {
      MF.fecharDialogo(modalSair);
    }
  });

  btnConfirmarSair.addEventListener("click", async () => {
    btnConfirmarSair.disabled = true;
    btnConfirmarSair.setAttribute("aria-busy", "true");
    btnConfirmarSair.textContent = "Saindo...";
    erroSair.hidden = true;

    try {
      await MF.requisicao("/api/auth/logout", { method: "POST" });
      window.location.replace("/entrar.html");
    } catch (erro) {
      if (erro && erro.status === 401) {
        return;
      }

      erroSair.textContent =
        "Não foi possível encerrar a sessão. Tente novamente.";
      erroSair.hidden = false;
      btnConfirmarSair.disabled = false;
      btnConfirmarSair.removeAttribute("aria-busy");
      btnConfirmarSair.textContent = "Sim, sair";
    }
  });
}

// =====================================================
// INICIALIZAÇÃO
// =====================================================

carregarMetas();
