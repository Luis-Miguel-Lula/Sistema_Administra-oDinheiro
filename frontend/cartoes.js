/* =========================================================
   Leon$ — Cartões, compras parceladas e faturas
   Usa MF.requisicao, MF.moedaBRL, MF.dataBR, MF.estados e
   MF.dialogos. Sem alert()/confirm(): validação inline e
   diálogos acessíveis. Dados do usuário renderizados via DOM API.
   ========================================================= */

const API_CARTOES = "/api/cartoes";
const API_COMPRAS = "/api/compras-cartao";
const PASTA_BANDEIRAS = "assets/bandeiras/";

const TEMAS_POR_BANCO = new Map([
  ["nubank", "nubank"],
  ["nu bank", "nubank"],
  ["itau", "itau"],
  ["itau unibanco", "itau"],
  ["bradesco", "bradesco"],
  ["banco do brasil", "banco-do-brasil"],
  ["bb", "banco-do-brasil"],
  ["santander", "santander"],
  ["inter", "inter"],
  ["banco inter", "inter"],
  ["c6", "c6-bank"],
  ["c6 bank", "c6-bank"],
  ["caixa", "caixa"],
  ["caixa economica", "caixa"],
  ["caixa economica federal", "caixa"],
  ["picpay", "picpay"],
  ["pic pay", "picpay"],
  ["mercado pago", "mercado-pago"],
  ["mercadopago", "mercado-pago"],
]);

const BANDEIRAS = new Map([
  ["visa", { arquivo: `${PASTA_BANDEIRAS}visa.svg`, rotulo: "Visa" }],
  [
    "mastercard",
    { arquivo: `${PASTA_BANDEIRAS}mastercard.svg`, rotulo: "Mastercard" },
  ],
  ["master card", { arquivo: `${PASTA_BANDEIRAS}mastercard.svg`, rotulo: "Mastercard" }],
  ["elo", { arquivo: `${PASTA_BANDEIRAS}elo.svg`, rotulo: "Elo" }],
  [
    "american express",
    { arquivo: `${PASTA_BANDEIRAS}american-express.svg`, rotulo: "American Express" },
  ],
  ["amex", { arquivo: `${PASTA_BANDEIRAS}american-express.svg`, rotulo: "American Express" }],
  ["hipercard", { arquivo: `${PASTA_BANDEIRAS}hipercard.svg`, rotulo: "Hipercard" }],
  ["outra", { arquivo: `${PASTA_BANDEIRAS}outra.svg`, rotulo: "Outra" }],
  ["outro", { arquivo: `${PASTA_BANDEIRAS}outra.svg`, rotulo: "Outra" }],
]);

const $ = (id) => document.getElementById(id);

function normalizarChaveCartao(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function obterTemaBanco(banco) {
  return TEMAS_POR_BANCO.get(normalizarChaveCartao(banco)) || "outro";
}

function obterBandeiraVisual(bandeira) {
  const chave = normalizarChaveCartao(bandeira);
  const visual = BANDEIRAS.get(chave);
  const nome = typeof bandeira === "string" ? bandeira.trim() : "";

  if (visual) {
    return {
      arquivo: visual.arquivo,
      rotuloAcessivel:
        visual.rotulo === "Outra"
          ? "Outra bandeira"
          : `Bandeira ${visual.rotulo}`,
    };
  }

  return {
    arquivo: `${PASTA_BANDEIRAS}outra.svg`,
    rotuloAcessivel: nome
      ? `Bandeira ${nome}`
      : "Bandeira não informada",
  };
}

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';

const statusPagina = $("statusPagina");
const alertaPagina = $("alertaPagina");

const limiteTotal = $("limiteTotal");
const limiteUtilizado = $("limiteUtilizado");
const limiteDisponivel = $("limiteDisponivel");
const quantidadeCartoes = $("quantidadeCartoes");

const listaCartoes = $("listaCartoes");
const estadoCartoes = $("estadoCartoes");
const listaCompras = $("listaCompras");
const estadoCompras = $("estadoCompras");
const tabelaComprasWrap = $("tabelaComprasWrap");
const listaFaturas = $("listaFaturas");
const estadoFaturas = $("estadoFaturas");

const modalCartao = $("modalCartao");
const formularioCartao = $("formCartao");
const tituloModal = $("tituloModal");
const campoIdCartao = $("idCartao");
const campoNomeCartao = $("nome");
const campoBancoEmissor = $("bancoEmissor");
const campoBandeira = $("bandeira");
const campoUltimosDigitos = $("ultimosDigitos");
const campoLimite = $("limite");
const campoDiaFechamento = $("diaFechamento");
const campoDiaVencimento = $("diaVencimento");
const erroNomeCartao = $("erroNomeCartao");
const erroUltimosDigitos = $("erroUltimosDigitos");
const erroLimite = $("erroLimite");
const erroDiaFechamento = $("erroDiaFechamento");
const erroDiaVencimento = $("erroDiaVencimento");
const mensagemFormulario = $("mensagemFormulario");
const btnSalvarCartao = $("btnSalvar");

const modalCompra = $("modalCompra");
const formularioCompra = $("formCompra");
const campoCompraDescricao = $("compraDescricao");
const campoCompraCartao = $("compraCartao");
const campoCompraCategoria = $("compraCategoria");
const campoCompraValor = $("compraValor");
const campoCompraParcelas = $("compraParcelas");
const campoCompraData = $("compraData");
const errosCompra = {
  descricao: $("erroDescricaoCompra"),
  cartao: $("erroCartaoCompra"),
  valor: $("erroValorCompra"),
  parcelas: $("erroParcelasCompra"),
  data: $("erroDataCompra"),
};
const previaParcela = $("previaParcela");
const mensagemCompra = $("mensagemCompra");
const btnSalvarCompra = $("btnSalvarCompra");

const modalPagamento = $("modalPagamento");
const formularioPagamento = $("formPagamento");
const campoIdFaturaPagamento = $("idFaturaPagamento");
const campoNomeFaturaPagamento = $("nomeFaturaPagamento");
const campoContaPagamento = $("contaPagamento");
const saldoContaPagamento = $("saldoContaPagamento");
const campoValorPagamento = $("valorPagamento");
const campoDataPagamento = $("dataPagamento");
const campoDescricaoPagamento = $("descricaoPagamento");
const errosPagamento = {
  conta: $("erroContaPagamento"),
  valor: $("erroValorPagamento"),
  data: $("erroDataPagamento"),
  descricao: $("erroDescricaoPagamento"),
};
const mensagemPagamento = $("mensagemPagamento");
const btnSalvarPagamento = $("btnSalvarPagamento");

const modalSair = $("modalSair");
const btnSair = $("btnSair");
const btnCancelarSaida = $("btnCancelarSaida");
const btnConfirmarSaida = $("btnConfirmarSaida");
const erroSair = $("erroSair");

let contasPagamento = [];
let cartoes = [];
let compras = [];
let faturas = [];
let contaPagamentoPreferida = null;
let carregandoCartoes = false;
let carregandoCompras = false;
let carregandoFaturas = false;

// =========================================================
// MÁSCARA E CONVERSÃO DE VALORES MONETÁRIOS
// =========================================================

function formatarEntradaMoeda(valor) {
  const digitos = String(valor ?? "")
    .replace(/\D/g, "")
    .slice(0, 14);

  if (!digitos) {
    return "";
  }

  return MF.moedaBRL(Number(digitos) / 100);
}

function converterMoedaParaNumero(valor) {
  const digitos = String(valor ?? "").replace(/\D/g, "");

  if (!digitos) {
    return 0;
  }

  return Number(digitos) / 100;
}

function formatarValorExistente(valor) {
  if (valor === null || valor === undefined || valor === "") {
    return "";
  }

  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    return "";
  }

  const centavos = Math.round(numero * 100);
  return formatarEntradaMoeda(String(centavos));
}

