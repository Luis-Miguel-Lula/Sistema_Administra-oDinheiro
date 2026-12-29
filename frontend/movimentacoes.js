/* =========================================================
   Leon$ — Movimentações
   Usa MF.requisicao, MF.moedaBRL, MF.dataBR, MF.numeroMonetario,
   MF.estados e MF.dialogos. Sem alert()/confirm().
   ========================================================= */

const $ = (id) => document.getElementById(id);

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';

const LIMITE_ARQUIVO_BYTES = 2 * 1024 * 1024;

const statusPagina = $("statusPagina");
const alertaPagina = $("alertaPagina");
const estadoMovimentacoes = $("estadoMovimentacoes");
const tabelaWrap = $("tabelaWrap");
const tabelaMovimentacoes = $("tabelaMovimentacoes");
const totalReceitas = $("totalReceitas");
const totalDespesas = $("totalDespesas");
const resultado = $("resultado");

const formMovimentacao = $("formMovimentacao");
const modalMovimentacao = $("modalMovimentacao");
const tituloModal = $("tituloModal");
const btnSalvarMov = $("btnSalvarMov");
const btnCancelarMov = $("btnCancelarMov");
const fecharModalBtn = $("fecharModal");
const erroFormMov = $("erroFormMov");

const campoDescricao = $("descricao");
const campoTipo = $("tipo");
const campoValor = $("valor");
const campoConta = $("conta");
const campoCategoria = $("categoria");
const campoFonte = $("campoFonte");
const campoFonteRenda = $("fonteRenda");
const campoDataLancamento = $("dataLancamento");
const campoDataVencimento = $("dataVencimento");
const campoStatus = $("status");
const campoPagamento = $("campoPagamento");
const campoDataPagamento = $("dataPagamento");
const campoObservacao = $("observacao");

const erroDescricao = $("erroDescricao");
const erroValor = $("erroValor");
const erroConta = $("erroConta");
const erroDataLancamento = $("erroDataLancamento");

const modalImportar = $("modalImportar");
const formImportar = $("formImportar");
const camposImportar = $("camposImportar");
const importarConta = $("importarConta");
const importarArquivo = $("importarArquivo");
const erroImportarConta = $("erroImportarConta");
const erroImportarArquivo = $("erroImportarArquivo");
const erroImportar = $("erroImportar");
const resultadoImportar = $("resultadoImportar");
const btnImportar = $("btnImportar");
const btnCancelarImportar = $("btnCancelarImportar");
const fecharImportarBtn = $("fecharModalImportar");

const filtroTipo = $("filtroTipo");
const filtroStatus = $("filtroStatus");

const modalSair = $("modalSair");
const btnSair = $("btnSair");
const btnCancelarSaida = $("btnCancelarSaida");
const btnConfirmarSaida = $("btnConfirmarSaida");
const erroSair = $("erroSair");

let contas = [];
let categorias = [];
let fontes = [];
let movimentacoes = [];
let editando = null;
let carregandoTudo = false;
let carregandoLista = false;
let importando = false;

// MÁSCARA MONETÁRIA

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) {
    return "";
  }

  return MF.moedaBRL(Number(digitos) / 100);
}

function formatarValorExistente(valor) {
  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    return "";
  }

  const centavos = Math.round(numero * 100);

  return formatarEntradaMoeda(String(centavos));
}

// DATA

function dataAtual() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

// FEEDBACK DA PÁGINA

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

function mostrarAlerta(mensagem, opcoes = {}) {
  if (!alertaPagina) {
    return;
  }

  alertaPagina.replaceChildren();
  const texto = document.createElement("span");
  texto.textContent = mensagem;
  alertaPagina.appendChild(texto);

  if (opcoes.href && opcoes.rotulo) {
    const link = document.createElement("a");
    link.href = opcoes.href;
    link.textContent = opcoes.rotulo;
    link.className = "alerta-link";
    alertaPagina.appendChild(link);
  }

  alertaPagina.hidden = false;
}

// VALIDAÇÃO INLINE

