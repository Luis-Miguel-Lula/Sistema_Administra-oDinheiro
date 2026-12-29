/* =========================================================
   Leon$ — Investimentos
   Usa MF.requisicao, MF.moedaBRL, MF.dataBR, MF.estados e MF.dialogos.
   Sem alert()/confirm()/prompt(): validação inline e diálogos nativos.
   ========================================================= */

const API_INVESTIMENTOS = "/api/investimentos";
const API_CONTAS = "/api/contas";

const listaInvestimentos = document.getElementById("listaInvestimentos");
const wrapInvestimentos = document.getElementById("wrapInvestimentos");
const estadoInvestimentos = document.getElementById("estadoInvestimentos");
const alertaPagina = document.getElementById("alertaPagina");
const statusPagina = document.getElementById("statusPagina");
const tituloCarteira = document.getElementById("tituloCarteira");
const tituloMovimentacoes = document.getElementById("tituloMovimentacoes");
const secaoMovimentacoes = document.getElementById("secaoMovimentacoes");
const listaMovimentacoes = document.getElementById("listaMovimentacoes");

const patrimonioTotal = document.getElementById("patrimonioTotal");
const totalAportado = document.getElementById("totalAportado");
const totalRendimentos = document.getElementById("totalRendimentos");
const quantidadeInvestimentos = document.getElementById("quantidadeInvestimentos");

const modalInvestimento = document.getElementById("modalInvestimento");
const formInvestimento = document.getElementById("formInvestimento");
const tituloFormulario = document.getElementById("tituloFormulario");
const btnAbrirFormulario = document.getElementById("abrirFormulario");
const btnFecharFormulario = document.getElementById("fecharFormulario");
const btnCancelarFormulario = document.getElementById("cancelarFormulario");
const btnSalvarInvestimento = document.getElementById("salvarInvestimento");
const mensagemInvestimento = document.getElementById("mensagemInvestimento");

const campoId = document.getElementById("idInvestimento");
const campoNome = document.getElementById("nomeInvestimento");
const campoTipo = document.getElementById("tipoInvestimento");
const campoInstituicao = document.getElementById("instituicaoInvestimento");
const campoTicker = document.getElementById("tickerInvestimento");
const campoDataAplicacao = document.getElementById("dataAplicacao");
const secaoRendaFixa = document.getElementById("secaoRendaFixa");
const campoModalidade = document.getElementById("modalidadeRendimento");
const grupoTaxaJuros = document.getElementById("grupoTaxaJuros");
const campoTaxaJuros = document.getElementById("taxaJuros");
const grupoPeriodicidade = document.getElementById("grupoPeriodicidade");
const campoPeriodicidadeTaxa = document.getElementById("periodicidadeTaxa");
const grupoPercentualIndice = document.getElementById("grupoPercentualIndice");
const campoPercentualIndice = document.getElementById("percentualIndice");
const grupoTaxaReferencia = document.getElementById("grupoTaxaReferencia");
const campoTaxaReferencia = document.getElementById("taxaReferenciaAnual");
const campoDataVencimento = document.getElementById("dataVencimento");
const campoDescricao = document.getElementById("descricaoInvestimento");

const erros = {
  nome: document.getElementById("erroNomeInvestimento"),
  tipo: document.getElementById("erroTipoInvestimento"),
  instituicao: document.getElementById("erroInstituicaoInvestimento"),
  ticker: document.getElementById("erroTickerInvestimento"),
  dataAplicacao: document.getElementById("erroDataAplicacao"),
  modalidade: document.getElementById("erroModalidadeRendimento"),
  taxaJuros: document.getElementById("erroTaxaJuros"),
  periodicidadeTaxa: document.getElementById("erroPeriodicidadeTaxa"),
  percentualIndice: document.getElementById("erroPercentualIndice"),
  taxaReferencia: document.getElementById("erroTaxaReferencia"),
  dataVencimento: document.getElementById("erroDataVencimento"),
};

const modalMovimentacao = document.getElementById("modalMovimentacao");
const formMovimentacao = document.getElementById("formMovimentacao");
const btnFecharMovimentacao = document.getElementById("fecharMovimentacao");
const btnCancelarMovimentacao = document.getElementById("cancelarMovimentacao");
const btnSalvarMovimentacao = document.getElementById("salvarMovimentacao");
const mensagemMovimentacao = document.getElementById("mensagemMovimentacao");
const nomeInvestimentoMovimentacao = document.getElementById("nomeInvestimentoMovimentacao");
const campoIdMovimentacao = document.getElementById("idInvestimentoMovimentacao");
const campoTipoMovimentacao = document.getElementById("tipoMovimentacao");
const campoValorMovimentacao = document.getElementById("valorMovimentacao");
const campoQuantidade = document.getElementById("quantidadeMovimentacao");
const campoPrecoUnitario = document.getElementById("precoUnitario");
const campoContaMovimentacao = document.getElementById("contaMovimentacao");
const campoDataMovimentacao = document.getElementById("dataMovimentacao");
const campoDescricaoMovimentacao = document.getElementById("descricaoMovimentacao");

const errosMovimentacao = {
  tipo: document.getElementById("erroTipoMovimentacao"),
  valor: document.getElementById("erroValorMovimentacao"),
  data: document.getElementById("erroDataMovimentacao"),
  quantidade: document.getElementById("erroQuantidadeMovimentacao"),
  preco: document.getElementById("erroPrecoUnitario"),
};