// =========================================================
// DATAS
// =========================================================

function dataLocalHoje() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function obterProximaOcorrencia(diaInformado) {
  const dia = Number(diaInformado);

  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    return null;
  }

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  function criarData(ano, mes) {
    const ultimoDia = new Date(ano, mes + 1, 0).getDate();
    const diaValido = Math.min(dia, ultimoDia);
    return new Date(ano, mes, diaValido);
  }

  let proximaData = criarData(hoje.getFullYear(), hoje.getMonth());

  if (proximaData < hoje) {
    proximaData = criarData(hoje.getFullYear(), hoje.getMonth() + 1);
  }

  return proximaData;
}

function dataParaISO(data) {
  if (!(data instanceof Date) || Number.isNaN(data.getTime())) {
    return "";
  }

  const diaFormatado = String(data.getDate()).padStart(2, "0");
  const mesFormatado = String(data.getMonth() + 1).padStart(2, "0");
  return `${data.getFullYear()}-${mesFormatado}-${diaFormatado}`;
}

function calcularProximaData(diaInformado) {
  const proximaData = obterProximaOcorrencia(diaInformado);
  const dataISO = dataParaISO(proximaData);

  if (!dataISO) {
    return "—";
  }

  const [ano, mes, dia] = dataISO.split("-");
  return `${dia}/${mes}/${ano}`;
}

function preencherCampoData(campo, diaInformado) {
  const dataISO = dataParaISO(obterProximaOcorrencia(diaInformado));
  campo.value = dataISO;

  if (dataISO) {
    campo.dataset.valorInicial = dataISO;
    campo.dataset.diaOriginal = String(diaInformado);
  } else {
    delete campo.dataset.valorInicial;
    delete campo.dataset.diaOriginal;
  }
}

function obterDiaDoCampoData(campo) {
  const diaOriginal = campo.dataset.diaOriginal;
  const valorInicial = campo.dataset.valorInicial;

  if (diaOriginal && valorInicial && campo.value === valorInicial) {
    return Number(diaOriginal);
  }

  const partes = String(campo.value || "").split("-");
  if (partes.length !== 3) {
    return NaN;
  }

  return Number(partes[2]);
}

// =========================================================
// FEEDBACK DA PÁGINA
// =========================================================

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

    if (typeof opcoes.aoClicar === "function") {
      link.addEventListener("click", (evento) => {
        evento.preventDefault();
        opcoes.aoClicar();
      });
    }

    alertaPagina.appendChild(link);
  }

  alertaPagina.hidden = false;
}

// =========================================================
// VALIDAÇÃO INLINE
// =========================================================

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

function limparErroCampo(campo, elementoErro) {
  definirErroCampo(campo, elementoErro, "");
}

function limparErrosCartao() {
  limparErroCampo(campoNomeCartao, erroNomeCartao);
  limparErroCampo(campoUltimosDigitos, erroUltimosDigitos);
  limparErroCampo(campoLimite, erroLimite);
  limparErroCampo(campoDiaFechamento, erroDiaFechamento);
  limparErroCampo(campoDiaVencimento, erroDiaVencimento);

  if (mensagemFormulario) {
    mensagemFormulario.textContent = "";
    mensagemFormulario.hidden = true;
  }
}

function limparErrosCompra() {
  limparErroCampo(campoCompraDescricao, errosCompra.descricao);
  limparErroCampo(campoCompraCartao, errosCompra.cartao);
  limparErroCampo(campoCompraValor, errosCompra.valor);
  limparErroCampo(campoCompraParcelas, errosCompra.parcelas);
  limparErroCampo(campoCompraData, errosCompra.data);

  if (mensagemCompra) {
    mensagemCompra.textContent = "";
    mensagemCompra.hidden = true;
  }
}

function limparErrosPagamento() {
  limparErroCampo(campoContaPagamento, errosPagamento.conta);
  limparErroCampo(campoValorPagamento, errosPagamento.valor);
  limparErroCampo(campoDataPagamento, errosPagamento.data);
  limparErroCampo(campoDescricaoPagamento, errosPagamento.descricao);

  if (mensagemPagamento) {
    mensagemPagamento.textContent = "";
    mensagemPagamento.hidden = true;
  }
}

// =========================================================
// CARREGAMENTO: CARTÕES
// =========================================================

function mostrarCarregandoCartoes() {
  limparAlerta();

  if (estadoCartoes) {
    estadoCartoes.hidden = true;
    estadoCartoes.replaceChildren();
  }

  if (listaCartoes) {
    listaCartoes.hidden = false;
    listaCartoes.setAttribute("aria-busy", "true");
    listaCartoes.innerHTML = MF.skeleton({
      linhas: 3,
      rotulo: "Carregando cartões",
    });
  }

  [limiteTotal, limiteUtilizado, limiteDisponivel].forEach((elemento) => {
    if (!elemento) {
      return;
    }

    elemento.innerHTML = SKELETON_INLINE;
    elemento.setAttribute("aria-busy", "true");
  });

  if (quantidadeCartoes) {
    quantidadeCartoes.textContent = "Carregando…";
  }
}

