/* =========================================================
   Leon$ — Assinaturas
   Usa MF.requisicao, MF.moedaBRL, MF.dataBR, MF.estados e MF.dialogos.
   Sem alert()/confirm()/prompt(): validação inline e diálogos nativos.
   ========================================================= */

const API_ASSINATURAS = "/api/assinaturas";
const API_CARTOES = "/api/cartoes";
const API_CATEGORIAS = "/api/lancamentos/categorias";

const listaAssinaturas = document.getElementById("listaAssinaturas");
const estadoAssinaturas = document.getElementById("estadoAssinaturas");
const alertaPagina = document.getElementById("alertaPagina");
const statusPagina = document.getElementById("statusPagina");
const quantidadeAssinaturas = document.getElementById("quantidadeAssinaturas");
const totalAtivas = document.getElementById("totalAtivas");
const totalPausadas = document.getElementById("totalPausadas");
const totalMensal = document.getElementById("totalMensal");
const btnNovaAssinatura = document.getElementById("btnNovaAssinatura");
const tituloMinhasAssinaturas = document.getElementById("tituloMinhasAssinaturas");

const modalAssinatura = document.getElementById("modalAssinatura");
const formAssinatura = document.getElementById("formAssinatura");
const tituloModalAssinatura = document.getElementById("tituloModalAssinatura");
const btnSalvarAssinatura = document.getElementById("btnSalvarAssinatura");
const btnFecharModal = document.getElementById("btnFecharModal");
const btnCancelarAssinatura = document.getElementById("btnCancelarAssinatura");
const mensagemAssinatura = document.getElementById("mensagemAssinatura");
const campoId = document.getElementById("idAssinatura");

const campoNome = document.getElementById("nomeAssinatura");
const campoDescricao = document.getElementById("descricaoAssinatura");
const campoCartao = document.getElementById("cartaoAssinatura");
const campoCategoria = document.getElementById("categoriaAssinatura");
const campoValor = document.getElementById("valorAssinatura");
const campoPeriodicidade = document.getElementById("periodicidadeAssinatura");
const campoDataPrimeira = document.getElementById("dataPrimeiraCobranca");

const erroNome = document.getElementById("erroNomeAssinatura");
const erroCartao = document.getElementById("erroCartaoAssinatura");
const erroValor = document.getElementById("erroValorAssinatura");
const erroPeriodicidade = document.getElementById("erroPeriodicidadeAssinatura");
const erroData = document.getElementById("erroDataAssinatura");

const modalHistorico = document.getElementById("modalHistorico");
const tituloHistorico = document.getElementById("tituloHistorico");
const listaHistorico = document.getElementById("listaHistorico");
const btnFecharHistorico = document.getElementById("btnFecharHistorico");

const modalSair = document.getElementById("modalSair");
const btnSair = document.getElementById("btnSair");
const btnCancelarSaida = document.getElementById("btnCancelarSaida");
const btnConfirmarSaida = document.getElementById("btnConfirmarSaida");
const erroSair = document.getElementById("erroSair");

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';
const VALOR_MAXIMO = 999999999999.99;
const PERIODICIDADES = ["mensal", "anual"];

let assinaturas = [];
let cartoes = [];
let categorias = [];
let carregandoAssinaturas = false;
let carregandoCartoes = false;
let cartoesCarregados = false;
let assinaturaHistoricoAtual = null;

// =====================================================
// MÁSCARA MONETÁRIA E DATAS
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

  if (!digitos) {
    return NaN;
  }

  return Number(digitos) / 100;
}

function formatarValorExistente(valor) {
  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    return "";
  }

  const centavos = Math.round(numero * 100);
  return formatarEntradaMoeda(String(centavos));
}

function dataLocalHoje() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function formatarData(valor) {
  return MF.dataBR(valor) || "—";
}