function definirErroCampo(campo, elementoErro, mensagem) {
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

function limparErroCampo(campo, elementoErro) {
  definirErroCampo(campo, elementoErro, "");
}

function limparErrosMov() {
  limparErroCampo(campoDescricao, erroDescricao);
  limparErroCampo(campoValor, erroValor);
  limparErroCampo(campoConta, erroConta);
  limparErroCampo(campoDataLancamento, erroDataLancamento);

  if (erroFormMov) {
    erroFormMov.textContent = "";
    erroFormMov.hidden = true;
  }
}

// DADOS AUXILIARES

function preencherSelectContas() {
  campoConta.replaceChildren();

  const opcaoInicial = document.createElement("option");
  opcaoInicial.value = "";
  opcaoInicial.textContent = "Selecione uma conta";
  campoConta.appendChild(opcaoInicial);

  contas.forEach((conta) => {
    const opcao = document.createElement("option");
    opcao.value = String(conta.id_conta);
    opcao.textContent = conta.nome;
    campoConta.appendChild(opcao);
  });
}

function preencherSelectImportarConta() {
  if (!importarConta) {
    return;
  }

  const selecionada = importarConta.value;
  importarConta.replaceChildren();

  const inicial = document.createElement("option");
  inicial.value = "";
  inicial.textContent = "Selecione uma conta ativa";
  importarConta.appendChild(inicial);

  contas.forEach((conta) => {
    const opcao = document.createElement("option");
    opcao.value = String(conta.id_conta);
    opcao.textContent = conta.nome;
    importarConta.appendChild(opcao);
  });

  if (
    selecionada &&
    contas.some((conta) => String(conta.id_conta) === selecionada)
  ) {
    importarConta.value = selecionada;
  }
}

function atualizarCategorias() {
  campoCategoria.replaceChildren();

  const opcao = document.createElement("option");
  opcao.value = "";
  opcao.textContent = "Sem categoria";
  campoCategoria.appendChild(opcao);

  const tipoSelecionado = campoTipo.value;

  categorias
    .filter((categoria) => categoria.tipo === tipoSelecionado)
    .forEach((categoria) => {
      const item = document.createElement("option");
      item.value = String(categoria.id_categoria);
      item.textContent = categoria.nome;
      campoCategoria.appendChild(item);
    });
}

function atualizarFontes() {
  const ehReceita = campoTipo.value === "receita";
  campoFonte.hidden = !ehReceita;

  campoFonteRenda.replaceChildren();

  const opcao = document.createElement("option");
  opcao.value = "";
  opcao.textContent = "Não informada";
  campoFonteRenda.appendChild(opcao);

  if (!ehReceita) {
    return;
  }

  fontes.forEach((fonte) => {
    const item = document.createElement("option");
    item.value = String(fonte.id_fonte_renda);
    item.textContent = fonte.nome;
    campoFonteRenda.appendChild(item);
  });
}

function atualizarPagamento() {
  const pago = campoStatus.value === "pago";
  campoPagamento.hidden = !pago;

  if (pago && !campoDataPagamento.value) {
    campoDataPagamento.value = campoDataLancamento.value;
  }
}

async function carregarDadosAuxiliares() {
  const [listaContas, listaCategorias, listaFontes] = await Promise.all([
    MF.requisicao("/api/contas"),
    MF.requisicao("/api/lancamentos/categorias"),
    MF.requisicao("/api/lancamentos/fontes-renda"),
  ]);

  contas = Array.isArray(listaContas)
    ? listaContas.filter((conta) => conta.status === "ativa")
    : [];
  categorias = Array.isArray(listaCategorias) ? listaCategorias : [];
  fontes = Array.isArray(listaFontes) ? listaFontes : [];

  preencherSelectContas();
  preencherSelectImportarConta();
  atualizarCategorias();
  atualizarFontes();
}

// ESTADOS DA LISTA E DO RESUMO

function mostrarCarregandoMovimentacoes() {
  if (estadoMovimentacoes) {
    estadoMovimentacoes.hidden = true;
    estadoMovimentacoes.replaceChildren();
  }

  if (tabelaWrap) {
    tabelaWrap.hidden = false;
  }

  if (tabelaMovimentacoes) {
    tabelaMovimentacoes.setAttribute("aria-busy", "true");
    tabelaMovimentacoes.innerHTML =
      `<tr class="mov-linha-carregando"><td colspan="7">` +
      MF.skeleton({ linhas: 3, rotulo: "Carregando movimentações" }) +
      `</td></tr>`;
  }

  [totalReceitas, totalDespesas, resultado].forEach((elemento) => {
    if (!elemento) {
      return;
    }

    elemento.innerHTML = SKELETON_INLINE;
    elemento.setAttribute("aria-busy", "true");
  });
}

function mostrarErroMovimentacoes() {
  if (tabelaWrap) {
    tabelaWrap.hidden = true;
  }

  if (tabelaMovimentacoes) {
    tabelaMovimentacoes.replaceChildren();
    tabelaMovimentacoes.removeAttribute("aria-busy");
  }

  [totalReceitas, totalDespesas, resultado].forEach((elemento) => {
    if (!elemento) {
      return;
    }

    elemento.textContent = "—";
    elemento.removeAttribute("aria-busy");
  });

  if (!estadoMovimentacoes) {
    return;
  }

  estadoMovimentacoes.hidden = false;
  estadoMovimentacoes.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar suas movimentações agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: iniciarAplicacao,
  });
}