function mostrarErroCartoes() {
  if (listaCartoes) {
    listaCartoes.hidden = true;
    listaCartoes.replaceChildren();
    listaCartoes.removeAttribute("aria-busy");
  }

  [limiteTotal, limiteUtilizado, limiteDisponivel].forEach((elemento) => {
    if (!elemento) {
      return;
    }

    elemento.textContent = "—";
    elemento.removeAttribute("aria-busy");
  });

  if (quantidadeCartoes) {
    quantidadeCartoes.textContent = "—";
  }

  if (!estadoCartoes) {
    return;
  }

  estadoCartoes.hidden = false;
  estadoCartoes.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar seus cartões agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: carregarCartoes,
  });
}

function atualizarResumo() {
  const ativos = cartoes.filter((cartao) => cartao.status === "ativo");

  const total = ativos.reduce(
    (soma, cartao) => soma + Number(cartao.limite || 0),
    0,
  );

  const utilizado = ativos.reduce(
    (soma, cartao) => soma + Number(cartao.limite_utilizado || 0),
    0,
  );

  const disponivel = Math.max(total - utilizado, 0);

  if (limiteTotal) {
    limiteTotal.textContent = MF.moedaBRL(total);
    limiteTotal.removeAttribute("aria-busy");
  }

  if (limiteUtilizado) {
    limiteUtilizado.textContent = MF.moedaBRL(utilizado);
    limiteUtilizado.removeAttribute("aria-busy");
  }

  if (limiteDisponivel) {
    limiteDisponivel.textContent = MF.moedaBRL(disponivel);
    limiteDisponivel.removeAttribute("aria-busy");
  }

  if (quantidadeCartoes) {
    quantidadeCartoes.textContent = `${ativos.length} ${
      ativos.length === 1 ? "cartão ativo" : "cartões ativos"
    }`;
  }
}

function criarCartaoItem(cartao) {
  const inativo = cartao.status !== "ativo";
  const limite = Number(cartao.limite || 0);
  const utilizado = Number(cartao.limite_utilizado || 0);
  const disponivel = Number(
    cartao.limite_disponivel ?? Math.max(limite - utilizado, 0),
  );

  const percentual =
    limite > 0
      ? Math.min(Math.max((utilizado / limite) * 100, 0), 100)
      : 0;

  const banco = cartao.banco_emissor || "Outro";
  const temaBanco = obterTemaBanco(banco);
  const bandeiraVisual = obterBandeiraVisual(cartao.bandeira);

  const article = document.createElement("article");
  article.className = "cartao-item";
  if (inativo) {
    article.classList.add("inativo");
  }

  const visual = document.createElement("div");
  visual.className = "cartao-visual";
  visual.dataset.tema = temaBanco;

  const bancoEl = document.createElement("span");
  bancoEl.className = "cartao-banco";
  bancoEl.textContent = banco;

  const nomeEl = document.createElement("span");
  nomeEl.className = "cartao-nome";
  nomeEl.textContent = cartao.nome || "Cartão";

  const digitosEl = document.createElement("span");
  digitosEl.className = "cartao-digitos";
  digitosEl.textContent = `•••• ${cartao.ultimos_quatro_digitos || "----"}`;

  const bandeiraEl = document.createElement("span");
  bandeiraEl.className = "cartao-bandeira";

  const bandeiraImg = document.createElement("img");
  bandeiraImg.src = bandeiraVisual.arquivo;
  bandeiraImg.alt = bandeiraVisual.rotuloAcessivel;
  bandeiraImg.width = 66;
  bandeiraImg.height = 22;
  bandeiraImg.decoding = "async";
  bandeiraEl.appendChild(bandeiraImg);

  const topoVisual = document.createElement("div");
  topoVisual.className = "cartao-visual-topo";
  topoVisual.append(bancoEl, bandeiraEl);

  visual.append(topoVisual, nomeEl, digitosEl);

  const statusLinha = document.createElement("div");
  statusLinha.className = "cartao-status-linha";

  const statusEl = document.createElement("span");
  statusEl.className = inativo ? "badge badge-neutro" : "badge badge-sucesso";
  statusEl.textContent = inativo ? "Inativo" : "Ativo";
  statusLinha.appendChild(statusEl);

  const infoGrid = document.createElement("dl");
  infoGrid.className = "cartao-info-grid";

  const adicionarInfo = (rotulo, valor) => {
    const bloco = document.createElement("div");
    bloco.className = "cartao-info";

    const termo = document.createElement("dt");
    termo.textContent = rotulo;

    const descricao = document.createElement("dd");
    descricao.textContent = valor;

    bloco.append(termo, descricao);
    infoGrid.appendChild(bloco);
  };

  adicionarInfo("Limite total", MF.moedaBRL(limite));
  adicionarInfo("Utilizado", MF.moedaBRL(utilizado));
  adicionarInfo("Disponível", MF.moedaBRL(disponivel));
  adicionarInfo("Próximo fechamento", calcularProximaData(cartao.dia_fechamento));
  adicionarInfo("Próximo vencimento", calcularProximaData(cartao.dia_vencimento));

  const progresso = document.createElement("div");
  progresso.className = "progresso-container";
  progresso.setAttribute("role", "progressbar");
  progresso.setAttribute("aria-label", "Limite utilizado");
  progresso.setAttribute("aria-valuemin", "0");
  progresso.setAttribute("aria-valuemax", "100");
  progresso.setAttribute("aria-valuenow", String(Math.round(percentual)));

  const barra = document.createElement("div");
  barra.className = "progresso-barra";
  barra.style.width = `${percentual}%`;
  progresso.appendChild(barra);

  article.append(visual, statusLinha, infoGrid, progresso);

  if (!inativo) {
    const acoes = document.createElement("div");
    acoes.className = "acoes-cartao";

    const editar = document.createElement("button");
    editar.type = "button";
    editar.className = "btn btn-secundario btn-pequeno";
    editar.textContent = "Editar";
    editar.addEventListener("click", () => abrirModalCartao(cartao));

    const desativar = document.createElement("button");
    desativar.type = "button";
    desativar.className =
      "btn btn-secundario btn-pequeno cartao-btn-desativar";
    desativar.textContent = "Desativar";
    desativar.addEventListener("click", () => desativarCartao(cartao));

    acoes.append(editar, desativar);
    article.appendChild(acoes);
  }

  return article;
}