const modalSair = document.getElementById("modalSair");
const btnSair = document.getElementById("btnSair");
const btnCancelarSaida = document.getElementById("btnCancelarSaida");
const btnConfirmarSaida = document.getElementById("btnConfirmarSaida");
const erroSair = document.getElementById("erroSair");

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';
const TIPOS_INVESTIMENTO = [
  "renda_fixa",
  "acao",
  "fii",
  "fundo",
  "tesouro_direto",
  "criptoativo",
  "outro",
];
const TIPOS_MOVIMENTACAO = ["aporte", "resgate", "rendimento", "taxa"];
const MODALIDADES = [
  "prefixado",
  "cdi",
  "selic",
  "ipca_mais",
  "poupanca",
  "outro",
];
const VALOR_MAXIMO = 999999999999.99;
const TAXA_MAXIMA = 100000;

let investimentos = [];
let contas = [];
let carregandoInvestimentos = false;
let ultimoInvestimentoHistorico = null;

// =====================================================
// FORMATAÇÃO E MÁSCARA
// =====================================================

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) {
    return "";
  }

  return MF.moedaBRL(Number(digitos) / 100);
}

function converterMoedaParaNumero(valor) {
  const digitos = String(valor).replace(/\D/g, "");
  return digitos ? Number(digitos) / 100 : NaN;
}

function formatarData(data) {
  return MF.dataBR(data) || "—";
}

function dataHoje() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function nomeTipoInvestimento(tipo) {
  const tipos = {
    renda_fixa: "Renda fixa",
    acao: "Ações",
    fii: "Fundos imobiliários",
    fundo: "Fundos",
    tesouro_direto: "Tesouro Direto",
    criptoativo: "Criptoativos",
    outro: "Outros",
  };

  return tipos[tipo] || tipo || "—";
}

function nomeTipoMovimentacao(tipo) {
  const tipos = {
    aporte: "Aporte",
    resgate: "Resgate",
    rendimento: "Rendimento",
    taxa: "Taxa ou custo",
  };

  return tipos[tipo] || tipo || "—";
}

function nomeModalidade(modalidade) {
  const modalidades = {
    prefixado: "Prefixado",
    cdi: "CDI",
    selic: "Selic",
    ipca_mais: "IPCA +",
    poupanca: "Poupança",
    outro: "Outra modalidade",
  };

  return modalidades[modalidade] || modalidade || "—";
}

function textoRespostaApi(valor) {
  return String(valor || "").trim();
}

function obterLista(resultado, chaves) {
  if (Array.isArray(resultado)) {
    return resultado;
  }

  if (!resultado || typeof resultado !== "object") {
    return [];
  }

  for (const chave of chaves) {
    if (Array.isArray(resultado[chave])) {
      return resultado[chave];
    }
  }

  if (resultado.data && typeof resultado.data === "object") {
    if (Array.isArray(resultado.data)) {
      return resultado.data;
    }

    for (const chave of chaves) {
      if (Array.isArray(resultado.data[chave])) {
        return resultado.data[chave];
      }
    }
  }

  return [];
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

function limparErrosInvestimento() {
  Object.entries(erros).forEach(([chave, elemento]) => {
    const mapaCampos = {
      nome: campoNome,
      tipo: campoTipo,
      instituicao: campoInstituicao,
      ticker: campoTicker,
      dataAplicacao: campoDataAplicacao,
      modalidade: campoModalidade,
      taxaJuros: campoTaxaJuros,
      periodicidadeTaxa: campoPeriodicidadeTaxa,
      percentualIndice: campoPercentualIndice,
      taxaReferencia: campoTaxaReferencia,
      dataVencimento: campoDataVencimento,
    };
    definirErroCampo(mapaCampos[chave], elemento, "");
  });

  if (mensagemInvestimento) {
    mensagemInvestimento.textContent = "";
    mensagemInvestimento.hidden = true;
  }
}

function limparErrosMovimentacao() {
  Object.entries(errosMovimentacao).forEach(([chave, elemento]) => {
    const mapaCampos = {
      tipo: campoTipoMovimentacao,
      valor: campoValorMovimentacao,
      data: campoDataMovimentacao,
      quantidade: campoQuantidade,
      preco: campoPrecoUnitario,
    };
    definirErroCampo(mapaCampos[chave], elemento, "");
  });

  if (mensagemMovimentacao) {
    mensagemMovimentacao.textContent = "";
    mensagemMovimentacao.hidden = true;
  }
}

// =====================================================
// CARREGAMENTO
// =====================================================

function mostrarCarregandoInvestimentos() {
  limparAlerta();

  if (estadoInvestimentos) {
    estadoInvestimentos.hidden = true;
    estadoInvestimentos.replaceChildren();
  }

  if (wrapInvestimentos) {
    wrapInvestimentos.hidden = false;
  }

  if (listaInvestimentos) {
    listaInvestimentos.setAttribute("aria-busy", "true");
    listaInvestimentos.innerHTML =
      `<tr><td colspan="7">${SKELETON_INLINE}<span class="sr-only">Carregando investimentos</span></td></tr>`;
  }

  [patrimonioTotal, totalAportado, totalRendimentos, quantidadeInvestimentos].forEach(
    (elemento) => {
      if (elemento) {
        elemento.innerHTML = SKELETON_INLINE;
        elemento.setAttribute("aria-busy", "true");
      }
    },
  );
}

function mostrarErroInvestimentos() {
  if (wrapInvestimentos) {
    wrapInvestimentos.hidden = true;
  }

  if (listaInvestimentos) {
    listaInvestimentos.removeAttribute("aria-busy");
  }

  [patrimonioTotal, totalAportado, totalRendimentos, quantidadeInvestimentos].forEach(
    (elemento) => {
      if (elemento) {
        elemento.textContent = "—";
        elemento.removeAttribute("aria-busy");
      }
    },
  );

  if (!estadoInvestimentos) {
    return;
  }

  estadoInvestimentos.hidden = false;
  estadoInvestimentos.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar seus investimentos agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: () => carregarInvestimentos(),
  });
}