campoValor.addEventListener("input", () => {
  campoValor.value = formatarEntradaMoeda(campoValor.value);
  limparErroCampo(campoValor, erroValor);
});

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

function limparErroCampo(campo, elementoErro) {
  definirErroCampo(campo, elementoErro, "");
}

function limparErrosFormulario() {
  limparErroCampo(campoNome, erroNome);
  limparErroCampo(campoCartao, erroCartao);
  limparErroCampo(campoValor, erroValor);
  limparErroCampo(campoPeriodicidade, erroPeriodicidade);
  limparErroCampo(campoDataPrimeira, erroData);

  if (mensagemAssinatura) {
    mensagemAssinatura.textContent = "";
    mensagemAssinatura.hidden = true;
  }
}

// =====================================================
// CARREGAMENTO DE DADOS
// =====================================================

function mostrarCarregandoAssinaturas() {
  limparAlerta();

  if (estadoAssinaturas) {
    estadoAssinaturas.hidden = true;
    estadoAssinaturas.replaceChildren();
  }

  if (listaAssinaturas) {
    listaAssinaturas.hidden = false;
    listaAssinaturas.setAttribute("aria-busy", "true");
    listaAssinaturas.innerHTML = MF.skeleton({
      linhas: 4,
      rotulo: "Carregando assinaturas",
    });
  }

  [totalAtivas, totalPausadas, totalMensal].forEach((elemento) => {
    if (elemento) {
      elemento.innerHTML = SKELETON_INLINE;
      elemento.setAttribute("aria-busy", "true");
    }
  });

  if (quantidadeAssinaturas) {
    quantidadeAssinaturas.hidden = true;
  }
}

function mostrarErroAssinaturas() {
  if (listaAssinaturas) {
    listaAssinaturas.hidden = true;
    listaAssinaturas.removeAttribute("aria-busy");
  }

  [totalAtivas, totalPausadas, totalMensal].forEach((elemento) => {
    if (elemento) {
      elemento.textContent = "—";
      elemento.removeAttribute("aria-busy");
    }
  });

  if (quantidadeAssinaturas) {
    quantidadeAssinaturas.hidden = true;
  }

  if (!estadoAssinaturas) {
    return;
  }

  estadoAssinaturas.hidden = false;
  estadoAssinaturas.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar suas assinaturas agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: () => carregarAssinaturas(),
  });
}

async function carregarCartoes(recarregar = false) {
  if (carregandoCartoes) {
    return;
  }

  if (cartoesCarregados && !recarregar) {
    return;
  }

  carregandoCartoes = true;

  try {
    const resposta = await MF.requisicao(API_CARTOES);
    cartoes = Array.isArray(resposta) ? resposta : [];
    cartoesCarregados = true;
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }
    cartoes = [];
  } finally {
    carregandoCartoes = false;
    atualizarSelecaoCartoes();
  }
}

async function carregarCategorias() {
  try {
    const resposta = await MF.requisicao(API_CATEGORIAS);
    categorias = Array.isArray(resposta)
      ? resposta
      : resposta && Array.isArray(resposta.categorias)
        ? resposta.categorias
        : [];
  } catch (erro) {
    categorias = [];
  }

  atualizarSelecaoCategorias();
}

async function carregarAssinaturas() {
  if (carregandoAssinaturas) {
    return;
  }

  carregandoAssinaturas = true;
  mostrarCarregandoAssinaturas();

  try {
    const resposta = await MF.requisicao(API_ASSINATURAS);

    if (!Array.isArray(resposta)) {
      throw new MF.ErroApi("Resposta inválida ao carregar assinaturas.", 500, null);
    }

    assinaturas = resposta;
    renderizarAssinaturas();
    atualizarResumo();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroAssinaturas();
  } finally {
    carregandoAssinaturas = false;
  }
}