function atualizarResumo() {
  const pagas = movimentacoes.filter((item) => item.status === "pago");

  const receitas = pagas
    .filter((item) => item.tipo === "receita")
    .reduce((soma, item) => soma + Number(item.valor || 0), 0);

  const despesas = pagas
    .filter((item) => item.tipo === "despesa")
    .reduce((soma, item) => soma + Number(item.valor || 0), 0);

  if (totalReceitas) {
    totalReceitas.textContent = MF.moedaBRL(receitas);
    totalReceitas.removeAttribute("aria-busy");
  }

  if (totalDespesas) {
    totalDespesas.textContent = MF.moedaBRL(despesas);
    totalDespesas.removeAttribute("aria-busy");
  }

  if (resultado) {
    resultado.textContent = MF.moedaBRL(receitas - despesas);
    resultado.removeAttribute("aria-busy");
  }
}

function criarCelula(rotulo, classeTd, conteudo, classeConteudo) {
  const td = document.createElement("td");
  if (classeTd) {
    td.className = classeTd;
  }

  const rotuloEl = document.createElement("span");
  rotuloEl.className = "celula-rotulo";
  rotuloEl.textContent = rotulo;

  const conteudoEl = document.createElement("span");
  conteudoEl.className =
    "celula-conteudo" + (classeConteudo ? ` ${classeConteudo}` : "");

  if (conteudo instanceof Node) {
    conteudoEl.appendChild(conteudo);
  } else {
    conteudoEl.textContent = conteudo === null || conteudo === undefined ? "" : String(conteudo);
  }

  td.append(rotuloEl, conteudoEl);
  return td;
}

function criarEtiquetaStatus(status) {
  const etiqueta = document.createElement("span");
  const mapa = {
    pago: { rotulo: "Pago", classe: "badge badge-sucesso" },
    pendente: { rotulo: "Pendente", classe: "badge badge-aviso" },
    cancelado: { rotulo: "Cancelado", classe: "badge badge-neutro" },
  };
  const dados = mapa[status] || {
    rotulo: status || "—",
    classe: "badge badge-neutro",
  };

  etiqueta.className = dados.classe;
  etiqueta.textContent = dados.rotulo;
  return etiqueta;
}