async function carregarInvestimentos() {
  if (carregandoInvestimentos) {
    return;
  }

  carregandoInvestimentos = true;
  mostrarCarregandoInvestimentos();

  try {
    const resultado = await MF.requisicao(API_INVESTIMENTOS);
    investimentos = obterLista(resultado, ["investimentos"]);
    atualizarResumo();
    renderizarInvestimentos();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroInvestimentos();
  } finally {
    carregandoInvestimentos = false;
  }
}

async function carregarContas() {
  try {
    const resultado = await MF.requisicao(API_CONTAS);
    contas = obterLista(resultado, ["contas"]);
  } catch (erro) {
    contas = [];
  }

  if (!campoContaMovimentacao) {
    return;
  }

  campoContaMovimentacao.replaceChildren();
  const vazio = document.createElement("option");
  vazio.value = "";
  vazio.textContent = "Nenhuma conta vinculada";
  campoContaMovimentacao.appendChild(vazio);

  contas.forEach((conta) => {
    const opcao = document.createElement("option");
    opcao.value = String(conta.id_conta);
    opcao.textContent =
      conta.saldo !== undefined && conta.saldo !== null
        ? `${conta.nome} — ${MF.moedaBRL(conta.saldo)}`
        : conta.nome;
    campoContaMovimentacao.appendChild(opcao);
  });
}

// =====================================================
// RESUMO
// =====================================================

function atualizarResumo() {
  let patrimonio = 0;
  let aportado = 0;
  let rendimentos = 0;
  let quantidade = 0;

  investimentos.forEach((investimento) => {
    patrimonio += Number(investimento.saldo_investido || 0);
    aportado += Number(investimento.total_aportado || 0);
    rendimentos += Number(investimento.total_rendimentos || 0);

    if (investimento.status !== "encerrado") {
      quantidade += 1;
    }
  });

  const preencher = (elemento, texto) => {
    if (!elemento) {
      return;
    }
    elemento.textContent = texto;
    elemento.removeAttribute("aria-busy");
  };

  preencher(patrimonioTotal, MF.moedaBRL(patrimonio));
  preencher(totalAportado, MF.moedaBRL(aportado));
  preencher(totalRendimentos, MF.moedaBRL(rendimentos));
  preencher(quantidadeInvestimentos, String(quantidade));
}

// =====================================================
// LISTAGEM
// =====================================================

function criarBadgeStatus(status) {
  const badge = document.createElement("span");
  badge.className = "badge";

  if (status === "ativo") {
    badge.classList.add("badge-sucesso");
    badge.textContent = "Ativo";
  } else if (status === "encerrado") {
    badge.classList.add("badge-neutro");
    badge.textContent = "Encerrado";
  } else {
    badge.classList.add("badge-neutro");
    badge.textContent = status || "Sem status";
  }

  return badge;
}

function criarCelula(rotulo, conteudo) {
  const celula = document.createElement("td");
  celula.dataset.rotulo = rotulo;
  if (conteudo instanceof Node) {
    celula.appendChild(conteudo);
  } else {
    celula.textContent = conteudo || "—";
  }
  return celula;
}

function criarLinhaInvestimento(investimento) {
  const id = Number(investimento.id_investimento);
  const saldo = Number(investimento.saldo_investido || 0);
  const aportado = Number(investimento.total_aportado || 0);
  const rendimentos = Number(investimento.total_rendimentos || 0);
  const status = investimento.status || "ativo";

  const linha = document.createElement("tr");

  const celulaInvestimento = document.createElement("td");
  celulaInvestimento.dataset.rotulo = "Investimento";
  const bloco = document.createElement("div");
  bloco.className = "inv-identificacao";

  const titulo = document.createElement("strong");
  titulo.textContent = investimento.nome || "Investimento";
  bloco.appendChild(titulo);

  if (investimento.ticker) {
    const ticker = document.createElement("span");
    ticker.className = "inv-ticker";
    ticker.textContent = investimento.ticker;
    bloco.appendChild(ticker);
  }

  if (investimento.modalidade_rendimento) {
    const projecao = document.createElement("div");
    projecao.className = "inv-projecao";

    const modalidade = document.createElement("span");
    modalidade.textContent = nomeModalidade(investimento.modalidade_rendimento);
    projecao.appendChild(modalidade);

    const mensal = document.createElement("span");
    mensal.textContent = `Estimativa mensal: ${MF.moedaBRL(investimento.rendimento_estimado_mes)}`;
    projecao.appendChild(mensal);

    const anual = document.createElement("span");
    anual.textContent = `Estimativa anual: ${MF.moedaBRL(investimento.rendimento_estimado_ano)}`;
    projecao.appendChild(anual);

    if (
      investimento.valor_projetado_vencimento !== null &&
      investimento.valor_projetado_vencimento !== undefined
    ) {
      const vencimento = document.createElement("span");
      vencimento.textContent = `Estimativa no vencimento: ${MF.moedaBRL(investimento.valor_projetado_vencimento)}`;
      projecao.appendChild(vencimento);
    }

    bloco.appendChild(projecao);
  }

  celulaInvestimento.appendChild(bloco);
  linha.appendChild(celulaInvestimento);

  linha.appendChild(criarCelula("Tipo", nomeTipoInvestimento(investimento.tipo)));
  linha.appendChild(criarCelula("Instituição", investimento.instituicao || "—"));

  const celulaAportado = criarCelula("Valor investido", MF.moedaBRL(aportado));
  celulaAportado.classList.add("valor");
  linha.appendChild(celulaAportado);

  const celulaRendimentos = criarCelula("Rendimentos", MF.moedaBRL(rendimentos));
  celulaRendimentos.classList.add("valor");
  linha.appendChild(celulaRendimentos);

  const celulaSaldo = criarCelula("Saldo atual", MF.moedaBRL(saldo));
  celulaSaldo.classList.add("valor");
  linha.appendChild(celulaSaldo);

  const celulaAcoes = document.createElement("td");
  celulaAcoes.dataset.rotulo = "Ações";

  const acoes = document.createElement("div");
  acoes.className = "inv-acoes";
  acoes.appendChild(criarBadgeStatus(status));

  const adicionarBotao = (rotulo, acao, classe) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = `btn btn-pequeno ${classe || "btn-secundario"}`;
    botao.dataset.acao = acao;
    botao.dataset.id = String(id);
    botao.textContent = rotulo;
    acoes.appendChild(botao);
  };

  adicionarBotao("Histórico", "detalhes");
  adicionarBotao("Movimentar", "movimentar");

  if (status !== "encerrado") {
    adicionarBotao("Editar", "editar");
    adicionarBotao("Encerrar", "encerrar", "inv-btn-encerrar");
  }

  celulaAcoes.appendChild(acoes);
  linha.appendChild(celulaAcoes);

  return linha;
}