function atualizarSelecaoCartoes() {
  const valorAnterior = campoCartao.value;
  campoCartao.replaceChildren();

  const vazio = document.createElement("option");
  vazio.value = "";
  vazio.textContent = cartoes.length
    ? "Selecione um cartão"
    : "Nenhum cartão cadastrado";
  campoCartao.appendChild(vazio);

  cartoes
    .filter((cartao) => cartao.status === "ativo")
    .forEach((cartao) => {
      const opcao = document.createElement("option");
      opcao.value = cartao.id_cartao;
      opcao.textContent =
        `${cartao.nome} - ${cartao.banco_emissor || "Banco não informado"} ` +
        `- ${cartao.bandeira || "Cartão"}`;
      campoCartao.appendChild(opcao);
    });

  if (
    Array.from(campoCartao.options).some((opcao) => opcao.value === valorAnterior)
  ) {
    campoCartao.value = valorAnterior;
  }
}

function atualizarSelecaoCategorias() {
  const valorAnterior = campoCategoria.value;
  campoCategoria.replaceChildren();

  const vazio = document.createElement("option");
  vazio.value = "";
  vazio.textContent = "Sem categoria";
  campoCategoria.appendChild(vazio);

  categorias
    .filter((categoria) => categoria.tipo === "despesa")
    .forEach((categoria) => {
      const opcao = document.createElement("option");
      opcao.value = categoria.id_categoria;
      opcao.textContent = categoria.nome;
      campoCategoria.appendChild(opcao);
    });

  if (
    Array.from(campoCategoria.options).some(
      (opcao) => opcao.value === valorAnterior,
    )
  ) {
    campoCategoria.value = valorAnterior;
  }
}

// =====================================================
// RESUMO
// =====================================================

function atualizarResumo() {
  const ativas = assinaturas.filter((item) => item.status === "ativa");
  const pausadas = assinaturas.filter((item) => item.status === "pausada");

  const mensal = ativas.reduce((soma, item) => {
    const valor = Number(item.valor || 0);
    return soma + (item.periodicidade === "anual" ? valor / 12 : valor);
  }, 0);

  if (totalAtivas) {
    totalAtivas.textContent = String(ativas.length);
    totalAtivas.removeAttribute("aria-busy");
  }
  if (totalPausadas) {
    totalPausadas.textContent = String(pausadas.length);
    totalPausadas.removeAttribute("aria-busy");
  }
  if (totalMensal) {
    totalMensal.textContent = MF.moedaBRL(mensal);
    totalMensal.removeAttribute("aria-busy");
  }
  if (quantidadeAssinaturas) {
    quantidadeAssinaturas.textContent = `${assinaturas.length} ${
      assinaturas.length === 1 ? "assinatura" : "assinaturas"
    }`;
    quantidadeAssinaturas.hidden = false;
  }
}

// =====================================================
// RENDERIZAÇÃO DA LISTA
// =====================================================

function obterTextoPeriodicidade(periodicidade) {
  return periodicidade === "anual" ? "Anual" : "Mensal";
}

function obterBadgeStatus(status) {
  const badge = document.createElement("span");
  badge.className = "badge";

  if (status === "ativa") {
    badge.classList.add("badge-sucesso");
    badge.textContent = "Ativa";
  } else if (status === "pausada") {
    badge.classList.add("badge-aviso");
    badge.textContent = "Pausada";
  } else if (status === "cancelada") {
    badge.classList.add("badge-neutro");
    badge.textContent = "Cancelada";
  } else {
    badge.classList.add("badge-neutro");
    badge.textContent = status || "Desconhecido";
  }

  return badge;
}