function criarLinhaMovimentacao(item) {
  const tr = document.createElement("tr");
  tr.className = "mov-linha";

  const ehReceita = item.tipo === "receita";
  const detalhe =
    item.fonte_renda || item.categoria || "Sem categoria";

  tr.appendChild(
    criarCelula("Descrição", "celula-descricao", item.descricao || "Movimentação"),
  );
  tr.appendChild(criarCelula("Categoria / Fonte", "celula-detalhe", detalhe));
  tr.appendChild(criarCelula("Conta", "celula-conta", item.conta || "—"));
  tr.appendChild(
    criarCelula(
      "Data",
      "celula-data",
      MF.dataBR(item.data_lancamento) || "—",
    ),
  );
  tr.appendChild(
    criarCelula(
      "Valor",
      `celula-valor ${ehReceita ? "valor-positivo" : "valor-negativo"}`,
      `${ehReceita ? "+" : "-"} ${MF.moedaBRL(item.valor)}`,
    ),
  );
  tr.appendChild(
    criarCelula(
      "Situação",
      "celula-status",
      criarEtiquetaStatus(item.status),
    ),
  );

  const tdAcoes = document.createElement("td");
  tdAcoes.className = "celula-acoes";

  const rotuloAcoes = document.createElement("span");
  rotuloAcoes.className = "celula-rotulo";
  rotuloAcoes.textContent = "Ações";

  const acoes = document.createElement("span");
  acoes.className = "celula-conteudo celula-acoes-conteudo";

  if (item.status !== "cancelado") {
    const editar = document.createElement("button");
    editar.type = "button";
    editar.className = "btn btn-secundario btn-pequeno";
    editar.textContent = "Editar";
    editar.addEventListener("click", () => abrirEdicao(item));

    const cancelar = document.createElement("button");
    cancelar.type = "button";
    cancelar.className = "btn btn-secundario btn-pequeno mov-btn-cancelar";
    cancelar.textContent = "Cancelar";
    cancelar.addEventListener("click", () =>
      cancelarMovimentacao(item.id_lancamento),
    );

    acoes.append(editar, cancelar);
  } else {
    const traco = document.createElement("span");
    traco.textContent = "—";
    acoes.appendChild(traco);
  }

  tdAcoes.append(rotuloAcoes, acoes);
  tr.appendChild(tdAcoes);

  return tr;
}

function limparFiltros() {
  filtroTipo.value = "";
  filtroStatus.value = "";
  carregarMovimentacoes();
}

function renderizarMovimentacoes() {
  if (!tabelaMovimentacoes) {
    return;
  }

  tabelaMovimentacoes.replaceChildren();
  tabelaMovimentacoes.removeAttribute("aria-busy");

  if (movimentacoes.length === 0) {
    if (tabelaWrap) {
      tabelaWrap.hidden = true;
    }

    if (estadoMovimentacoes) {
      const filtrosAtivos = Boolean(filtroTipo.value || filtroStatus.value);
      estadoMovimentacoes.hidden = false;
      estadoMovimentacoes.innerHTML = filtrosAtivos
        ? MF.estadoVazio({
            titulo: "Nenhuma movimentação com esses filtros.",
            descricao:
              "Ajuste o tipo ou a situação para ver outros lançamentos.",
            acao: {
              rotulo: "Limpar filtros",
              aoClicar: limparFiltros,
            },
          })
        : MF.estadoVazio({
            titulo: "Seu caderno está em branco.",
            descricao:
              "Registre sua primeira movimentação e eu mostro como seu saldo fica.",
            acao: {
              rotulo: "Registrar movimentação",
              aoClicar: () => abrirModal("despesa"),
            },
          });
    }

    return;
  }

  if (estadoMovimentacoes) {
    estadoMovimentacoes.hidden = true;
    estadoMovimentacoes.replaceChildren();
  }

  if (tabelaWrap) {
    tabelaWrap.hidden = false;
  }

  movimentacoes.forEach((item) => {
    tabelaMovimentacoes.appendChild(criarLinhaMovimentacao(item));
  });
}

async function consultarMovimentacoes() {
  const parametros = new URLSearchParams();

  if (filtroTipo.value) {
    parametros.set("tipo", filtroTipo.value);
  }

  if (filtroStatus.value) {
    parametros.set("status", filtroStatus.value);
  }

  const consulta = parametros.toString();
  const dados = await MF.requisicao(
    consulta ? `/api/lancamentos?${consulta}` : "/api/lancamentos",
  );

  movimentacoes = Array.isArray(dados) ? dados : [];
  renderizarMovimentacoes();
  atualizarResumo();
}

async function carregarMovimentacoes() {
  if (carregandoLista) {
    return;
  }

  carregandoLista = true;
  limparAlerta();
  mostrarCarregandoMovimentacoes();

  try {
    await consultarMovimentacoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroMovimentacoes();
  } finally {
    carregandoLista = false;
  }
}

async function iniciarAplicacao() {
  if (carregandoTudo) {
    return;
  }

  carregandoTudo = true;
  limparAlerta();
  mostrarCarregandoMovimentacoes();

  try {
    await carregarDadosAuxiliares();
    await consultarMovimentacoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroMovimentacoes();
  } finally {
    carregandoTudo = false;
  }
}