function renderizarCartoes() {
  atualizarResumo();

  if (!listaCartoes || !estadoCartoes) {
    return;
  }

  if (cartoes.length === 0) {
    listaCartoes.hidden = true;
    listaCartoes.replaceChildren();
    listaCartoes.removeAttribute("aria-busy");

    estadoCartoes.hidden = false;
    estadoCartoes.innerHTML = MF.estadoVazio({
      titulo: "Nenhum cartão ativo por aqui ainda.",
      descricao:
        "Cadastre seu primeiro cartão para acompanhar limites, compras e faturas.",
      acao: {
        rotulo: "Cadastrar cartão",
        aoClicar: () => abrirModalCartao(),
      },
    });
  } else {
    estadoCartoes.hidden = true;
    estadoCartoes.replaceChildren();

    listaCartoes.hidden = false;
    listaCartoes.removeAttribute("aria-busy");
    listaCartoes.replaceChildren();

    cartoes.forEach((cartao) => {
      listaCartoes.appendChild(criarCartaoItem(cartao));
    });
  }

  atualizarSelecaoCartoes();
}

function atualizarSelecaoCartoes() {
  const seletor = $("compraCartao");

  if (!seletor) {
    return;
  }

  const valorAnterior = seletor.value;
  const ativos = cartoes.filter((cartao) => cartao.status === "ativo");

  seletor.replaceChildren();

  const inicial = document.createElement("option");
  inicial.value = "";
  inicial.textContent = "Selecione um cartão";
  seletor.appendChild(inicial);

  ativos.forEach((cartao) => {
    const opcao = document.createElement("option");
    opcao.value = String(cartao.id_cartao);
    opcao.textContent = `${cartao.nome} - ${cartao.banco_emissor || "Banco não informado"} - ${cartao.bandeira || "Cartão"}`;
    seletor.appendChild(opcao);
  });

  if (ativos.some((cartao) => String(cartao.id_cartao) === valorAnterior)) {
    seletor.value = valorAnterior;
  }
}

async function carregarCartoes() {
  if (carregandoCartoes) {
    return;
  }

  carregandoCartoes = true;
  mostrarCarregandoCartoes();

  try {
    const dados = await MF.requisicao(API_CARTOES);
    cartoes = Array.isArray(dados) ? dados : [];
    renderizarCartoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    cartoes = [];
    atualizarSelecaoCartoes();
    mostrarErroCartoes();
  } finally {
    carregandoCartoes = false;
  }
}

// =========================================================
// CARREGAMENTO: COMPRAS
// =========================================================

function mostrarCarregandoCompras() {
  limparAlerta();

  if (estadoCompras) {
    estadoCompras.hidden = true;
    estadoCompras.replaceChildren();
  }

  if (tabelaComprasWrap) {
    tabelaComprasWrap.hidden = false;
  }

  if (listaCompras) {
    listaCompras.setAttribute("aria-busy", "true");
    listaCompras.innerHTML =
      `<tr class="cartoes-linha-carregando"><td colspan="6">` +
      MF.skeleton({ linhas: 2, rotulo: "Carregando compras" }) +
      `</td></tr>`;
  }
}

function mostrarErroCompras() {
  if (tabelaComprasWrap) {
    tabelaComprasWrap.hidden = true;
  }

  if (listaCompras) {
    listaCompras.replaceChildren();
    listaCompras.removeAttribute("aria-busy");
  }

  if (!estadoCompras) {
    return;
  }

  estadoCompras.hidden = false;
  estadoCompras.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar suas compras agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: carregarCompras,
  });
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
    conteudoEl.textContent =
      conteudo === null || conteudo === undefined ? "" : String(conteudo);
  }

  td.append(rotuloEl, conteudoEl);
  return td;
}

function renderizarCompras() {
  if (!listaCompras) {
    return;
  }

  listaCompras.replaceChildren();
  listaCompras.removeAttribute("aria-busy");

  if (!estadoCompras || !tabelaComprasWrap) {
    return;
  }

  if (compras.length === 0) {
    tabelaComprasWrap.hidden = true;
    estadoCompras.hidden = false;
    estadoCompras.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma compra por aqui ainda.",
      descricao:
        "Registre sua primeira compra e eu distribuo as parcelas nas faturas.",
      acao: {
        rotulo: "Registrar compra",
        aoClicar: () => abrirModalCompra(),
      },
    });
    return;
  }

  estadoCompras.hidden = true;
  estadoCompras.replaceChildren();
  tabelaComprasWrap.hidden = false;

  compras.forEach((compra) => {
    const tr = document.createElement("tr");
    tr.className = "compra-linha";

    tr.appendChild(
      criarCelula(
        "Descrição",
        "celula-descricao",
        compra.descricao || "Compra",
      ),
    );
    tr.appendChild(
      criarCelula("Cartão", "celula-cartao", compra.nome_cartao || "—"),
    );
    tr.appendChild(
      criarCelula(
        "Categoria",
        "celula-categoria",
        compra.nome_categoria || "Sem categoria",
      ),
    );
    tr.appendChild(
      criarCelula(
        "Data",
        "celula-data",
        MF.dataBR(compra.data_compra) || "—",
      ),
    );

    const parcelas = Number(compra.quantidade_parcelas) || 1;
    tr.appendChild(
      criarCelula("Parcelas", "celula-parcelas", `${parcelas}x`),
    );

    const valor = document.createElement("strong");
    valor.textContent = MF.moedaBRL(compra.valor_total);
    tr.appendChild(criarCelula("Valor total", "celula-valor", valor));

    listaCompras.appendChild(tr);
  });
}

async function carregarCompras() {
  if (carregandoCompras) {
    return;
  }

  carregandoCompras = true;
  mostrarCarregandoCompras();

  try {
    const dados = await MF.requisicao(`${API_COMPRAS}/compras`);
    compras = Array.isArray(dados) ? dados : [];
    renderizarCompras();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    compras = [];
    mostrarErroCompras();
  } finally {
    carregandoCompras = false;
  }
}

// =========================================================
// CARREGAMENTO: FATURAS
// =========================================================

function mostrarCarregandoFaturas() {
  limparAlerta();

  if (estadoFaturas) {
    estadoFaturas.hidden = true;
    estadoFaturas.replaceChildren();
  }

  if (listaFaturas) {
    listaFaturas.hidden = false;
    listaFaturas.setAttribute("aria-busy", "true");
    listaFaturas.innerHTML = MF.skeleton({
      linhas: 3,
      rotulo: "Carregando faturas",
    });
  }
}

function mostrarErroFaturas() {
  if (listaFaturas) {
    listaFaturas.hidden = true;
    listaFaturas.replaceChildren();
    listaFaturas.removeAttribute("aria-busy");
  }

  if (!estadoFaturas) {
    return;
  }

  estadoFaturas.hidden = false;
  estadoFaturas.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar suas faturas agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: carregarFaturas,
  });
}