function criarInfo(rotulo, valor) {
  const bloco = document.createElement("div");
  bloco.className = "ass-info";

  const termo = document.createElement("span");
  termo.textContent = rotulo;

  const descricao = document.createElement("strong");
  descricao.textContent = valor || "—";

  bloco.append(termo, descricao);
  return bloco;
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

function criarCartaoAssinatura(assinatura) {
  const status = String(assinatura.status || "").toLowerCase();
  const cancelada = status === "cancelada";
  const pausada = status === "pausada";
  const valor = Number(assinatura.valor || 0);
  const valorMensal =
    assinatura.periodicidade === "anual" ? valor / 12 : valor;

  const cartao = document.createElement("article");
  cartao.className = "ass-card";
  if (cancelada) {
    cartao.classList.add("ass-card-cancelada");
  } else if (pausada) {
    cartao.classList.add("ass-card-pausada");
  }
  cartao.dataset.id = String(assinatura.id_assinatura);
  cartao.setAttribute("aria-labelledby", `titulo-assinatura-${assinatura.id_assinatura}`);

  const topo = document.createElement("div");
  topo.className = "ass-card-topo";

  const identificacao = document.createElement("div");
  identificacao.className = "ass-identificacao";

  const icone = document.createElement("span");
  icone.className = "ass-icone";
  icone.setAttribute("aria-hidden", "true");
  icone.textContent = String(assinatura.nome || "A").trim().charAt(0).toUpperCase() || "A";

  const titulos = document.createElement("div");
  const nome = document.createElement("h3");
  nome.id = `titulo-assinatura-${assinatura.id_assinatura}`;
  nome.textContent = assinatura.nome || "Assinatura";
  const descricao = document.createElement("p");
  descricao.className = "ass-descricao";
  descricao.textContent = assinatura.descricao || "Assinatura recorrente";
  titulos.append(nome, descricao);

  identificacao.append(icone, titulos);
  topo.append(identificacao, obterBadgeStatus(status));
  cartao.appendChild(topo);

  if (assinatura.ultimo_erro) {
    const alerta = document.createElement("div");
    alerta.className = "alerta alerta-aviso ass-alerta-erro";
    alerta.setAttribute("role", "note");

    const texto = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent = "Última cobrança falhou";
    const detalhe = document.createElement("p");
    detalhe.textContent = String(assinatura.ultimo_erro);
    const orientacao = document.createElement("p");
    orientacao.className = "ass-alerta-orientacao";
    orientacao.textContent =
      "Reative ou edite a assinatura e confira o cartão para voltar a cobrar.";
    texto.append(titulo, detalhe, orientacao);

    alerta.appendChild(texto);
    cartao.appendChild(alerta);
  }

  const valorBloco = document.createElement("div");
  valorBloco.className = "ass-valor";
  const valorRotulo = document.createElement("span");
  valorRotulo.textContent = "Valor da cobrança";
  const valorForte = document.createElement("strong");
  valorForte.textContent = MF.moedaBRL(valor);
  const valorDetalhe = document.createElement("small");
  valorDetalhe.textContent =
    `Cobrança ${obterTextoPeriodicidade(assinatura.periodicidade).toLowerCase()} — ` +
    `equivalente a ${MF.moedaBRL(valorMensal)}/mês`;
  valorBloco.append(valorRotulo, valorForte, valorDetalhe);
  cartao.appendChild(valorBloco);

  const informacoes = document.createElement("div");
  informacoes.className = "ass-informacoes";
  const cartaoTexto = assinatura.ultimos_quatro_digitos
    ? `${assinatura.nome_cartao || "Cartão"} •••• ${assinatura.ultimos_quatro_digitos}`
    : assinatura.nome_cartao || "Cartão não informado";

  informacoes.append(
    criarInfo("Cartão", cartaoTexto),
    criarInfo("Categoria", assinatura.nome_categoria || "Sem categoria"),
    criarInfo("Periodicidade", obterTextoPeriodicidade(assinatura.periodicidade)),
    criarInfo("Cobranças registradas", String(Number(assinatura.total_cobrancas || 0))),
    criarInfo("Primeira cobrança", formatarData(assinatura.data_primeira_cobranca)),
  );
  cartao.appendChild(informacoes);

  const proxima = document.createElement("div");
  proxima.className = "ass-proxima";
  const proximaRotulo = document.createElement("span");
  proximaRotulo.textContent = cancelada
    ? "Situação"
    : pausada
      ? "Próxima cobrança prevista"
      : "Próxima cobrança";
  const proximaValor = document.createElement("strong");
  proximaValor.textContent = cancelada
    ? "Assinatura encerrada"
    : formatarData(assinatura.proxima_cobranca);
  proxima.append(proximaRotulo, proximaValor);
  cartao.appendChild(proxima);

  const acoes = document.createElement("div");
  acoes.className = "ass-acoes";
  acoes.appendChild(criarBotaoAcao("Histórico", "historico", assinatura.id_assinatura));

  if (!cancelada) {
    acoes.appendChild(criarBotaoAcao("Editar", "editar", assinatura.id_assinatura));

    if (pausada) {
      acoes.appendChild(
        criarBotaoAcao("Reativar", "reativar", assinatura.id_assinatura, "btn-secundario ass-btn-reativar"),
      );
    } else {
      acoes.appendChild(
        criarBotaoAcao("Pausar", "pausar", assinatura.id_assinatura, "btn-secundario ass-btn-pausar"),
      );
    }

    acoes.appendChild(
      criarBotaoAcao(
        "Cancelar assinatura",
        "cancelar",
        assinatura.id_assinatura,
        "btn-secundario ass-btn-cancelar",
      ),
    );
  }

  cartao.appendChild(acoes);
  return cartao;
}

function renderizarAssinaturas() {
  if (!listaAssinaturas || !estadoAssinaturas) {
    return;
  }

  listaAssinaturas.replaceChildren();
  listaAssinaturas.removeAttribute("aria-busy");
  estadoAssinaturas.replaceChildren();

  if (assinaturas.length === 0) {
    listaAssinaturas.hidden = true;
    estadoAssinaturas.hidden = false;
    estadoAssinaturas.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma assinatura por aqui ainda.",
      descricao:
        "Cadastre seus serviços recorrentes e eu mostro quanto pesam no mês.",
      acao: {
        rotulo: "Criar assinatura",
        aoClicar: () => abrirNovaAssinatura(),
      },
    });
    return;
  }

  estadoAssinaturas.hidden = true;
  listaAssinaturas.hidden = false;

  assinaturas.forEach((assinatura) => {
    listaAssinaturas.appendChild(criarCartaoAssinatura(assinatura));
  });
}