// DIÁLOGO DE CADASTRO E EDIÇÃO

function limparFormularioMovimentacao() {
  formMovimentacao.reset();
  limparErrosMov();
  editando = null;
}

function abrirModal(tipo) {
  limparAlerta();

  if (contas.length === 0) {
    mostrarAlerta(
      "Cadastre uma conta ativa antes de registrar movimentações.",
      { href: "contas.html", rotulo: "Ir para Minhas contas" },
    );
    return;
  }

  editando = null;
  formMovimentacao.reset();
  limparErrosMov();

  const ehReceita = tipo === "receita";
  tituloModal.textContent = ehReceita ? "Nova receita" : "Nova despesa";
  campoTipo.value = ehReceita ? "receita" : "despesa";
  campoDataLancamento.value = dataAtual();
  campoStatus.value = "pago";
  campoDataPagamento.value = dataAtual();

  atualizarCategorias();
  atualizarFontes();
  atualizarPagamento();

  MF.abrirDialogo(modalMovimentacao, { focoInicial: "#descricao" });
}

function abrirEdicao(item) {
  limparAlerta();

  const contaAtiva = contas.some(
    (conta) => Number(conta.id_conta) === Number(item.id_conta),
  );

  if (!contaAtiva) {
    mostrarAlerta(
      "A conta desta movimentação não está ativa, então não é possível editá-la.",
    );
    return;
  }

  editando = item.id_lancamento;
  formMovimentacao.reset();
  limparErrosMov();

  tituloModal.textContent = "Editar movimentação";
  campoTipo.value = item.tipo === "receita" ? "receita" : "despesa";
  campoDescricao.value = item.descricao || "";
  campoValor.value = formatarValorExistente(item.valor);

  atualizarCategorias();
  atualizarFontes();

  campoConta.value = String(item.id_conta ?? "");
  campoCategoria.value =
    item.id_categoria !== null && item.id_categoria !== undefined
      ? String(item.id_categoria)
      : "";
  campoFonteRenda.value =
    item.id_fonte_renda !== null && item.id_fonte_renda !== undefined
      ? String(item.id_fonte_renda)
      : "";

  campoDataLancamento.value = item.data_lancamento
    ? String(item.data_lancamento).slice(0, 10)
    : dataAtual();
  campoDataVencimento.value = item.data_vencimento
    ? String(item.data_vencimento).slice(0, 10)
    : "";
  campoStatus.value = item.status === "pendente" ? "pendente" : "pago";
  campoDataPagamento.value = item.data_pagamento
    ? String(item.data_pagamento).slice(0, 10)
    : "";
  campoObservacao.value = item.observacao || "";

  atualizarPagamento();

  MF.abrirDialogo(modalMovimentacao, { focoInicial: "#descricao" });
}

function fecharModal() {
  MF.fecharDialogo(modalMovimentacao);
}

fecharModalBtn.addEventListener("click", fecharModal);
btnCancelarMov.addEventListener("click", fecharModal);

modalMovimentacao.addEventListener("click", (evento) => {
  if (evento.target === modalMovimentacao) {
    fecharModal();
  }
});

modalMovimentacao.addEventListener("close", () => {
  limparFormularioMovimentacao();
});

// EVENTOS DO FORMULÁRIO

campoValor.addEventListener("input", (evento) => {
  evento.target.value = formatarEntradaMoeda(evento.target.value);
  limparErroCampo(campoValor, erroValor);
});

campoDescricao.addEventListener("input", () =>
  limparErroCampo(campoDescricao, erroDescricao),
);
campoConta.addEventListener("change", () =>
  limparErroCampo(campoConta, erroConta),
);
campoDataLancamento.addEventListener("change", () => {
  limparErroCampo(campoDataLancamento, erroDataLancamento);
  if (campoStatus.value === "pago") {
    campoDataPagamento.value = campoDataLancamento.value;
  }
});

campoTipo.addEventListener("change", () => {
  atualizarCategorias();
  atualizarFontes();
});

campoStatus.addEventListener("change", atualizarPagamento);

// SALVAR MOVIMENTAÇÃO