function dadosStatusFatura(status) {
  const mapa = {
    aberta: { rotulo: "Aberta", classe: "badge badge-aviso" },
    fechada: { rotulo: "Fechada", classe: "badge badge-neutro" },
    paga: { rotulo: "Paga", classe: "badge badge-sucesso" },
    cancelada: { rotulo: "Cancelada", classe: "badge badge-neutro" },
  };

  if (mapa[status]) {
    return mapa[status];
  }

  return {
    rotulo: status
      ? status.charAt(0).toUpperCase() + status.slice(1)
      : "—",
    classe: "badge badge-neutro",
  };
}

function criarFaturaCard(fatura) {
  const status = String(fatura.status || "").toLowerCase();
  const infoStatus = dadosStatusFatura(status);

  const article = document.createElement("article");
  article.className = "fatura-card";

  const topo = document.createElement("div");
  topo.className = "fatura-topo";

  const tituloWrap = document.createElement("div");
  tituloWrap.className = "fatura-titulo";

  const titulo = document.createElement("h3");
  titulo.textContent = fatura.nome_cartao || "Cartão";

  const referencia = document.createElement("p");
  referencia.className = "fatura-referencia";
  referencia.textContent = `Referência: ${MF.dataBR(fatura.mes_referencia) || "—"}`;

  tituloWrap.append(titulo, referencia);

  const badge = document.createElement("span");
  badge.className = infoStatus.classe;
  badge.textContent = infoStatus.rotulo;

  topo.append(tituloWrap, badge);

  const linhas = document.createElement("div");
  linhas.className = "fatura-linhas";

  const adicionarLinha = (rotulo, valor) => {
    const linha = document.createElement("div");
    linha.className = "fatura-linha";

    const span = document.createElement("span");
    span.textContent = rotulo;

    const strong = document.createElement("strong");
    strong.textContent = valor;

    linha.append(span, strong);
    linhas.appendChild(linha);
  };

  adicionarLinha("Valor total", MF.moedaBRL(fatura.valor_total));
  adicionarLinha("Valor pago", MF.moedaBRL(fatura.valor_pago));
  adicionarLinha("Em aberto", MF.moedaBRL(fatura.valor_pendente));
  adicionarLinha("Fechamento", MF.dataBR(fatura.data_fechamento) || "—");
  adicionarLinha("Vencimento", MF.dataBR(fatura.data_vencimento) || "—");

  article.append(topo, linhas);

  if (
    Number(fatura.valor_pendente) > 0 &&
    status !== "paga" &&
    status !== "cancelada"
  ) {
    const pagar = document.createElement("button");
    pagar.type = "button";
    pagar.className = "btn btn-primario btn-pequeno btn-pagar-fatura";
    pagar.textContent = "Pagar fatura";
    pagar.addEventListener("click", () => abrirModalPagamento(fatura));
    article.appendChild(pagar);
  }

  return article;
}

function renderizarFaturas() {
  if (!listaFaturas || !estadoFaturas) {
    return;
  }

  if (faturas.length === 0) {
    listaFaturas.hidden = true;
    listaFaturas.replaceChildren();
    listaFaturas.removeAttribute("aria-busy");

    estadoFaturas.hidden = false;
    estadoFaturas.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma fatura por aqui ainda.",
      descricao:
        "Registre uma compra no cartão e as faturas aparecem aqui.",
      acao: {
        rotulo: "Registrar compra",
        aoClicar: () => abrirModalCompra(),
      },
    });
    return;
  }

  estadoFaturas.hidden = true;
  estadoFaturas.replaceChildren();

  listaFaturas.hidden = false;
  listaFaturas.removeAttribute("aria-busy");
  listaFaturas.replaceChildren();

  faturas.forEach((fatura) => {
    listaFaturas.appendChild(criarFaturaCard(fatura));
  });
}

async function carregarFaturas() {
  if (carregandoFaturas) {
    return;
  }

  carregandoFaturas = true;
  mostrarCarregandoFaturas();

  try {
    const dados = await MF.requisicao(`${API_COMPRAS}/faturas`);
    faturas = Array.isArray(dados) ? dados : [];
    renderizarFaturas();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    faturas = [];
    mostrarErroFaturas();
  } finally {
    carregandoFaturas = false;
  }
}

// =========================================================
// CARREGAMENTO: CATEGORIAS E CONTAS
// =========================================================

async function carregarCategorias() {
  const seletor = $("compraCategoria");

  if (!seletor) {
    return;
  }

  const montarInicial = (texto) => {
    seletor.replaceChildren();
    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent = texto;
    seletor.appendChild(inicial);
  };

  try {
    const resposta = await MF.requisicao("/api/lancamentos/categorias");
    const categorias = Array.isArray(resposta)
      ? resposta
      : (resposta && resposta.categorias) || [];

    montarInicial("Sem categoria");

    categorias
      .filter((categoria) => categoria.tipo === "despesa")
      .forEach((categoria) => {
        const opcao = document.createElement("option");
        opcao.value = String(categoria.id_categoria);
        opcao.textContent = categoria.nome;
        seletor.appendChild(opcao);
      });
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    montarInicial("Sem categoria");
  }
}

async function carregarContasPagamento() {
  const seletor = $("contaPagamento");

  if (!seletor) {
    return;
  }

  const valorAnterior = seletor.value;

  try {
    const resposta = await MF.requisicao("/api/contas");
    contasPagamento = Array.isArray(resposta) ? resposta : [];

    const contasAtivas = contasPagamento.filter(
      (conta) => conta.status === "ativa",
    );

    seletor.replaceChildren();

    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent =
      contasAtivas.length === 0
        ? "Nenhuma conta ativa encontrada"
        : "Selecione uma conta";
    seletor.appendChild(inicial);

    contasAtivas.forEach((conta) => {
      const opcao = document.createElement("option");
      opcao.value = String(conta.id_conta);
      opcao.textContent = `${conta.nome} — Saldo: ${MF.moedaBRL(conta.saldo_atual)}`;
      seletor.appendChild(opcao);
    });

    if (contasAtivas.some((conta) => String(conta.id_conta) === valorAnterior)) {
      seletor.value = valorAnterior;
    }

    atualizarSaldoContaPagamento();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    contasPagamento = [];
    seletor.replaceChildren();

    const inicial = document.createElement("option");
    inicial.value = "";
    inicial.textContent = "Não consegui carregar suas contas";
    seletor.appendChild(inicial);

    atualizarSaldoContaPagamento();
  }
}

// =========================================================
// DIÁLOGO: CARTÃO (CADASTRO E EDIÇÃO)
// =========================================================