// =====================================================
// DIÁLOGO DE CADASTRO E EDIÇÃO
// =====================================================

function abrirNovaAssinatura() {
  limparAlerta();
  formAssinatura.reset();
  limparErrosFormulario();
  campoId.value = "";
  tituloModalAssinatura.textContent = "Nova assinatura";
  btnSalvarAssinatura.textContent = "Salvar assinatura";
  campoDataPrimeira.value = dataLocalHoje();
  atualizarSelecaoCartoes();
  atualizarSelecaoCategorias();

  MF.abrirDialogo(modalAssinatura, { focoInicial: "#nomeAssinatura" });
}

function abrirEdicaoAssinatura(assinatura) {
  limparAlerta();
  formAssinatura.reset();
  limparErrosFormulario();

  campoId.value = String(assinatura.id_assinatura);
  tituloModalAssinatura.textContent = "Editar assinatura";
  btnSalvarAssinatura.textContent = "Salvar alterações";

  campoNome.value = assinatura.nome || "";
  campoDescricao.value = assinatura.descricao || "";
  atualizarSelecaoCartoes();
  if (assinatura.id_cartao) {
    campoCartao.value = String(assinatura.id_cartao);
  }
  atualizarSelecaoCategorias();
  campoCategoria.value = assinatura.id_categoria
    ? String(assinatura.id_categoria)
    : "";
  campoValor.value = formatarValorExistente(assinatura.valor);
  campoPeriodicidade.value =
    assinatura.periodicidade === "anual" ? "anual" : "mensal";
  campoDataPrimeira.value = String(assinatura.data_primeira_cobranca || "").slice(
    0,
    10,
  );

  MF.abrirDialogo(modalAssinatura, { focoInicial: "#nomeAssinatura" });
}