formMovimentacao.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosMov();

  const valorTexto = campoValor.value.trim();
  const valorNumerico = MF.numeroMonetario(valorTexto);
  const idConta = campoConta.value;
  const dataLancamento = campoDataLancamento.value;
  const ehReceita = campoTipo.value === "receita";
  const statusSelecionado = campoStatus.value === "pendente" ? "pendente" : "pago";

  const dados = {
    descricao: campoDescricao.value.trim(),
    tipo: ehReceita ? "receita" : "despesa",
    valor: valorNumerico,
    id_conta: idConta,
    id_categoria: campoCategoria.value || null,
    id_fonte_renda: ehReceita ? campoFonteRenda.value || null : null,
    data_lancamento: dataLancamento,
    data_vencimento: campoDataVencimento.value || null,
    status: statusSelecionado,
    data_pagamento:
      statusSelecionado === "pago"
        ? campoDataPagamento.value || dataLancamento || null
        : null,
    observacao: campoObservacao.value.trim() || null,
  };

  let primeiroInvalido = null;

  if (!dados.descricao) {
    definirErroCampo(
      campoDescricao,
      erroDescricao,
      "Informe uma descrição para a movimentação.",
    );
    primeiroInvalido = primeiroInvalido || campoDescricao;
  }

  if (
    !valorTexto ||
    !Number.isFinite(valorNumerico) ||
    valorNumerico <= 0
  ) {
    definirErroCampo(
      campoValor,
      erroValor,
      "Informe um valor maior que zero.",
    );
    primeiroInvalido = primeiroInvalido || campoValor;
  }

  if (!idConta) {
    definirErroCampo(
      campoConta,
      erroConta,
      "Selecione a conta usada nesta movimentação.",
    );
    primeiroInvalido = primeiroInvalido || campoConta;
  }

  if (!dataLancamento) {
    definirErroCampo(
      campoDataLancamento,
      erroDataLancamento,
      "Informe a data do lançamento.",
    );
    primeiroInvalido = primeiroInvalido || campoDataLancamento;
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  const eraEdicao = Boolean(editando);
  btnSalvarMov.disabled = true;
  btnSalvarMov.setAttribute("aria-busy", "true");

  try {
    const resultadoRequisicao = await MF.requisicao(
      eraEdicao ? `/api/lancamentos/${editando}` : "/api/lancamentos",
      {
        method: eraEdicao ? "PUT" : "POST",
        body: dados,
      },
    );

    const mensagem = eraEdicao
      ? resultadoRequisicao && resultadoRequisicao.mensagem
        ? resultadoRequisicao.mensagem
        : "Movimentação atualizada."
      : "Anotado! Movimentação registrada e saldo atualizado.";

    fecharModal();
    mostrarStatus(mensagem);
    await carregarMovimentacoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui salvar sua movimentação agora. Seus dados continuam aqui — tente novamente.";

    erroFormMov.textContent = mensagem;
    erroFormMov.hidden = false;
  } finally {
    btnSalvarMov.disabled = false;
    btnSalvarMov.removeAttribute("aria-busy");
  }
});

// CANCELAR MOVIMENTAÇÃO

async function cancelarMovimentacao(id) {
  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: "Cancelar esta movimentação?",
    descricao:
      "O histórico será preservado e o lançamento ficará marcado como cancelado.",
    rotuloConfirmar: "Sim, cancelar",
    rotuloCancelar: "Manter movimentação",
  });

  if (!confirmado) {
    return;
  }

  try {
    const resposta = await MF.requisicao(
      `/api/lancamentos/${id}/cancelar`,
      { method: "PATCH" },
    );

    mostrarStatus(
      resposta && resposta.mensagem
        ? resposta.mensagem
        : "Movimentação cancelada com sucesso!",
    );
    await carregarMovimentacoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarAlerta(
      "Não consegui cancelar essa movimentação agora. Tente novamente.",
    );
  }
}

// IMPORTAR EXTRATO (OFX/CSV)

