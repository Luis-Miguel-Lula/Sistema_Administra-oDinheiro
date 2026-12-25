const API_ASSINATURAS = "/api/assinaturas";
const API_CARTOES = "/api/cartoes";
const API_CATEGORIAS = "/api/lancamentos/categorias";

const listaAssinaturas = document.getElementById("listaAssinaturas");

const modalAssinatura = document.getElementById("modalAssinatura");
const modalHistorico = document.getElementById("modalHistorico");

const formularioAssinatura = document.getElementById("formAssinatura");

let assinaturas = [];
let cartoes = [];
let categorias = [];

// =====================================================
// FUNÇÕES GERAIS
// =====================================================

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) {
    return "";
  }

  return formatarMoeda(Number(digitos) / 100);
}

function converterMoedaParaNumero(valor) {
  const digitos = String(valor).replace(/\D/g, "");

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

  return formatarMoeda(numero);
}

function escaparHTML(valor) {
  return String(valor || "").replace(
    /[&<>"']/g,
    (caractere) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[caractere],
  );
}

function formatarData(data) {
  if (!data) {
    return "-";
  }

  const partes = String(data).slice(0, 10).split("-");

  if (partes.length !== 3) {
    return "-";
  }

  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function dataLocalHoje() {
  const hoje = new Date();

  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

async function requisicao(url, opcoes = {}) {
  const resposta = await fetch(url, {
    credentials: "include",
    ...opcoes,
    headers: {
      ...(opcoes.body ? { "Content-Type": "application/json" } : {}),
      ...(opcoes.headers || {}),
    },
  });

  const dados = await resposta.json().catch(() => ({}));

  if (!resposta.ok) {
    throw new Error(
      dados.mensagem || dados.erro || "Não foi possível realizar a operação.",
    );
  }

  return dados;
}

// =====================================================
// MÁSCARA MONETÁRIA
// =====================================================

const campoValor = document.getElementById("valorAssinatura");

campoValor.addEventListener("input", () => {
  campoValor.value = formatarEntradaMoeda(campoValor.value);
});

// =====================================================
// CARREGAMENTO DOS DADOS
// =====================================================

async function carregarAssinaturas() {
  try {
    const resposta = await requisicao(API_ASSINATURAS);

    if (!Array.isArray(resposta)) {
      throw new Error("Resposta inválida ao carregar assinaturas.");
    }

    assinaturas = resposta;

    renderizarAssinaturas();
    atualizarResumo();
  } catch (erro) {
    listaAssinaturas.innerHTML = `
      <p class="vazio">${escaparHTML(erro.message)}</p>
    `;
  }
}

async function carregarCartoes() {
  const seletor = document.getElementById("cartaoAssinatura");

  try {
    const resposta = await requisicao(API_CARTOES);

    cartoes = Array.isArray(resposta) ? resposta : [];

    atualizarSelecaoCartoes();
  } catch (erro) {
    console.error("Erro ao carregar cartões:", erro);

    cartoes = [];

    seletor.innerHTML = '<option value="">Erro ao carregar cartões</option>';
  }
}

async function carregarCategorias() {
  const seletor = document.getElementById("categoriaAssinatura");

  try {
    const resposta = await requisicao(API_CATEGORIAS);

    categorias = Array.isArray(resposta) ? resposta : resposta.categorias || [];

    atualizarSelecaoCategorias();
  } catch (erro) {
    console.error("Erro ao carregar categorias:", erro);

    categorias = [];

    seletor.innerHTML = '<option value="">Sem categoria</option>';
  }
}

async function carregarPagina() {
  await Promise.all([
    carregarCartoes(),
    carregarCategorias(),
    carregarAssinaturas(),
  ]);
}

// =====================================================
// SELETORES DE CARTÃO E CATEGORIA
// =====================================================

function atualizarSelecaoCartoes() {
  const seletor = document.getElementById("cartaoAssinatura");

  const valorAnterior = seletor.value;

  const ativos = cartoes.filter((cartao) => cartao.status === "ativo");

  seletor.innerHTML = '<option value="">Selecione um cartão</option>';

  ativos.forEach((cartao) => {
    const opcao = document.createElement("option");

    opcao.value = cartao.id_cartao;

    opcao.textContent =
      `${cartao.nome} - ${cartao.banco_emissor || "Banco não informado"} ` +
      `- ${cartao.bandeira || "Cartão"}`;

    seletor.appendChild(opcao);
  });

  if (ativos.some((cartao) => String(cartao.id_cartao) === valorAnterior)) {
    seletor.value = valorAnterior;
  }
}

function atualizarSelecaoCategorias() {
  const seletor = document.getElementById("categoriaAssinatura");

  const valorAnterior = seletor.value;

  seletor.innerHTML = '<option value="">Sem categoria</option>';

  categorias
    .filter((categoria) => categoria.tipo === "despesa")
    .forEach((categoria) => {
      const opcao = document.createElement("option");

      opcao.value = categoria.id_categoria;
      opcao.textContent = categoria.nome;

      seletor.appendChild(opcao);
    });

  if (
    categorias.some(
      (categoria) =>
        categoria.tipo === "despesa" &&
        String(categoria.id_categoria) === valorAnterior,
    )
  ) {
    seletor.value = valorAnterior;
  }
}

// =====================================================
// RESUMO FINANCEIRO
// =====================================================

function atualizarResumo() {
  const ativas = assinaturas.filter(
    (assinatura) => assinatura.status === "ativa",
  );

  const pausadas = assinaturas.filter(
    (assinatura) => assinatura.status === "pausada",
  );

  const totalMensal = ativas.reduce((soma, assinatura) => {
    const valor = Number(assinatura.valor || 0);

    if (assinatura.periodicidade === "anual") {
      return soma + valor / 12;
    }

    return soma + valor;
  }, 0);

  document.getElementById("totalAtivas").textContent = ativas.length;

  document.getElementById("totalPausadas").textContent = pausadas.length;

  document.getElementById("totalMensal").textContent =
    formatarMoeda(totalMensal);

  document.getElementById("quantidadeAssinaturas").textContent =
    `${assinaturas.length} ${
      assinaturas.length === 1 ? "assinatura" : "assinaturas"
    }`;
}

// =====================================================
// RENDERIZAR ASSINATURAS
// =====================================================

function obterTextoPeriodicidade(periodicidade) {
  return periodicidade === "anual" ? "Anual" : "Mensal";
}

function obterTextoStatus(status) {
  const textos = {
    ativa: "Ativa",
    pausada: "Pausada",
    cancelada: "Cancelada",
  };

  return textos[status] || "Desconhecido";
}

function obterIconeAssinatura(nome) {
  const texto = String(nome || "").trim();

  if (!texto) {
    return "A";
  }

  return escaparHTML(texto.charAt(0).toUpperCase());
}

function renderizarAssinaturas() {
  if (assinaturas.length === 0) {
    listaAssinaturas.innerHTML = `
      <p class="vazio">
        Você ainda não possui assinaturas cadastradas.
        Clique em "Nova assinatura" para começar.
      </p>
    `;

    return;
  }

  listaAssinaturas.innerHTML = assinaturas
    .map((assinatura) => {
      const status = String(assinatura.status || "").toLowerCase();

      const valor = Number(assinatura.valor || 0);

      const periodicidade = assinatura.periodicidade;

      const valorMensal = periodicidade === "anual" ? valor / 12 : valor;

      const textoPeriodicidade = obterTextoPeriodicidade(periodicidade);

      const proximaCobranca = formatarData(assinatura.proxima_cobranca);

      const cancelada = status === "cancelada";

      const pausada = status === "pausada";

      const classeStatus =
        status === "ativa"
          ? "ativa"
          : status === "pausada"
            ? "pausada"
            : "cancelada";

      const classeCard = cancelada
        ? "status-cancelada"
        : pausada
          ? "status-pausada"
          : "";

      const botoesControle = cancelada
        ? ""
        : `
          <button
            type="button"
            class="btn-assinatura-editar"
            data-acao="editar"
            data-id="${assinatura.id_assinatura}">
            Editar
          </button>

          ${
            pausada
              ? `
                <button
                  type="button"
                  class="btn-assinatura-reativar"
                  data-acao="reativar"
                  data-id="${assinatura.id_assinatura}">
                  Reativar
                </button>
              `
              : `
                <button
                  type="button"
                  class="btn-assinatura-pausar"
                  data-acao="pausar"
                  data-id="${assinatura.id_assinatura}">
                  Pausar
                </button>
              `
          }

          <button
            type="button"
            class="btn-assinatura-cancelar"
            data-acao="cancelar"
            data-id="${assinatura.id_assinatura}">
            Cancelar assinatura
          </button>
        `;

      return `
        <article class="assinatura-card ${classeCard}">

          <div class="assinatura-card-topo">
            <div class="assinatura-identificacao">

              <div class="assinatura-icone">
                ${obterIconeAssinatura(assinatura.nome)}
              </div>

              <div>
                <h3>${escaparHTML(assinatura.nome)}</h3>

                <p>
                  ${escaparHTML(
                    assinatura.descricao || "Assinatura recorrente",
                  )}
                </p>
              </div>

            </div>

            <span class="status-assinatura ${classeStatus}">
              ${obterTextoStatus(status)}
            </span>
          </div>

          ${
            assinatura.ultimo_erro
              ? `<p class="assinatura-erro">Última cobrança falhou: ${escaparHTML(assinatura.ultimo_erro)}</p>`
              : ""
          }

          <div class="assinatura-valor">
            <span>Valor da cobrança</span>

            <strong>${formatarMoeda(valor)}</strong>

            <small>
              Cobrança ${textoPeriodicidade.toLowerCase()} —
              equivalente a ${formatarMoeda(valorMensal)}/mês
            </small>
          </div>

          <div class="assinatura-informacoes">

            <div class="assinatura-info">
              <span>Cartão</span>

              <strong>
                ${escaparHTML(assinatura.nome_cartao)}
                ${
                  assinatura.ultimos_quatro_digitos
                    ? `•••• ${escaparHTML(assinatura.ultimos_quatro_digitos)}`
                    : ""
                }
              </strong>
            </div>

            <div class="assinatura-info">
              <span>Categoria</span>

              <strong>
                ${escaparHTML(assinatura.nome_categoria || "Sem categoria")}
              </strong>
            </div>

            <div class="assinatura-info">
              <span>Periodicidade</span>

              <strong>${textoPeriodicidade}</strong>
            </div>

            <div class="assinatura-info">
              <span>Cobranças registradas</span>

              <strong>${Number(assinatura.total_cobrancas || 0)}</strong>
            </div>

            <div class="assinatura-info">
              <span>Primeira cobrança</span>

              <strong>
                ${formatarData(assinatura.data_primeira_cobranca)}
              </strong>
            </div>

          </div>

          <div class="proxima-cobranca ${
            cancelada ? "sem-proxima-cobranca" : ""
          }">

            <span>
              ${
                cancelada
                  ? "Situação"
                  : pausada
                    ? "Próxima cobrança prevista"
                    : "Próxima cobrança"
              }
            </span>

            <strong>
              ${cancelada ? "Assinatura encerrada" : proximaCobranca}
            </strong>

          </div>

          <div class="acoes-assinatura">

            <button
              type="button"
              class="btn-assinatura-historico"
              data-acao="historico"
              data-id="${assinatura.id_assinatura}">
              Histórico
            </button>

            ${botoesControle}

          </div>

        </article>
      `;
    })
    .join("");
}

// =====================================================
// ABRIR E FECHAR MODAL DE ASSINATURA
// =====================================================

function abrirModalAssinatura(assinatura = null) {
  formularioAssinatura.reset();

  document.getElementById("mensagemAssinatura").textContent = "";

  document.getElementById("mensagemAssinatura").className = "mensagem";

  document.getElementById("tituloModalAssinatura").textContent = assinatura
    ? "Editar assinatura"
    : "Nova assinatura";

  document.getElementById("btnSalvarAssinatura").textContent = assinatura
    ? "Salvar alterações"
    : "Salvar assinatura";

  document.getElementById("idAssinatura").value = assinatura
    ? assinatura.id_assinatura
    : "";

  if (assinatura) {
    document.getElementById("nomeAssinatura").value = assinatura.nome || "";

    document.getElementById("descricaoAssinatura").value =
      assinatura.descricao || "";

    document.getElementById("cartaoAssinatura").value = assinatura.id_cartao;

    document.getElementById("categoriaAssinatura").value =
      assinatura.id_categoria || "";

    document.getElementById("valorAssinatura").value = formatarValorExistente(
      assinatura.valor,
    );

    document.getElementById("periodicidadeAssinatura").value =
      assinatura.periodicidade;

    document.getElementById("dataPrimeiraCobranca").value = String(
      assinatura.data_primeira_cobranca,
    ).slice(0, 10);
  } else {
    document.getElementById("dataPrimeiraCobranca").value = dataLocalHoje();
  }

  modalAssinatura.classList.add("aberto");
}

function fecharModalAssinatura() {
  modalAssinatura.classList.remove("aberto");
}

document.getElementById("btnNovaAssinatura").addEventListener("click", () => {
  const cartoesAtivos = cartoes.filter((cartao) => cartao.status === "ativo");

  if (cartoesAtivos.length === 0) {
    alert("Cadastre um cartão ativo antes de criar uma assinatura.");
    return;
  }

  abrirModalAssinatura();
});

document
  .getElementById("btnFecharModal")
  .addEventListener("click", fecharModalAssinatura);

document
  .getElementById("btnCancelarAssinatura")
  .addEventListener("click", fecharModalAssinatura);

modalAssinatura.addEventListener("click", (evento) => {
  if (evento.target === modalAssinatura) {
    fecharModalAssinatura();
  }
});

// =====================================================
// CADASTRAR E EDITAR ASSINATURA
// =====================================================

formularioAssinatura.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const botao = document.getElementById("btnSalvarAssinatura");

  const mensagem = document.getElementById("mensagemAssinatura");

  const id = document.getElementById("idAssinatura").value;

  const valor = converterMoedaParaNumero(
    document.getElementById("valorAssinatura").value,
  );

  if (!Number.isFinite(valor) || valor <= 0) {
    mensagem.textContent = "Informe um valor de assinatura válido.";
    mensagem.className = "mensagem erro";
    return;
  }

  const dataPrimeira = document.getElementById("dataPrimeiraCobranca").value;

  if (!dataPrimeira) {
    mensagem.textContent = "Informe a data da primeira cobrança.";
    mensagem.className = "mensagem erro";
    return;
  }

  const dados = {
    nome: document.getElementById("nomeAssinatura").value.trim(),

    descricao: document.getElementById("descricaoAssinatura").value.trim(),

    id_cartao: Number(document.getElementById("cartaoAssinatura").value),

    id_categoria: document.getElementById("categoriaAssinatura").value || null,

    valor: valor,

    periodicidade: document.getElementById("periodicidadeAssinatura").value,

    data_primeira_cobranca: dataPrimeira,
  };

  if (!dados.nome || !dados.id_cartao) {
    mensagem.textContent =
      "Informe o nome da assinatura e selecione um cartão.";
    mensagem.className = "mensagem erro";
    return;
  }

  try {
    botao.disabled = true;
    botao.textContent = "Salvando...";

    if (id) {
      await requisicao(`${API_ASSINATURAS}/${id}`, {
        method: "PUT",
        body: JSON.stringify(dados),
      });
    } else {
      await requisicao(API_ASSINATURAS, {
        method: "POST",
        body: JSON.stringify(dados),
      });
    }

    mensagem.textContent = id
      ? "Assinatura atualizada com sucesso!"
      : "Assinatura cadastrada com sucesso!";

    mensagem.className = "mensagem sucesso";

    await carregarAssinaturas();

    setTimeout(fecharModalAssinatura, 700);
  } catch (erro) {
    mensagem.textContent = erro.message;
    mensagem.className = "mensagem erro";
  } finally {
    botao.disabled = false;

    botao.textContent = id ? "Salvar alterações" : "Salvar assinatura";
  }
});

// =====================================================
// AÇÕES: EDITAR, PAUSAR, REATIVAR E CANCELAR
// =====================================================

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
    abrirModalAssinatura(assinatura);
    return;
  }

  if (acao === "historico") {
    await abrirHistorico(assinatura);
    return;
  }

  let novoStatus = "";

  if (acao === "pausar") {
    novoStatus = "pausada";

    const confirmar = confirm(
      `Deseja pausar a assinatura "${assinatura.nome}"?`,
    );

    if (!confirmar) {
      return;
    }
  }

  if (acao === "reativar") {
    novoStatus = "ativa";

    const confirmar = confirm(
      `Deseja reativar a assinatura "${assinatura.nome}"?`,
    );

    if (!confirmar) {
      return;
    }
  }

  if (acao === "cancelar") {
    novoStatus = "cancelada";

    const confirmar = confirm(
      `Deseja realmente cancelar a assinatura "${assinatura.nome}"?\n\nEssa ação é permanente e não poderá ser desfeita.`,
    );

    if (!confirmar) {
      return;
    }
  }

  if (!novoStatus) {
    return;
  }

  try {
    botao.disabled = true;

    await requisicao(`${API_ASSINATURAS}/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({
        status: novoStatus,
      }),
    });

    await carregarAssinaturas();

    const mensagens = {
      pausada: "Assinatura pausada com sucesso!",
      ativa: "Assinatura reativada com sucesso!",
      cancelada: "Assinatura cancelada com sucesso!",
    };

    alert(mensagens[novoStatus]);
  } catch (erro) {
    alert(erro.message);
    botao.disabled = false;
  }
});

// =====================================================
// HISTÓRICO DE COBRANÇAS
// =====================================================

async function abrirHistorico(assinatura) {
  const lista = document.getElementById("listaHistorico");

  document.getElementById("tituloHistorico").textContent =
    `Histórico — ${assinatura.nome}`;

  lista.innerHTML = `
    <p class="carregando">Carregando histórico...</p>
  `;

  modalHistorico.classList.add("aberto");

  try {
    const cobrancas = await requisicao(
      `${API_ASSINATURAS}/${assinatura.id_assinatura}/cobrancas`,
    );

    if (!Array.isArray(cobrancas) || cobrancas.length === 0) {
      lista.innerHTML = `
        <div class="historico-vazio">
          Nenhuma cobrança foi registrada para esta assinatura.
        </div>
      `;

      return;
    }

    lista.innerHTML = cobrancas
      .map(
        (cobranca) => `
          <article class="historico-item">

            <div class="historico-item-info">
              <strong>
                ${escaparHTML(cobranca.descricao || assinatura.nome)}
              </strong>

              <span>
                Data da cobrança:
                ${formatarData(cobranca.data_cobranca)}
              </span>

              <span>
                Registro interno do sistema
              </span>
            </div>

            <strong class="historico-item-valor">
              ${formatarMoeda(cobranca.valor)}
            </strong>

          </article>
        `,
      )
      .join("");
  } catch (erro) {
    lista.innerHTML = `
      <div class="historico-vazio">
        ${escaparHTML(erro.message)}
      </div>
    `;
  }
}

function fecharModalHistorico() {
  modalHistorico.classList.remove("aberto");
}

document
  .getElementById("btnFecharHistorico")
  .addEventListener("click", fecharModalHistorico);

modalHistorico.addEventListener("click", (evento) => {
  if (evento.target === modalHistorico) {
    fecharModalHistorico();
  }
});

// =====================================================
// SAÍDA SEGURA DO SISTEMA
// =====================================================

const modalSaida = document.getElementById("modalSaida");

const btnCancelarSaida = document.getElementById("btnCancelarSaida");

const btnConfirmarSaida = document.getElementById("btnConfirmarSaida");

function abrirModalSaida() {
  modalSaida.classList.remove("oculto");
}

function fecharModalSaida() {
  modalSaida.classList.add("oculto");
}

document.getElementById("btnSair").addEventListener("click", abrirModalSaida);

btnCancelarSaida.addEventListener("click", fecharModalSaida);

modalSaida.addEventListener("click", (evento) => {
  if (evento.target === modalSaida) {
    fecharModalSaida();
  }
});

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") {
    fecharModalAssinatura();
    fecharModalHistorico();

    if (!modalSaida.classList.contains("oculto")) {
      fecharModalSaida();
    }
  }
});

btnConfirmarSaida.addEventListener("click", async () => {
  btnConfirmarSaida.disabled = true;

  btnConfirmarSaida.textContent = "Saindo...";

  try {
    await requisicao("/api/auth/logout", {
      method: "POST",
    });

    window.location.replace("/");
  } catch (erro) {
    alert("Não foi possível encerrar a sessão. Tente novamente.");

    console.error("Erro ao sair:", erro);

    btnConfirmarSaida.disabled = false;

    btnConfirmarSaida.textContent = "Sim, sair";
  }
});

// =====================================================
// INICIALIZAÇÃO
// =====================================================

carregarPagina();