function fecharModalCartao() {
  MF.fecharDialogo(modalCartao);
}

function abrirModalCartao(cartao = null) {
  limparAlerta();
  formularioCartao.reset();
  campoIdCartao.value = "";
  limparErrosCartao();

  tituloModal.textContent = cartao ? "Editar cartão" : "Novo cartão";

  if (cartao) {
    campoIdCartao.value = cartao.id_cartao;
    campoNomeCartao.value = cartao.nome || "";
    campoBancoEmissor.value = cartao.banco_emissor || "";
    campoBandeira.value = cartao.bandeira || "";
    campoUltimosDigitos.value = cartao.ultimos_quatro_digitos || "";
    campoLimite.value = formatarValorExistente(cartao.limite);
    preencherCampoData(campoDiaFechamento, cartao.dia_fechamento);
    preencherCampoData(campoDiaVencimento, cartao.dia_vencimento);
  } else {
    delete campoDiaFechamento.dataset.valorInicial;
    delete campoDiaFechamento.dataset.diaOriginal;
    delete campoDiaVencimento.dataset.valorInicial;
    delete campoDiaVencimento.dataset.diaOriginal;
  }

  MF.abrirDialogo(modalCartao, { focoInicial: "#nome" });
}

$("btnNovoCartao").addEventListener("click", () => abrirModalCartao());
$("btnFecharModal").addEventListener("click", fecharModalCartao);
$("btnCancelar").addEventListener("click", fecharModalCartao);

modalCartao.addEventListener("click", (evento) => {
  if (evento.target === modalCartao) {
    fecharModalCartao();
  }
});

modalCartao.addEventListener("close", () => {
  formularioCartao.reset();
  campoIdCartao.value = "";
  limparErrosCartao();
});

campoNomeCartao.addEventListener("input", () =>
  limparErroCampo(campoNomeCartao, erroNomeCartao),
);

campoUltimosDigitos.addEventListener("input", () => {
  campoUltimosDigitos.value = campoUltimosDigitos.value
    .replace(/\D/g, "")
    .slice(0, 4);
  limparErroCampo(campoUltimosDigitos, erroUltimosDigitos);
});

campoLimite.addEventListener("input", () => {
  campoLimite.value = formatarEntradaMoeda(campoLimite.value);
  limparErroCampo(campoLimite, erroLimite);
});

campoDiaFechamento.addEventListener("input", () =>
  limparErroCampo(campoDiaFechamento, erroDiaFechamento),
);

campoDiaVencimento.addEventListener("input", () =>
  limparErroCampo(campoDiaVencimento, erroDiaVencimento),
);

formularioCartao.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosCartao();

  const id = campoIdCartao.value;
  const nome = campoNomeCartao.value.trim();
  const digitos = campoUltimosDigitos.value.trim();
  const limiteTexto = campoLimite.value.trim();
  const limite = converterMoedaParaNumero(limiteTexto);
  const fechamento = obterDiaDoCampoData(campoDiaFechamento);
  const vencimento = obterDiaDoCampoData(campoDiaVencimento);

  let primeiroInvalido = null;

  if (!nome) {
    definirErroCampo(
      campoNomeCartao,
      erroNomeCartao,
      "Dê um nome para o cartão para reconhecê-lo depois.",
    );
    primeiroInvalido = primeiroInvalido || campoNomeCartao;
  }

  if (!limiteTexto || !Number.isFinite(limite) || limite <= 0) {
    definirErroCampo(
      campoLimite,
      erroLimite,
      "Informe um limite maior que zero.",
    );
    primeiroInvalido = primeiroInvalido || campoLimite;
  }

  if (!campoDiaFechamento.value) {
    definirErroCampo(
      campoDiaFechamento,
      erroDiaFechamento,
      "Informe a data de fechamento.",
    );
    primeiroInvalido = primeiroInvalido || campoDiaFechamento;
  } else if (
    !Number.isInteger(fechamento) ||
    fechamento < 1 ||
    fechamento > 31
  ) {
    definirErroCampo(
      campoDiaFechamento,
      erroDiaFechamento,
      "Informe uma data de fechamento válida.",
    );
    primeiroInvalido = primeiroInvalido || campoDiaFechamento;
  }

  if (!campoDiaVencimento.value) {
    definirErroCampo(
      campoDiaVencimento,
      erroDiaVencimento,
      "Informe a data de vencimento.",
    );
    primeiroInvalido = primeiroInvalido || campoDiaVencimento;
  } else if (
    !Number.isInteger(vencimento) ||
    vencimento < 1 ||
    vencimento > 31
  ) {
    definirErroCampo(
      campoDiaVencimento,
      erroDiaVencimento,
      "Informe uma data de vencimento válida.",
    );
    primeiroInvalido = primeiroInvalido || campoDiaVencimento;
  }

  if (digitos && !/^\d{4}$/.test(digitos)) {
    definirErroCampo(
      campoUltimosDigitos,
      erroUltimosDigitos,
      "Informe exatamente os quatro últimos dígitos.",
    );
    primeiroInvalido = primeiroInvalido || campoUltimosDigitos;
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  const dados = {
    nome,
    banco_emissor: campoBancoEmissor.value,
    bandeira: campoBandeira.value,
    ultimos_quatro_digitos: digitos,
    limite,
    dia_fechamento: fechamento,
    dia_vencimento: vencimento,
  };

  btnSalvarCartao.disabled = true;
  btnSalvarCartao.setAttribute("aria-busy", "true");

  try {
    const resultado = await MF.requisicao(
      id ? `${API_CARTOES}/${id}` : API_CARTOES,
      {
        method: id ? "PUT" : "POST",
        body: dados,
      },
    );

    const mensagem =
      resultado && resultado.mensagem
        ? resultado.mensagem
        : id
          ? "Cartão atualizado com sucesso!"
          : "Cartão cadastrado com sucesso!";

    fecharModalCartao();
    mostrarStatus(mensagem);
    await carregarCartoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui salvar seu cartão agora. Seus dados continuam aqui — tente novamente.";

    mensagemFormulario.textContent = mensagem;
    mensagemFormulario.hidden = false;
  } finally {
    btnSalvarCartao.disabled = false;
    btnSalvarCartao.removeAttribute("aria-busy");
  }
});