function fecharModalAssinatura() {
  MF.fecharDialogo(modalAssinatura);
}

btnNovaAssinatura.addEventListener("click", async () => {
  limparAlerta();

  if (!cartoesCarregados) {
    await carregarCartoes();
  }

  const ativos = cartoes.filter((cartao) => cartao.status === "ativo");

  if (ativos.length === 0) {
    mostrarAlerta(
      "Cadastre um cartão ativo antes de criar uma assinatura.",
      { href: "cartoes.html", rotulo: "Ir para Cartões" },
    );
    return;
  }

  abrirNovaAssinatura();
});

btnFecharModal.addEventListener("click", fecharModalAssinatura);
btnCancelarAssinatura.addEventListener("click", fecharModalAssinatura);

modalAssinatura.addEventListener("click", (evento) => {
  if (evento.target === modalAssinatura) {
    fecharModalAssinatura();
  }
});

modalAssinatura.addEventListener("close", () => {
  formAssinatura.reset();
  limparErrosFormulario();
});

[
  [campoNome, erroNome],
  [campoCartao, erroCartao],
  [campoValor, erroValor],
  [campoPeriodicidade, erroPeriodicidade],
  [campoDataPrimeira, erroData],
].forEach(([campo, erro]) => {
  campo.addEventListener("input", () => limparErroCampo(campo, erro));
  campo.addEventListener("change", () => limparErroCampo(campo, erro));
});

// SALVAR (CRIAR OU EDITAR)

formAssinatura.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  limparErrosFormulario();

  const id = campoId.value;
  const dados = {
    nome: campoNome.value.trim(),
    descricao: campoDescricao.value.trim(),
    id_cartao: Number(campoCartao.value),
    id_categoria: campoCategoria.value || null,
    valor: converterMoedaParaNumero(campoValor.value),
    periodicidade: campoPeriodicidade.value,
    data_primeira_cobranca: campoDataPrimeira.value,
  };

  let primeiroInvalido = null;

  if (!dados.nome) {
    definirErroCampo(campoNome, erroNome, "Informe o nome do serviço.");
    primeiroInvalido = primeiroInvalido || campoNome;
  } else if (dados.nome.length > 150) {
    definirErroCampo(campoNome, erroNome, "Use no máximo 150 caracteres.");
    primeiroInvalido = primeiroInvalido || campoNome;
  }

  if (!dados.id_cartao || !Number.isFinite(dados.id_cartao)) {
    definirErroCampo(campoCartao, erroCartao, "Selecione um cartão ativo.");
    primeiroInvalido = primeiroInvalido || campoCartao;
  }

  if (!Number.isFinite(dados.valor) || dados.valor <= 0) {
    definirErroCampo(campoValor, erroValor, "Informe um valor maior que zero.");
    primeiroInvalido = primeiroInvalido || campoValor;
  } else if (dados.valor > VALOR_MAXIMO) {
    definirErroCampo(campoValor, erroValor, "O valor máximo é R$ 999.999.999.999,99.");
    primeiroInvalido = primeiroInvalido || campoValor;
  }

  if (!PERIODICIDADES.includes(dados.periodicidade)) {
    definirErroCampo(
      campoPeriodicidade,
      erroPeriodicidade,
      "Escolha entre mensal e anual.",
    );
    primeiroInvalido = primeiroInvalido || campoPeriodicidade;
  }

  if (!dados.data_primeira_cobranca) {
    definirErroCampo(
      campoDataPrimeira,
      erroData,
      "Informe a data da primeira cobrança.",
    );
    primeiroInvalido = primeiroInvalido || campoDataPrimeira;
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  btnSalvarAssinatura.disabled = true;
  btnSalvarAssinatura.setAttribute("aria-busy", "true");
  btnSalvarAssinatura.textContent = "Salvando...";

  try {
    await MF.requisicao(id ? `${API_ASSINATURAS}/${id}` : API_ASSINATURAS, {
      method: id ? "PUT" : "POST",
      body: dados,
    });

    const mensagem = id
      ? "Assinatura atualizada com sucesso."
      : "Assinatura cadastrada com sucesso.";

    fecharModalAssinatura();
    mostrarStatus(mensagem);
    await carregarAssinaturas();

    if (id) {
      const botaoEditar = listaAssinaturas.querySelector(
        `button[data-acao="editar"][data-id="${id}"]`,
      );
      if (botaoEditar) {
        botaoEditar.focus();
        return;
      }
    }

    if (tituloMinhasAssinaturas) {
      tituloMinhasAssinaturas.focus();
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui salvar sua assinatura agora. Seus dados continuam aqui — tente novamente.";

    mensagemAssinatura.textContent = mensagem;
    mensagemAssinatura.hidden = false;
  } finally {
    btnSalvarAssinatura.disabled = false;
    btnSalvarAssinatura.removeAttribute("aria-busy");
    btnSalvarAssinatura.textContent = id
      ? "Salvar alterações"
      : "Salvar assinatura";
  }
});