function descreverResultadoImportacao(dados = {}) {
  const importados = Math.max(0, Number(dados.importados) || 0);
  const duplicados = Math.max(0, Number(dados.duplicados) || 0);
  const ignorados = Math.max(0, Number(dados.ignorados) || 0);
  const partes = [];

  if (importados > 0) {
    partes.push(
      importados === 1
        ? "1 movimentação importada"
        : `${importados} movimentações importadas`,
    );
  } else if (duplicados > 0) {
    partes.push("Nenhuma movimentação nova");
  } else {
    partes.push("Nenhuma movimentação importada");
  }

  if (duplicados > 0) {
    partes.push(
      duplicados === 1
        ? "1 já estava no histórico"
        : `${duplicados} já estavam no histórico`,
    );
  }

  if (ignorados > 0) {
    partes.push(
      ignorados === 1 ? "1 linha ignorada" : `${ignorados} linhas ignoradas`,
    );
  }

  return `${partes.join(" · ")}.`;
}

function limparFormularioImportacao() {
  if (!formImportar) {
    return;
  }

  formImportar.reset();
  importando = false;
  camposImportar.disabled = false;
  camposImportar.hidden = false;
  resultadoImportar.hidden = true;
  resultadoImportar.replaceChildren();
  resultadoImportar.className = "importar-resultado";
  erroImportar.textContent = "";
  erroImportar.hidden = true;
  limparErroCampo(importarConta, erroImportarConta);
  limparErroCampo(importarArquivo, erroImportarArquivo);
  btnImportar.hidden = false;
  btnImportar.disabled = false;
  btnImportar.removeAttribute("aria-busy");
  btnImportar.textContent = "Importar movimentações";
  btnCancelarImportar.disabled = false;
  btnCancelarImportar.textContent = "Cancelar";
}

function exibirResultadoImportacao(dados) {
  const importados = Math.max(0, Number(dados.importados) || 0);
  const paragrafo = document.createElement("p");
  paragrafo.textContent = descreverResultadoImportacao(dados);

  resultadoImportar.replaceChildren(paragrafo);
  resultadoImportar.className =
    "importar-resultado alerta " +
    (importados > 0 ? "alerta-sucesso" : "alerta-info");
  resultadoImportar.hidden = false;

  camposImportar.hidden = true;
  camposImportar.disabled = true;
  btnImportar.hidden = true;
  btnCancelarImportar.disabled = false;
  btnCancelarImportar.textContent = "Concluir";
  erroImportar.textContent = "";
  erroImportar.hidden = true;
  resultadoImportar.focus();
}

function abrirModalImportar() {
  limparAlerta();

  if (contas.length === 0) {
    mostrarAlerta(
      "Cadastre uma conta ativa antes de importar extratos.",
      { href: "contas.html", rotulo: "Ir para Minhas contas" },
    );
    return;
  }

  limparFormularioImportacao();
  preencherSelectImportarConta();

  let focoInicial = "#importarConta";

  if (contas.length === 1) {
    importarConta.value = String(contas[0].id_conta);
    focoInicial = "#importarArquivo";
  }

  MF.abrirDialogo(modalImportar, { focoInicial });
}

function fecharModalImportar() {
  if (importando) {
    return;
  }

  MF.fecharDialogo(modalImportar);
}

$("btnImportarExtrato").addEventListener("click", abrirModalImportar);
fecharImportarBtn.addEventListener("click", fecharModalImportar);
btnCancelarImportar.addEventListener("click", fecharModalImportar);

modalImportar.addEventListener("click", (evento) => {
  if (evento.target === modalImportar) {
    fecharModalImportar();
  }
});

modalImportar.addEventListener("cancel", (evento) => {
  if (importando) {
    evento.preventDefault();
    evento.stopImmediatePropagation();
  }
});

modalImportar.addEventListener(
  "keydown",
  (evento) => {
    if (importando && evento.key === "Escape") {
      evento.preventDefault();
      evento.stopImmediatePropagation();
    }
  },
  true,
);

modalImportar.addEventListener("close", limparFormularioImportacao);

importarConta.addEventListener("change", () =>
  limparErroCampo(importarConta, erroImportarConta),
);
importarArquivo.addEventListener("change", () =>
  limparErroCampo(importarArquivo, erroImportarArquivo),
);