function renderizarInvestimentos() {
  if (!listaInvestimentos || !estadoInvestimentos || !wrapInvestimentos) {
    return;
  }

  listaInvestimentos.replaceChildren();
  listaInvestimentos.removeAttribute("aria-busy");
  estadoInvestimentos.replaceChildren();

  if (investimentos.length === 0) {
    wrapInvestimentos.hidden = true;
    estadoInvestimentos.hidden = false;
    estadoInvestimentos.innerHTML = MF.estadoVazio({
      titulo: "Nenhum investimento por aqui ainda.",
      descricao:
        "Cadastre sua primeira aplicação e eu acompanho os aportes e rendimentos com você.",
      acao: {
        rotulo: "Novo investimento",
        aoClicar: () => abrirModalInvestimento(),
      },
    });
    return;
  }

  estadoInvestimentos.hidden = true;
  wrapInvestimentos.hidden = false;

  const fragmento = document.createDocumentFragment();
  investimentos.forEach((investimento) => {
    fragmento.appendChild(criarLinhaInvestimento(investimento));
  });
  listaInvestimentos.appendChild(fragmento);
}

function obterInvestimento(id) {
  return investimentos.find(
    (item) => Number(item.id_investimento) === Number(id),
  );
}

// =====================================================
// DIÁLOGO DE INVESTIMENTO
// =====================================================

function preencherCampo(id, valor) {
  const campo = document.getElementById(id);
  if (campo) {
    campo.value = valor === null || valor === undefined ? "" : valor;
  }
}

function mostrarCampo(elemento, mostrar) {
  if (elemento) {
    elemento.hidden = !mostrar;
  }
}

function atualizarCamposRendaFixa() {
  const tipo = campoTipo.value;
  const modalidade = campoModalidade.value;
  const rendaFixa = tipo === "renda_fixa" || tipo === "tesouro_direto";

  mostrarCampo(secaoRendaFixa, rendaFixa);

  if (!rendaFixa) {
    return;
  }

  const usaTaxaJuros =
    modalidade === "prefixado" ||
    modalidade === "ipca_mais" ||
    modalidade === "outro";
  const usaPeriodicidade = modalidade === "prefixado" || modalidade === "outro";
  const usaPercentual = modalidade === "cdi" || modalidade === "selic";
  const usaReferencia =
    modalidade === "cdi" ||
    modalidade === "selic" ||
    modalidade === "ipca_mais" ||
    modalidade === "poupanca";

  mostrarCampo(grupoTaxaJuros, usaTaxaJuros);
  mostrarCampo(grupoPeriodicidade, usaPeriodicidade);
  mostrarCampo(grupoPercentualIndice, usaPercentual);
  mostrarCampo(grupoTaxaReferencia, usaReferencia);
}

function abrirModalInvestimento() {
  limparAlerta();
  formInvestimento.reset();
  limparErrosInvestimento();
  campoId.value = "";
  tituloFormulario.textContent = "Novo investimento";
  btnSalvarInvestimento.textContent = "Salvar investimento";
  campoDataAplicacao.value = dataHoje();
  atualizarCamposRendaFixa();

  MF.abrirDialogo(modalInvestimento, { focoInicial: "#nomeInvestimento" });
}

function abrirEdicaoInvestimento(investimento) {
  limparAlerta();
  formInvestimento.reset();
  limparErrosInvestimento();

  campoId.value = String(investimento.id_investimento);
  tituloFormulario.textContent = "Editar investimento";
  btnSalvarInvestimento.textContent = "Salvar alterações";

  preencherCampo("nomeInvestimento", investimento.nome);
  preencherCampo("tipoInvestimento", investimento.tipo);
  preencherCampo("instituicaoInvestimento", investimento.instituicao);
  preencherCampo("tickerInvestimento", investimento.ticker);
  preencherCampo(
    "dataAplicacao",
    String(investimento.data_aplicacao || "").slice(0, 10),
  );
  preencherCampo("descricaoInvestimento", investimento.descricao);
  preencherCampo("modalidadeRendimento", investimento.modalidade_rendimento);
  preencherCampo("taxaJuros", investimento.taxa_juros);
  preencherCampo("periodicidadeTaxa", investimento.periodicidade_taxa);
  preencherCampo("percentualIndice", investimento.percentual_indice);
  preencherCampo(
    "taxaReferenciaAnual",
    investimento.taxa_referencia_anual,
  );
  preencherCampo(
    "dataVencimento",
    String(investimento.data_vencimento || "").slice(0, 10),
  );

  atualizarCamposRendaFixa();
  MF.abrirDialogo(modalInvestimento, { focoInicial: "#nomeInvestimento" });
}