async function desativarCartao(cartao) {
  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: "Desativar este cartão?",
    descricao: `O cartão "${cartao.nome}" deixa de aceitar novas compras e sai do limite total.`,
    rotuloConfirmar: "Sim, desativar",
    rotuloCancelar: "Cancelar",
  });

  if (!confirmado) {
    return;
  }

  try {
    const resultado = await MF.requisicao(
      `${API_CARTOES}/${cartao.id_cartao}/desativar`,
      { method: "PATCH" },
    );

    mostrarStatus(
      resultado && resultado.mensagem
        ? resultado.mensagem
        : "Cartão desativado com sucesso!",
    );
    await carregarCartoes();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarAlerta(
      "Não consegui desativar esse cartão agora. Tente novamente.",
    );
  }
}

// =========================================================
// DIÁLOGO: COMPRA
// =========================================================

function atualizarPreviaParcela() {
  if (!previaParcela) {
    return;
  }

  const valor = converterMoedaParaNumero(campoCompraValor.value);
  const parcelas = Number(campoCompraParcelas.value);

  if (!Number.isFinite(valor) || valor <= 0 || parcelas < 1) {
    previaParcela.textContent =
      "Preencha o valor para visualizar as parcelas.";
    return;
  }

  const valorCentavos = Math.round(valor * 100);
  const parcelaBase = Math.floor(valorCentavos / parcelas);
  const resto = valorCentavos % parcelas;
  const primeiraParcela = (parcelaBase + (resto > 0 ? 1 : 0)) / 100;

  previaParcela.textContent =
    `${parcelas}x de aproximadamente ${MF.moedaBRL(primeiraParcela)}. ` +
    `O valor será distribuído automaticamente nas faturas.`;
}

function fecharModalCompra() {
  MF.fecharDialogo(modalCompra);
}

function abrirModalCompra() {
  limparAlerta();

  const ativos = cartoes.filter((cartao) => cartao.status === "ativo");

  if (ativos.length === 0) {
    mostrarAlerta(
      "Cadastre um cartão ativo antes de registrar uma compra.",
      {
        href: "#btnNovoCartao",
        rotulo: "Cadastrar cartão",
        aoClicar: () => abrirModalCartao(),
      },
    );
    return;
  }

  formularioCompra.reset();
  limparErrosCompra();
  atualizarSelecaoCartoes();

  campoCompraData.value = dataLocalHoje();
  atualizarPreviaParcela();

  MF.abrirDialogo(modalCompra, { focoInicial: "#compraDescricao" });
}

$("btnNovaCompra").addEventListener("click", abrirModalCompra);
$("btnFecharCompra").addEventListener("click", fecharModalCompra);
$("btnCancelarCompra").addEventListener("click", fecharModalCompra);

modalCompra.addEventListener("click", (evento) => {
  if (evento.target === modalCompra) {
    fecharModalCompra();
  }
});

campoCompraParcelas.addEventListener("change", atualizarPreviaParcela);

campoCompraValor.addEventListener("input", () => {
  campoCompraValor.value = formatarEntradaMoeda(campoCompraValor.value);
  limparErroCampo(campoCompraValor, errosCompra.valor);
  atualizarPreviaParcela();
});

campoCompraDescricao.addEventListener("input", () =>
  limparErroCampo(campoCompraDescricao, errosCompra.descricao),
);

campoCompraCartao.addEventListener("change", () =>
  limparErroCampo(campoCompraCartao, errosCompra.cartao),
);

campoCompraData.addEventListener("change", () =>
  limparErroCampo(campoCompraData, errosCompra.data),
);

formularioCompra.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosCompra();

  const descricao = campoCompraDescricao.value.trim();
  const idCartaoTexto = campoCompraCartao.value;
  const cartaoAtivo = cartoes.some(
    (cartao) =>
      String(cartao.id_cartao) === idCartaoTexto && cartao.status === "ativo",
  );
  const valorTexto = campoCompraValor.value.trim();
  const valorTotal = converterMoedaParaNumero(valorTexto);
  const parcelas = Number(campoCompraParcelas.value);
  const dataCompra = campoCompraData.value;

  let primeiroInvalido = null;

  if (!descricao) {
    definirErroCampo(
      campoCompraDescricao,
      errosCompra.descricao,
      "Descreva a compra para reconhecê-la depois.",
    );
    primeiroInvalido = primeiroInvalido || campoCompraDescricao;
  }

  if (!idCartaoTexto || !cartaoAtivo) {
    definirErroCampo(
      campoCompraCartao,
      errosCompra.cartao,
      "Selecione um cartão ativo.",
    );
    primeiroInvalido = primeiroInvalido || campoCompraCartao;
  }

  if (!valorTexto || !Number.isFinite(valorTotal) || valorTotal <= 0) {
    definirErroCampo(
      campoCompraValor,
      errosCompra.valor,
      "Informe um valor de compra maior que zero.",
    );
    primeiroInvalido = primeiroInvalido || campoCompraValor;
  }

  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 48) {
    definirErroCampo(
      campoCompraParcelas,
      errosCompra.parcelas,
      "Escolha entre 1 e 48 parcelas.",
    );
    primeiroInvalido = primeiroInvalido || campoCompraParcelas;
  }

  if (!dataCompra) {
    definirErroCampo(
      campoCompraData,
      errosCompra.data,
      "Informe a data da compra.",
    );
    primeiroInvalido = primeiroInvalido || campoCompraData;
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  const dados = {
    id_cartao: Number(idCartaoTexto),
    id_categoria: campoCompraCategoria.value || null,
    descricao,
    valor_total: valorTotal,
    quantidade_parcelas: parcelas,
    data_compra: dataCompra,
  };

  btnSalvarCompra.disabled = true;
  btnSalvarCompra.setAttribute("aria-busy", "true");

  try {
    const resultado = await MF.requisicao(`${API_COMPRAS}/compras`, {
      method: "POST",
      body: dados,
    });

    const mensagem =
      resultado && resultado.mensagem
        ? resultado.mensagem
        : "Compra registrada com sucesso!";

    fecharModalCompra();
    mostrarStatus(mensagem);

    await Promise.all([
      carregarCartoes(),
      carregarCompras(),
      carregarFaturas(),
    ]);
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui registrar sua compra agora. Seus dados continuam aqui — tente novamente.";

    mensagemCompra.textContent = mensagem;
    mensagemCompra.hidden = false;
  } finally {
    btnSalvarCompra.disabled = false;
    btnSalvarCompra.removeAttribute("aria-busy");
  }
});

// =========================================================
// DIÁLOGO: PAGAMENTO DE FATURA
// =========================================================

function atualizarSaldoContaPagamento() {
  const idConta = Number(campoContaPagamento.value);
  const conta = contasPagamento.find(
    (item) => Number(item.id_conta) === idConta && item.status === "ativa",
  );

  if (!conta) {
    saldoContaPagamento.textContent =
      "Selecione uma conta para visualizar o saldo.";
    return;
  }

  saldoContaPagamento.textContent = `Saldo disponível: ${MF.moedaBRL(conta.saldo_atual)}`;
}