// =====================================================
// PAUSAR, REATIVAR, CANCELAR E HISTÓRICO
// =====================================================

const ACOES_STATUS = {
  pausar: {
    novoStatus: "pausada",
    titulo: "Pausar esta assinatura?",
    rotuloConfirmar: "Sim, pausar",
    mensagem: "Assinatura pausada com sucesso.",
    descricao: (nome) =>
      `A cobrança de "${nome}" fica suspensa até você reativar.`,
    foco: "reativar",
  },
  reativar: {
    novoStatus: "ativa",
    titulo: "Reativar esta assinatura?",
    rotuloConfirmar: "Sim, reativar",
    mensagem: "Assinatura reativada com sucesso.",
    descricao: (nome) =>
      `A cobrança de "${nome}" volta a ser registrada na próxima data prevista.`,
    foco: "pausar",
  },
  cancelar: {
    novoStatus: "cancelada",
    titulo: "Cancelar esta assinatura?",
    rotuloConfirmar: "Sim, cancelar assinatura",
    mensagem: "Assinatura cancelada com sucesso.",
    descricao: (nome) =>
      `"${nome}" será encerrada permanentemente. Essa ação não pode ser desfeita.`,
    foco: null,
  },
};

async function alterarStatusAssinatura(assinatura, acao) {
  const config = ACOES_STATUS[acao];

  if (!config) {
    return;
  }

  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: config.titulo,
    descricao: config.descricao(assinatura.nome || "Assinatura"),
    rotuloConfirmar: config.rotuloConfirmar,
    rotuloCancelar: "Cancelar",
  });

  if (!confirmado) {
    return;
  }

  const botao = listaAssinaturas.querySelector(
    `button[data-acao="${acao}"][data-id="${assinatura.id_assinatura}"]`,
  );

  if (botao) {
    botao.disabled = true;
    botao.setAttribute("aria-busy", "true");
  }

  try {
    await MF.requisicao(
      `${API_ASSINATURAS}/${assinatura.id_assinatura}/status`,
      { method: "PATCH", body: { status: config.novoStatus } },
    );

    mostrarStatus(config.mensagem);
    await carregarAssinaturas();

    const seletorFoco = config.foco
      ? `button[data-acao="${config.foco}"][data-id="${assinatura.id_assinatura}"]`
      : "";
    const alvoFoco = seletorFoco
      ? listaAssinaturas.querySelector(seletorFoco)
      : null;

    if (alvoFoco) {
      alvoFoco.focus();
    } else if (tituloMinhasAssinaturas) {
      tituloMinhasAssinaturas.focus();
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
      "Não consegui atualizar essa assinatura agora. Tente novamente em instantes.",
    );
  }
}