function fecharModalInvestimento() {
  MF.fecharDialogo(modalInvestimento);
}

function obterDadosRendaFixa() {
  const tipo = campoTipo.value;
  const modalidade = campoModalidade.value;
  const dados = {
    modalidade_rendimento: null,
    taxa_juros: null,
    periodicidade_taxa: null,
    percentual_indice: null,
    taxa_referencia_anual: null,
    data_vencimento: null,
  };

  const rendaFixa = tipo === "renda_fixa" || tipo === "tesouro_direto";

  if (!rendaFixa || !modalidade) {
    return dados;
  }

  dados.modalidade_rendimento = modalidade;

  if (campoTaxaJuros.value !== "") {
    dados.taxa_juros = Number(campoTaxaJuros.value);
  }
  if (campoPeriodicidadeTaxa.value !== "") {
    dados.periodicidade_taxa = campoPeriodicidadeTaxa.value;
  }
  if (campoPercentualIndice.value !== "") {
    dados.percentual_indice = Number(campoPercentualIndice.value);
  }
  if (campoTaxaReferencia.value !== "") {
    dados.taxa_referencia_anual = Number(campoTaxaReferencia.value);
  }
  if (campoDataVencimento.value !== "") {
    dados.data_vencimento = campoDataVencimento.value;
  }

  return dados;
}

function validarTaxa(campo, elementoErro, obrigatorio, mensagemObrigatoria) {
  const bruto = campo.value.trim();

  if (bruto === "") {
    if (obrigatorio) {
      definirErroCampo(campo, elementoErro, mensagemObrigatoria);
      return false;
    }
    return true;
  }

  const numero = Number(bruto);

  if (!Number.isFinite(numero) || numero < 0) {
    definirErroCampo(campo, elementoErro, "Informe um número maior ou igual a zero.");
    return false;
  }

  if (numero > TAXA_MAXIMA) {
    definirErroCampo(
      campo,
      elementoErro,
      "O valor máximo permitido é 100.000%.",
    );
    return false;
  }

  if (/\.\d{7,}$/.test(bruto)) {
    definirErroCampo(
      campo,
      elementoErro,
      "Use no máximo 6 casas decimais.",
    );
    return false;
  }

  return true;
}

function validarFormularioInvestimento() {
  let primeiroInvalido = null;
  let valido = true;

  const marcarInvalido = (campo, elementoErro, mensagem) => {
    definirErroCampo(campo, elementoErro, mensagem);
    valido = false;
    primeiroInvalido = primeiroInvalido || campo;
  };

  const nome = campoNome.value.trim();
  if (!nome) {
    marcarInvalido(campoNome, erros.nome, "Informe o nome do investimento.");
  } else if (nome.length > 150) {
    marcarInvalido(campoNome, erros.nome, "Use no máximo 150 caracteres.");
  }

  if (!TIPOS_INVESTIMENTO.includes(campoTipo.value)) {
    marcarInvalido(campoTipo, erros.tipo, "Selecione o tipo de investimento.");
  }

  if (campoInstituicao.value.trim().length > 100) {
    marcarInvalido(
      campoInstituicao,
      erros.instituicao,
      "Use no máximo 100 caracteres.",
    );
  }

  if (campoTicker.value.trim().length > 20) {
    marcarInvalido(campoTicker, erros.ticker, "Use no máximo 20 caracteres.");
  }

  if (!campoDataAplicacao.value) {
    marcarInvalido(
      campoDataAplicacao,
      erros.dataAplicacao,
      "Informe a data da aplicação.",
    );
  } else if (campoDataAplicacao.value > dataHoje()) {
    marcarInvalido(
      campoDataAplicacao,
      erros.dataAplicacao,
      "A aplicação não pode estar no futuro.",
    );
  }

  const rendaFixa = campoTipo.value === "renda_fixa" || campoTipo.value === "tesouro_direto";

  if (rendaFixa) {
    const modalidade = campoModalidade.value;
    if (campoTipo.value === "renda_fixa" && !MODALIDADES.includes(modalidade)) {
      marcarInvalido(
        campoModalidade,
        erros.modalidade,
        "Selecione a modalidade de rendimento.",
      );
    } else if (modalidade && !MODALIDADES.includes(modalidade)) {
      marcarInvalido(campoModalidade, erros.modalidade, "Modalidade inválida.");
    }

    if (modalidade) {
      if (modalidade === "prefixado" || modalidade === "outro") {
        if (!validarTaxa(campoTaxaJuros, erros.taxaJuros, true, "Informe a taxa de juros.")) {
          valido = false;
          primeiroInvalido = primeiroInvalido || campoTaxaJuros;
        }
        if (!campoPeriodicidadeTaxa.value) {
          marcarInvalido(
            campoPeriodicidadeTaxa,
            erros.periodicidadeTaxa,
            "Selecione a periodicidade da taxa.",
          );
        }
      }

      if (modalidade === "cdi" || modalidade === "selic") {
        if (
          !validarTaxa(
            campoPercentualIndice,
            erros.percentualIndice,
            true,
            "Informe o percentual do índice.",
          )
        ) {
          valido = false;
          primeiroInvalido = primeiroInvalido || campoPercentualIndice;
        }
        if (
          !validarTaxa(
            campoTaxaReferencia,
            erros.taxaReferencia,
            true,
            "Informe a taxa de referência anual.",
          )
        ) {
          valido = false;
          primeiroInvalido = primeiroInvalido || campoTaxaReferencia;
        }
      }

      if (modalidade === "ipca_mais") {
        if (!validarTaxa(campoTaxaJuros, erros.taxaJuros, true, "Informe a taxa adicional.")) {
          valido = false;
          primeiroInvalido = primeiroInvalido || campoTaxaJuros;
        }
        if (
          !validarTaxa(
            campoTaxaReferencia,
            erros.taxaReferencia,
            true,
            "Informe a taxa anual de referência do IPCA.",
          )
        ) {
          valido = false;
          primeiroInvalido = primeiroInvalido || campoTaxaReferencia;
        }
      }

      if (modalidade === "poupanca") {
        if (
          !validarTaxa(
            campoTaxaReferencia,
            erros.taxaReferencia,
            true,
            "Informe a taxa anual de referência.",
          )
        ) {
          valido = false;
          primeiroInvalido = primeiroInvalido || campoTaxaReferencia;
        }
      }

      if (campoDataVencimento.value && campoDataAplicacao.value) {
        if (campoDataVencimento.value < campoDataAplicacao.value) {
          marcarInvalido(
            campoDataVencimento,
            erros.dataVencimento,
            "O vencimento não pode ser anterior à aplicação.",
          );
        }
      }
    }
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
  }

  return valido;
}