function fecharModalPagamento() {
  MF.fecharDialogo(modalPagamento);
}

function abrirModalPagamento(fatura) {
  limparAlerta();

  const contasAtivas = contasPagamento.filter(
    (conta) => conta.status === "ativa",
  );

  if (contasAtivas.length === 0) {
    mostrarAlerta(
      "Você precisa ter uma conta bancária ativa para pagar a fatura.",
      { href: "contas.html", rotulo: "Ir para Minhas contas" },
    );
    return;
  }

  formularioPagamento.reset();
  limparErrosPagamento();

  campoIdFaturaPagamento.value = fatura.id_fatura;
  campoNomeFaturaPagamento.value = `${fatura.nome_cartao || "Cartão"} — Em aberto: ${MF.moedaBRL(fatura.valor_pendente)}`;
  campoDataPagamento.value = dataLocalHoje();
  campoDescricaoPagamento.value = "Pagamento de fatura do cartão";
  campoValorPagamento.value = "";

  if (
    contaPagamentoPreferida &&
    contasAtivas.some(
      (conta) =>
        Number(conta.id_conta) === Number(contaPagamentoPreferida),
    )
  ) {
    campoContaPagamento.value = String(contaPagamentoPreferida);
  } else {
    campoContaPagamento.value = "";
  }

  atualizarSaldoContaPagamento();

  MF.abrirDialogo(modalPagamento, { focoInicial: "#contaPagamento" });
}

$("btnFecharPagamento").addEventListener("click", fecharModalPagamento);
$("btnCancelarPagamento").addEventListener("click", fecharModalPagamento);

modalPagamento.addEventListener("click", (evento) => {
  if (evento.target === modalPagamento) {
    fecharModalPagamento();
  }
});

campoContaPagamento.addEventListener("change", () => {
  limparErroCampo(campoContaPagamento, errosPagamento.conta);
  atualizarSaldoContaPagamento();
});

campoValorPagamento.addEventListener("input", () => {
  campoValorPagamento.value = formatarEntradaMoeda(
    campoValorPagamento.value,
  );
  limparErroCampo(campoValorPagamento, errosPagamento.valor);
});

campoDataPagamento.addEventListener("change", () =>
  limparErroCampo(campoDataPagamento, errosPagamento.data),
);

campoDescricaoPagamento.addEventListener("input", () =>
  limparErroCampo(campoDescricaoPagamento, errosPagamento.descricao),
);

formularioPagamento.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosPagamento();

  const idFatura = Number(campoIdFaturaPagamento.value);
  const idContaTexto = campoContaPagamento.value;
  const idConta = Number(idContaTexto);
  const valorTexto = campoValorPagamento.value.trim();
  const valorPago = converterMoedaParaNumero(valorTexto);
  const dataPagamento = campoDataPagamento.value;
  const descricao = campoDescricaoPagamento.value.trim();

  const conta = contasPagamento.find(
    (item) => Number(item.id_conta) === idConta && item.status === "ativa",
  );
  const fatura = faturas.find(
    (item) => Number(item.id_fatura) === idFatura,
  );

  let primeiroInvalido = null;

  if (!idContaTexto || !conta) {
    definirErroCampo(
      campoContaPagamento,
      errosPagamento.conta,
      "Selecione a conta que vai pagar a fatura.",
    );
    primeiroInvalido = primeiroInvalido || campoContaPagamento;
  }

  if (!valorTexto || !Number.isFinite(valorPago) || valorPago <= 0) {
    definirErroCampo(
      campoValorPagamento,
      errosPagamento.valor,
      "Informe um valor de pagamento válido.",
    );
    primeiroInvalido = primeiroInvalido || campoValorPagamento;
  }

  if (!dataPagamento) {
    definirErroCampo(
      campoDataPagamento,
      errosPagamento.data,
      "Informe a data do pagamento.",
    );
    primeiroInvalido = primeiroInvalido || campoDataPagamento;
  }

  if (!descricao) {
    definirErroCampo(
      campoDescricaoPagamento,
      errosPagamento.descricao,
      "Informe uma descrição para o pagamento.",
    );
    primeiroInvalido = primeiroInvalido || campoDescricaoPagamento;
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  if (!fatura) {
    mensagemPagamento.textContent =
      "Não foi possível identificar a fatura selecionada.";
    mensagemPagamento.hidden = false;
    return;
  }

  if (valorPago > Number(conta.saldo_atual)) {
    definirErroCampo(
      campoValorPagamento,
      errosPagamento.valor,
      "O valor informado é maior que o saldo da conta.",
    );
    campoValorPagamento.focus();
    return;
  }

  if (valorPago > Number(fatura.valor_pendente)) {
    definirErroCampo(
      campoValorPagamento,
      errosPagamento.valor,
      "O pagamento não pode ser maior que o valor pendente da fatura.",
    );
    campoValorPagamento.focus();
    return;
  }

  const dados = {
    id_conta: idConta,
    valor_pago: valorPago,
    data_pagamento: dataPagamento,
    descricao,
  };

  btnSalvarPagamento.disabled = true;
  btnSalvarPagamento.setAttribute("aria-busy", "true");

  try {
    const resultado = await MF.requisicao(
      `${API_COMPRAS}/faturas/${idFatura}/pagamentos`,
      { method: "POST", body: dados },
    );

    contaPagamentoPreferida = idConta;

    const mensagem =
      resultado && resultado.mensagem
        ? resultado.mensagem
        : "Pagamento registrado com sucesso!";

    fecharModalPagamento();
    mostrarStatus(mensagem);

    await Promise.all([
      carregarCartoes(),
      carregarFaturas(),
      carregarContasPagamento(),
    ]);
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui registrar o pagamento agora. Seus dados continuam aqui — tente novamente.";

    mensagemPagamento.textContent = mensagem;
    mensagemPagamento.hidden = false;
  } finally {
    btnSalvarPagamento.disabled = false;
    btnSalvarPagamento.removeAttribute("aria-busy");
  }
});

// =========================================================
// SAIR DA CONTA
// =========================================================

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

// =========================================================
// INICIALIZAÇÃO
// =========================================================

function carregarPagina() {
  limparAlerta();

  Promise.all([
    carregarCartoes(),
    carregarCompras(),
    carregarFaturas(),
    carregarCategorias(),
    carregarContasPagamento(),
  ]);
}

carregarPagina();