formImportar.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  if (importando) {
    return;
  }

  limparErroCampo(importarConta, erroImportarConta);
  limparErroCampo(importarArquivo, erroImportarArquivo);
  erroImportar.textContent = "";
  erroImportar.hidden = true;

  const idConta = importarConta.value;
  const arquivo =
    importarArquivo.files && importarArquivo.files.length > 0
      ? importarArquivo.files[0]
      : null;
  let primeiroInvalido = null;

  if (!idConta) {
    definirErroCampo(
      importarConta,
      erroImportarConta,
      "Selecione a conta que receberá as movimentações.",
    );
    primeiroInvalido = importarConta;
  }

  if (!arquivo) {
    definirErroCampo(
      importarArquivo,
      erroImportarArquivo,
      "Escolha um arquivo OFX ou CSV do seu banco.",
    );
    primeiroInvalido = primeiroInvalido || importarArquivo;
  } else if (arquivo.size === 0) {
    definirErroCampo(
      importarArquivo,
      erroImportarArquivo,
      "O arquivo selecionado está vazio.",
    );
    primeiroInvalido = primeiroInvalido || importarArquivo;
  } else if (arquivo.size > LIMITE_ARQUIVO_BYTES) {
    definirErroCampo(
      importarArquivo,
      erroImportarArquivo,
      "O arquivo passa do limite de 2 MB.",
    );
    primeiroInvalido = primeiroInvalido || importarArquivo;
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  const parametros = new URLSearchParams({
    id_conta: idConta,
    nome_arquivo: arquivo.name || "extrato",
  });

  importando = true;
  camposImportar.disabled = true;
  btnImportar.disabled = true;
  btnCancelarImportar.disabled = true;
  btnImportar.setAttribute("aria-busy", "true");
  btnImportar.textContent = "Importando...";

  try {
    const bytes = await arquivo.arrayBuffer();
    const resposta = await MF.requisicao(
      `/api/importacao/extrato?${parametros.toString()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes,
      },
    );

    await carregarMovimentacoes();

    if (!modalImportar.open) {
      mostrarStatus(
        resposta && resposta.mensagem
          ? resposta.mensagem
          : "Extrato importado com sucesso.",
      );
      return;
    }

    exibirResultadoImportacao(resposta || {});
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro &&
      typeof erro.status === "number" &&
      erro.status < 500 &&
      erro.message
        ? erro.message
        : "Não consegui importar esse extrato agora. Confira o arquivo e tente novamente.";

    if (!modalImportar.open) {
      mostrarAlerta(mensagem);
      return;
    }

    erroImportar.textContent = mensagem;
    erroImportar.hidden = false;
  } finally {
    importando = false;
    camposImportar.disabled = !resultadoImportar.hidden;
    btnImportar.disabled = false;
    btnCancelarImportar.disabled = false;
    btnImportar.removeAttribute("aria-busy");
    btnImportar.textContent = "Importar movimentações";
  }
});

// FILTROS E BOTÕES

filtroTipo.addEventListener("change", carregarMovimentacoes);
filtroStatus.addEventListener("change", carregarMovimentacoes);

$("btnReceita").addEventListener("click", () => abrirModal("receita"));
$("btnDespesa").addEventListener("click", () => abrirModal("despesa"));

// SAIR DA CONTA

if (btnSair && modalSair) {
  btnSair.addEventListener("click", () => {
    erroSair.textContent = "";
    erroSair.hidden = true;
    btnConfirmarSaida.disabled = false;
    btnConfirmarSaida.textContent = "Sim, sair";
    btnConfirmarSaida.removeAttribute("aria-busy");

    MF.abrirDialogo(modalSair, { focoInicial: "#btnCancelarSaida" });
  });

  btnCancelarSaida.addEventListener("click", () => {
    MF.fecharDialogo(modalSair);
  });

  modalSair.addEventListener("click", (evento) => {
    if (evento.target === modalSair) {
      MF.fecharDialogo(modalSair);
    }
  });

  btnConfirmarSaida.addEventListener("click", async () => {
    btnConfirmarSaida.disabled = true;
    btnConfirmarSaida.setAttribute("aria-busy", "true");
    btnConfirmarSaida.textContent = "Saindo...";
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
      btnConfirmarSaida.disabled = false;
      btnConfirmarSaida.removeAttribute("aria-busy");
      btnConfirmarSaida.textContent = "Sim, sair";
    }
  });
}

// INICIAR

iniciarAplicacao();