btnAbrirFormulario.addEventListener("click", () => {
  limparAlerta();
  abrirModalInvestimento();
});
btnFecharFormulario.addEventListener("click", fecharModalInvestimento);
btnCancelarFormulario.addEventListener("click", fecharModalInvestimento);

modalInvestimento.addEventListener("click", (evento) => {
  if (evento.target === modalInvestimento) {
    fecharModalInvestimento();
  }
});

modalInvestimento.addEventListener("close", () => {
  formInvestimento.reset();
  limparErrosInvestimento();
});

campoTipo.addEventListener("change", () => {
  limparErrosInvestimento();
  atualizarCamposRendaFixa();
});

campoModalidade.addEventListener("change", () => {
  limparErrosInvestimento();
  atualizarCamposRendaFixa();
});

[
  [campoNome, erros.nome],
  [campoTipo, erros.tipo],
  [campoInstituicao, erros.instituicao],
  [campoTicker, erros.ticker],
  [campoDataAplicacao, erros.dataAplicacao],
  [campoModalidade, erros.modalidade],
  [campoTaxaJuros, erros.taxaJuros],
  [campoPeriodicidadeTaxa, erros.periodicidadeTaxa],
  [campoPercentualIndice, erros.percentualIndice],
  [campoTaxaReferencia, erros.taxaReferencia],
  [campoDataVencimento, erros.dataVencimento],
].forEach(([campo, erro]) => {
  campo.addEventListener("input", () => definirErroCampo(campo, erro, ""));
  campo.addEventListener("change", () => definirErroCampo(campo, erro, ""));
});

formInvestimento.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosInvestimento();

  if (!validarFormularioInvestimento()) {
    return;
  }

  const id = campoId.value;
  const dados = {
    nome: campoNome.value.trim(),
    tipo: campoTipo.value,
    instituicao: campoInstituicao.value.trim(),
    ticker: campoTicker.value.trim(),
    data_aplicacao: campoDataAplicacao.value,
    descricao: campoDescricao.value.trim(),
    ...obterDadosRendaFixa(),
  };

  btnSalvarInvestimento.disabled = true;
  btnSalvarInvestimento.setAttribute("aria-busy", "true");
  btnSalvarInvestimento.textContent = "Salvando...";

  try {
    await MF.requisicao(
      id ? `${API_INVESTIMENTOS}/${id}` : API_INVESTIMENTOS,
      { method: id ? "PUT" : "POST", body: dados },
    );

    fecharModalInvestimento();
    mostrarStatus(
      id
        ? "Investimento atualizado com sucesso."
        : "Investimento cadastrado com sucesso.",
    );
    await carregarInvestimentos();

    if (id) {
      const botaoEditar = listaInvestimentos.querySelector(
        `button[data-acao="editar"][data-id="${id}"]`,
      );
      if (botaoEditar) {
        botaoEditar.focus();
        return;
      }
    }

    if (tituloCarteira) {
      tituloCarteira.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui salvar o investimento agora. Seus dados continuam aqui — tente novamente.";
    mensagemInvestimento.textContent = mensagem;
    mensagemInvestimento.hidden = false;
  } finally {
    btnSalvarInvestimento.disabled = false;
    btnSalvarInvestimento.removeAttribute("aria-busy");
    btnSalvarInvestimento.textContent = id
      ? "Salvar alterações"
      : "Salvar investimento";
  }
});

// =====================================================
// MOVIMENTAÇÕES
// =====================================================

function abrirModalMovimentacao(investimento) {
  limparAlerta();
  formMovimentacao.reset();
  limparErrosMovimentacao();

  campoIdMovimentacao.value = String(investimento.id_investimento);
  nomeInvestimentoMovimentacao.textContent = investimento.nome || "Investimento";
  campoDataMovimentacao.value = dataHoje();

  MF.abrirDialogo(modalMovimentacao, { focoInicial: "#tipoMovimentacao" });
}

function fecharModalMovimentacao() {
  MF.fecharDialogo(modalMovimentacao);
}

btnFecharMovimentacao.addEventListener("click", fecharModalMovimentacao);
btnCancelarMovimentacao.addEventListener("click", fecharModalMovimentacao);