function abrirDialogoHistorico(origem) {
  MF.abrirDialogo(modalHistorico, {
    origem,
    focoInicial: "#btnFecharHistorico",
  });
}

async function carregarHistorico(assinatura) {
  if (!listaHistorico) {
    return;
  }

  listaHistorico.innerHTML = MF.skeleton({
    linhas: 4,
    rotulo: "Carregando histórico de cobranças",
  });

  try {
    const cobrancas = await MF.requisicao(
      `${API_ASSINATURAS}/${assinatura.id_assinatura}/cobrancas`,
    );

    if (!Array.isArray(cobrancas) || cobrancas.length === 0) {
      listaHistorico.innerHTML = MF.estadoVazio({
        titulo: "Nenhuma cobrança registrada.",
        descricao: "Quando essa assinatura for cobrada, o registro aparece aqui.",
        ilustracao: "assets/mascote/leon-vazio.svg",
      });
      return;
    }

    listaHistorico.replaceChildren();

    cobrancas.forEach((cobranca) => {
      const item = document.createElement("article");
      item.className = "ass-historico-item";

      const info = document.createElement("div");
      info.className = "ass-historico-info";

      const titulo = document.createElement("strong");
      titulo.textContent = cobranca.descricao || assinatura.nome || "Cobrança";

      const data = document.createElement("span");
      data.textContent = `Data da cobrança: ${formatarData(cobranca.data_cobranca)}`;

      const nota = document.createElement("span");
      nota.textContent = "Registro interno do sistema";

      info.append(titulo, data, nota);

      const valor = document.createElement("strong");
      valor.className = "ass-historico-valor";
      valor.textContent = MF.moedaBRL(cobranca.valor);

      item.append(info, valor);
      listaHistorico.appendChild(item);
    });
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    listaHistorico.innerHTML = MF.estadoErro({
      titulo: "Não consegui carregar o histórico agora.",
      descricao: "Verifique sua conexão e tente novamente.",
      aoTentarNovamente: () => carregarHistorico(assinatura),
    });
  }
}

async function abrirHistorico(assinatura, origem) {
  assinaturaHistoricoAtual = assinatura;
  tituloHistorico.textContent = `Histórico — ${assinatura.nome || "Assinatura"}`;
  abrirDialogoHistorico(origem);
  await carregarHistorico(assinatura);
}

btnFecharHistorico.addEventListener("click", () => {
  MF.fecharDialogo(modalHistorico);
});

modalHistorico.addEventListener("click", (evento) => {
  if (evento.target === modalHistorico) {
    MF.fecharDialogo(modalHistorico);
  }
});

modalHistorico.addEventListener("close", () => {
  assinaturaHistoricoAtual = null;
  if (listaHistorico) {
    listaHistorico.replaceChildren();
  }
});

// Delegação de ações da lista
listaAssinaturas.addEventListener("click", async (evento) => {
  const botao = evento.target.closest("button[data-acao]");

  if (!botao) {
    return;
  }

  const id = Number(botao.dataset.id);
  const acao = botao.dataset.acao;
  const assinatura = assinaturas.find(
    (item) => Number(item.id_assinatura) === id,
  );

  if (!assinatura) {
    return;
  }

  if (acao === "editar") {
    abrirEdicaoAssinatura(assinatura);
    return;
  }

  if (acao === "historico") {
    await abrirHistorico(assinatura, botao);
    return;
  }

  if (ACOES_STATUS[acao]) {
    await alterarStatusAssinatura(assinatura, acao);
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

async function carregarPagina() {
  await Promise.all([carregarCartoes(), carregarCategorias(), carregarAssinaturas()]);
}

carregarPagina();