modalMovimentacao.addEventListener("click", (evento) => {
  if (evento.target === modalMovimentacao) {
    fecharModalMovimentacao();
  }
});

modalMovimentacao.addEventListener("close", () => {
  formMovimentacao.reset();
  limparErrosMovimentacao();
});

campoValorMovimentacao.addEventListener("input", () => {
  campoValorMovimentacao.value = formatarEntradaMoeda(
    campoValorMovimentacao.value,
  );
  definirErroCampo(campoValorMovimentacao, errosMovimentacao.valor, "");
});

[
  [campoTipoMovimentacao, errosMovimentacao.tipo],
  [campoDataMovimentacao, errosMovimentacao.data],
  [campoQuantidade, errosMovimentacao.quantidade],
  [campoPrecoUnitario, errosMovimentacao.preco],
].forEach(([campo, erro]) => {
  campo.addEventListener("input", () => definirErroCampo(campo, erro, ""));
  campo.addEventListener("change", () => definirErroCampo(campo, erro, ""));
});

formMovimentacao.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosMovimentacao();

  const id = campoIdMovimentacao.value;
  let primeiroInvalido = null;

  const marcarInvalido = (campo, elementoErro, mensagem) => {
    definirErroCampo(campo, elementoErro, mensagem);
    primeiroInvalido = primeiroInvalido || campo;
  };

  if (!TIPOS_MOVIMENTACAO.includes(campoTipoMovimentacao.value)) {
    marcarInvalido(
      campoTipoMovimentacao,
      errosMovimentacao.tipo,
      "Selecione o tipo de movimentação.",
    );
  }

  const valor = converterMoedaParaNumero(campoValorMovimentacao.value);
  if (!Number.isFinite(valor) || valor <= 0) {
    marcarInvalido(
      campoValorMovimentacao,
      errosMovimentacao.valor,
      "Informe um valor maior que zero.",
    );
  } else if (valor > VALOR_MAXIMO) {
    marcarInvalido(
      campoValorMovimentacao,
      errosMovimentacao.valor,
      "O valor máximo é R$ 999.999.999.999,99.",
    );
  }

  const quantidade =
    campoQuantidade.value.trim() === "" ? null : Number(campoQuantidade.value);
  if (quantidade !== null && (!Number.isFinite(quantidade) || quantidade <= 0)) {
    marcarInvalido(
      campoQuantidade,
      errosMovimentacao.quantidade,
      "A quantidade deve ser maior que zero.",
    );
  } else if (quantidade !== null && quantidade > 9999999999.99999999) {
    marcarInvalido(
      campoQuantidade,
      errosMovimentacao.quantidade,
      "Quantidade acima do limite permitido.",
    );
  }

  const preco =
    campoPrecoUnitario.value.trim() === "" ? null : Number(campoPrecoUnitario.value);
  if (preco !== null && (!Number.isFinite(preco) || preco <= 0)) {
    marcarInvalido(
      campoPrecoUnitario,
      errosMovimentacao.preco,
      "O preço deve ser maior que zero.",
    );
  } else if (preco !== null && preco > 99999.99999999) {
    marcarInvalido(
      campoPrecoUnitario,
      errosMovimentacao.preco,
      "Preço acima do limite permitido.",
    );
  }

  if (!campoDataMovimentacao.value) {
    marcarInvalido(
      campoDataMovimentacao,
      errosMovimentacao.data,
      "Informe a data da movimentação.",
    );
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  const dados = {
    tipo: campoTipoMovimentacao.value,
    valor,
    id_conta: campoContaMovimentacao.value
      ? Number(campoContaMovimentacao.value)
      : null,
    quantidade,
    preco_unitario: preco,
    data_movimentacao: campoDataMovimentacao.value,
    descricao: campoDescricaoMovimentacao.value.trim(),
  };

  btnSalvarMovimentacao.disabled = true;
  btnSalvarMovimentacao.setAttribute("aria-busy", "true");
  btnSalvarMovimentacao.textContent = "Salvando...";

  try {
    await MF.requisicao(`${API_INVESTIMENTOS}/${id}/movimentacoes`, {
      method: "POST",
      body: dados,
    });

    fecharModalMovimentacao();
    mostrarStatus("Movimentação registrada com sucesso.");
    await carregarInvestimentos();
    await carregarMovimentacoes(id);

    const botaoMovimentar = listaInvestimentos.querySelector(
      `button[data-acao="movimentar"][data-id="${id}"]`,
    );
    if (botaoMovimentar) {
      botaoMovimentar.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui registrar a movimentação agora. Tente novamente.";
    mensagemMovimentacao.textContent = mensagem;
    mensagemMovimentacao.hidden = false;
  } finally {
    btnSalvarMovimentacao.disabled = false;
    btnSalvarMovimentacao.removeAttribute("aria-busy");
    btnSalvarMovimentacao.textContent = "Salvar movimentação";
  }
});

// =====================================================
// HISTÓRICO DE MOVIMENTAÇÕES
// =====================================================

function renderizarMovimentacoes(movimentacoes) {
  listaMovimentacoes.replaceChildren();

  if (!movimentacoes.length) {
    const linha = document.createElement("tr");
    const celula = document.createElement("td");
    celula.colSpan = 5;
    celula.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma movimentação por aqui.",
      descricao:
        "Registre um aporte, resgate ou rendimento para acompanhar a evolução deste investimento.",
      ilustracao: "assets/mascote/leon-vazio.svg",
    });
    linha.appendChild(celula);
    listaMovimentacoes.appendChild(linha);
    return;
  }

  const fragmento = document.createDocumentFragment();

  movimentacoes.forEach((movimentacao) => {
    const linha = document.createElement("tr");

    linha.appendChild(criarCelula("Data", formatarData(movimentacao.data_movimentacao)));
    linha.appendChild(
      criarCelula(
        "Investimento",
        movimentacao.nome_investimento || movimentacao.investimento || "—",
      ),
    );
    linha.appendChild(
      criarCelula("Movimentação", nomeTipoMovimentacao(movimentacao.tipo)),
    );

    const celulaValor = criarCelula(
      "Valor",
      MF.moedaBRL(movimentacao.valor),
    );
    celulaValor.classList.add("valor");
    linha.appendChild(celulaValor);

    const descricao = document.createElement("div");
    const texto = document.createElement("span");
    texto.textContent = movimentacao.descricao || "—";
    descricao.appendChild(texto);
    if (movimentacao.conta) {
      const conta = document.createElement("small");
      conta.textContent = `Conta: ${movimentacao.conta}`;
      descricao.appendChild(conta);
    }

    const celulaDescricao = document.createElement("td");
    celulaDescricao.dataset.rotulo = "Descrição";
    celulaDescricao.appendChild(descricao);
    linha.appendChild(celulaDescricao);

    fragmento.appendChild(linha);
  });

  listaMovimentacoes.appendChild(fragmento);
}

async function carregarMovimentacoes(id, opcoes = {}) {
  const investimento = obterInvestimento(id);
  ultimoInvestimentoHistorico = id;
  listaMovimentacoes.innerHTML =
    `<tr><td colspan="5">${SKELETON_INLINE}<span class="sr-only">Carregando movimentações</span></td></tr>`;

  try {
    const resultado = await MF.requisicao(
      `${API_INVESTIMENTOS}/${id}/movimentacoes`,
    );
    const movimentacoes = obterLista(resultado, ["movimentacoes"]);

    if (investimento) {
      tituloMovimentacoes.textContent = `Histórico — ${investimento.nome}`;
    }

    renderizarMovimentacoes(movimentacoes);

    if (opcoes.rolar !== false && secaoMovimentacoes) {
      const movimentoReduzido =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      secaoMovimentacoes.scrollIntoView({
        behavior: movimentoReduzido ? "auto" : "smooth",
        block: "start",
      });
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    listaMovimentacoes.innerHTML = "";
    const linha = document.createElement("tr");
    const celula = document.createElement("td");
    celula.colSpan = 5;
    celula.innerHTML = MF.estadoErro({
      titulo: "Não consegui carregar as movimentações agora.",
      descricao: "Verifique sua conexão e tente novamente.",
      aoTentarNovamente: () => carregarMovimentacoes(id, opcoes),
    });
    linha.appendChild(celula);
    listaMovimentacoes.appendChild(linha);
  }
}

// =====================================================
// ENCERRAR INVESTIMENTO
// =====================================================

async function encerrarInvestimento(investimento) {
  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: "Encerrar este investimento?",
    descricao: `"${investimento.nome || "Investimento"}" será marcado como encerrado. O histórico continuará disponível para consulta.`,
    rotuloConfirmar: "Sim, encerrar",
    rotuloCancelar: "Cancelar",
  });

  if (!confirmado) {
    return;
  }

  const botao = listaInvestimentos.querySelector(
    `button[data-acao="encerrar"][data-id="${investimento.id_investimento}"]`,
  );
  if (botao) {
    botao.disabled = true;
    botao.setAttribute("aria-busy", "true");
  }

  try {
    await MF.requisicao(
      `${API_INVESTIMENTOS}/${investimento.id_investimento}/encerrar`,
      { method: "PATCH" },
    );

    mostrarStatus("Investimento encerrado com sucesso.");
    await carregarInvestimentos();

    if (tituloCarteira) {
      tituloCarteira.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    if (botao) {
      botao.disabled = false;
      botao.removeAttribute("aria-busy");
    }

    mostrarAlerta(
      "Não consegui encerrar esse investimento agora. Tente novamente em instantes.",
    );
  }
}

// =====================================================
// AÇÕES DA LISTA
// =====================================================

listaInvestimentos.addEventListener("click", async (evento) => {
  const botao = evento.target.closest("button[data-acao]");
  if (!botao) {
    return;
  }

  const acao = botao.dataset.acao;
  const id = Number(botao.dataset.id);
  const investimento = obterInvestimento(id);

  if (!investimento) {
    return;
  }

  if (acao === "detalhes") {
    await carregarMovimentacoes(id);
    return;
  }

  if (acao === "movimentar") {
    abrirModalMovimentacao(investimento);
    return;
  }

  if (acao === "editar") {
    abrirEdicaoInvestimento(investimento);
    return;
  }

  if (acao === "encerrar") {
    await encerrarInvestimento(investimento);
  }
});

// =====================================================
// SAÍDA
// =====================================================

if (btnSair && modalSair) {
  btnSair.addEventListener("click", () => {
    erroSair.textContent = "";
    erroSair.hidden = true;
    btnConfirmarSaida.disabled = false;
    btnConfirmarSaida.textContent = "Sim, sair";
    btnConfirmarSaida.removeAttribute("aria-busy");
    MF.abrirDialogo(modalSair, { focoInicial: "#btnCancelarSaida" });
  });

  btnCancelarSaida.addEventListener("click", () => MF.fecharDialogo(modalSair));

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

// =====================================================
// INICIALIZAÇÃO
// =====================================================

async function iniciarPagina() {
  await Promise.all([carregarContas(), carregarInvestimentos()]);
}

iniciarPagina();
