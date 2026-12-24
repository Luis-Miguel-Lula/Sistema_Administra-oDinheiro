const API_INVESTIMENTOS = "/api/investimentos";
const API_CONTAS = "/api/contas";

let investimentos = [];
let contas = [];

const elemento = (id) => document.getElementById(id);

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/* =========================================
   MÁSCARA MONETÁRIA
========================================= */

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) return "";

  return formatarMoeda(Number(digitos) / 100);
}

function converterMoedaParaNumero(valor) {
  const digitos = String(valor).replace(/\D/g, "");

  if (!digitos) return 0;

  return Number(digitos) / 100;
}

function formatarData(data) {
  if (!data) return "-";

  const dataFormatada = String(data).substring(0, 10);
  const partes = dataFormatada.split("-");

  if (partes.length !== 3) return dataFormatada;

  return `
$ { partes[2] }
/${partes[1]}/$ { partes[0] }
`;
}

function dataHoje() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");

  return `
$ { ano } - $ { mes } - $ { dia }
`;
}

function escaparHTML(valor) {
  return String(valor || "").replace(/[&<>"']/g, function (caractere) {
    const caracteres = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return caracteres[caractere];
  });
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

  return tipos[tipo] || tipo || "-";
}

function nomeTipoMovimentacao(tipo) {
  const tipos = {
    aporte: "Aporte",
    resgate: "Resgate",
    rendimento: "Rendimento",
    taxa: "Taxa ou custo",
  };

  return tipos[tipo] || tipo || "-";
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

  return modalidades[modalidade] || modalidade || "-";
}

function mostrarNotificacao(mensagem, tipo) {
  const notificacao = elemento("notificacao");

  if (!notificacao) return;

  notificacao.textContent = mensagem;
  notificacao.className = "notificacao " + (tipo || "sucesso");
  notificacao.classList.add("mostrar");

  setTimeout(function () {
    notificacao.classList.remove("mostrar");
  }, 3500);
}

async function requisicao(url, metodo, dados) {
  const configuracao = {
    method: metodo || "GET",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
  };

  if (dados !== undefined) {
    configuracao.body = JSON.stringify(dados);
  }

  const resposta = await fetch(url, configuracao);

  let resultado;

  try {
    resultado = await resposta.json();
  } catch (erro) {
    resultado = {};
  }

  if (!resposta.ok) {
    throw new Error(
      resultado.mensagem ||
        resultado.erro ||
        resultado.message ||
        "Não foi possível realizar a operação.",
    );
  }

  if (resultado.success === false || resultado.erro) {
    throw new Error(
      resultado.mensagem ||
        resultado.erro ||
        "Não foi possível realizar a operação.",
    );
  }

  return resultado;
}

function obterLista(resultado, chaves) {
  if (Array.isArray(resultado)) return resultado;

  for (let i = 0; i < chaves.length; i++) {
    if (Array.isArray(resultado[chaves[i]])) {
      return resultado[chaves[i]];
    }
  }

  if (resultado.data) {
    if (Array.isArray(resultado.data)) {
      return resultado.data;
    }

    for (let i = 0; i < chaves.length; i++) {
      if (Array.isArray(resultado.data[chaves[i]])) {
        return resultado.data[chaves[i]];
      }
    }
  }

  return [];
}

/* =========================================
   CARREGAR INVESTIMENTOS
========================================= */

async function carregarInvestimentos() {
  try {
    const resultado = await requisicao(API_INVESTIMENTOS, "GET");

    investimentos = obterLista(resultado, ["investimentos"]);

    atualizarResumo();
    renderizarInvestimentos();
  } catch (erro) {
    console.error("Erro ao carregar investimentos:", erro);

    elemento("listaInvestimentos").innerHTML = ` <
tr >
    <
    td colspan = "7" > Não foi possível carregar os investimentos. < /td> <
    /tr>
`;

    mostrarNotificacao(erro.message, "erro");
  }
}

/* =========================================
   RESUMO
========================================= */

function atualizarResumo() {
  let patrimonio = 0;
  let aportado = 0;
  let rendimentos = 0;
  let quantidade = 0;

  investimentos.forEach(function (investimento) {
    patrimonio += Number(investimento.saldo_investido || 0);
    aportado += Number(investimento.total_aportado || 0);
    rendimentos += Number(investimento.total_rendimentos || 0);

    if (investimento.status !== "encerrado") {
      quantidade++;
    }
  });

  elemento("patrimonioTotal").textContent = formatarMoeda(patrimonio);
  elemento("totalAportado").textContent = formatarMoeda(aportado);
  elemento("totalRendimentos").textContent = formatarMoeda(rendimentos);
  elemento("quantidadeInvestimentos").textContent = quantidade;
}

/* =========================================
   LISTAGEM
========================================= */

function renderizarInvestimentos() {
  const lista = elemento("listaInvestimentos");

  if (!investimentos.length) {
    lista.innerHTML = ` <
tr >
    <
    td colspan = "7" > Nenhum investimento cadastrado. < /td> <
    /tr>
`;
    return;
  }

  lista.innerHTML = investimentos
    .map(function (investimento) {
      const id = Number(investimento.id_investimento);
      const saldo = Number(investimento.saldo_investido || 0);
      const aportado = Number(investimento.total_aportado || 0);
      const rendimentos = Number(investimento.total_rendimentos || 0);

      const nome = escaparHTML(investimento.nome);
      const ticker = investimento.ticker
        ? ` < small > $ { escaparHTML(investimento.ticker) } < /small>`
        : "";

      const instituicao = escaparHTML(investimento.instituicao || "-");
      const tipo = nomeTipoInvestimento(investimento.tipo);
      const status = investimento.status || "ativo";

      const projecao = investimento.modalidade_rendimento
        ? `
          <div class="informacao-projecao">
            <small>${nomeModalidade(investimento.modalidade_rendimento)}</small>
            <small>
              Estimativa mensal:
              ${formatarMoeda(investimento.rendimento_estimado_mes)}
            </small>
            <small>
              Estimativa anual:
              ${formatarMoeda(investimento.rendimento_estimado_ano)}
            </small>
            ${
              investimento.valor_projetado_vencimento !== null &&
              investimento.valor_projetado_vencimento !== undefined
                ? `<small>Estimativa no vencimento: ${formatarMoeda(investimento.valor_projetado_vencimento)}</small>`
                : ""
            }
          </div>
        `
        : "";

      return `
        <tr>
          <td>
            <strong>${nome}</strong>
            ${ticker}
            ${projecao}
          </td>

          <td>${escaparHTML(tipo)}</td>
          <td>${instituicao}</td>
          <td>${formatarMoeda(aportado)}</td>
          <td>${formatarMoeda(rendimentos)}</td>
          <td>${formatarMoeda(saldo)}</td>

          <td>
            <div class="acoes-investimento">
              <button
                type="button"
                data-acao="detalhes"
                data-id="${id}"
                class="btn-acao"
              >
                Histórico
              </button>

              <button
                type="button"
                data-acao="movimentar"
                data-id="${id}"
                class="btn-acao"
              >
                Movimentar
              </button>

              <button
                type="button"
                data-acao="editar"
                data-id="${id}"
                class="btn-acao"
              >
                Editar
              </button>

              ${
                status !== "encerrado"
                  ? `<button type="button" data-acao="encerrar" data-id="${id}" class="btn-acao btn-perigo">Encerrar</button>`
                  : `<span>Encerrado</span>`
              }
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

/* =========================================
   CONTAS
========================================= */

async function carregarContas() {
  try {
    const resultado = await requisicao(API_CONTAS, "GET");

    contas = obterLista(resultado, ["contas"]);

    const select = elemento("contaMovimentacao");

    select.innerHTML = `
      <option value="">Nenhuma conta vinculada</option>
    `;

    contas.forEach(function (conta) {
      const option = document.createElement("option");

      option.value = conta.id_conta;
      option.textContent = conta.nome;

      select.appendChild(option);
    });
  } catch (erro) {
    console.error("Erro ao carregar contas:", erro);
    mostrarNotificacao("Não foi possível carregar as contas.", "erro");
  }
}

/* =========================================
   FORMULÁRIO DE INVESTIMENTO
========================================= */

function abrirModalInvestimento() {
  elemento("formInvestimento").reset();
  elemento("idInvestimento").value = "";
  elemento("tituloFormulario").textContent = "Novo investimento";
  elemento("dataAplicacao").value = dataHoje();

  atualizarCamposRendaFixa();

  elemento("modalInvestimento").classList.add("ativo");
}

function fecharModalInvestimento() {
  elemento("modalInvestimento").classList.remove("ativo");
}

function preencherCampo(id, valor) {
  const campo = elemento(id);

  if (campo) {
    campo.value = valor === null || valor === undefined ? "" : valor;
  }
}

function editarInvestimento(id) {
  const investimento = investimentos.find(function (item) {
    return Number(item.id_investimento) === Number(id);
  });

  if (!investimento) {
    mostrarNotificacao("Investimento não encontrado.", "erro");
    return;
  }

  elemento("formInvestimento").reset();

  elemento("idInvestimento").value = investimento.id_investimento;
  elemento("tituloFormulario").textContent = "Editar investimento";

  preencherCampo("nomeInvestimento", investimento.nome);
  preencherCampo("tipoInvestimento", investimento.tipo);
  preencherCampo("instituicaoInvestimento", investimento.instituicao);
  preencherCampo("tickerInvestimento", investimento.ticker);
  preencherCampo(
    "dataAplicacao",
    String(investimento.data_aplicacao || "").substring(0, 10),
  );
  preencherCampo("descricaoInvestimento", investimento.descricao);

  preencherCampo("modalidadeRendimento", investimento.modalidade_rendimento);
  preencherCampo("taxaJuros", investimento.taxa_juros);
  preencherCampo("periodicidadeTaxa", investimento.periodicidade_taxa);
  preencherCampo("percentualIndice", investimento.percentual_indice);
  preencherCampo("taxaReferenciaAnual", investimento.taxa_referencia_anual);
  preencherCampo(
    "dataVencimento",
    String(investimento.data_vencimento || "").substring(0, 10),
  );

  atualizarCamposRendaFixa();

  elemento("modalInvestimento").classList.add("ativo");
}

/* =========================================
   CAMPOS DE RENDA FIXA
========================================= */

function mostrarCampo(id, mostrar) {
  const campo = elemento(id);

  if (campo) {
    campo.hidden = !mostrar;
  }
}

function atualizarCamposRendaFixa() {
  const tipo = elemento("tipoInvestimento").value;
  const modalidade = elemento("modalidadeRendimento").value;

  const rendaFixa = tipo === "renda_fixa" || tipo === "tesouro_direto";

  mostrarCampo("secaoRendaFixa", rendaFixa);

  if (!rendaFixa) return;

  const usaTaxaJuros =
    modalidade === "prefixado" ||
    modalidade === "ipca_mais" ||
    modalidade === "outro";

  const usaPeriodicidade = modalidade === "prefixado";

  const usaPercentual = modalidade === "cdi" || modalidade === "selic";

  const usaReferencia =
    modalidade === "cdi" ||
    modalidade === "selic" ||
    modalidade === "ipca_mais" ||
    modalidade === "poupanca";

  mostrarCampo("grupoTaxaJuros", usaTaxaJuros);
  mostrarCampo("grupoPeriodicidade", usaPeriodicidade);
  mostrarCampo("grupoPercentualIndice", usaPercentual);
  mostrarCampo("grupoTaxaReferencia", usaReferencia);
}

function obterDadosRendaFixa() {
  const tipo = elemento("tipoInvestimento").value;
  const modalidade = elemento("modalidadeRendimento").value;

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

  const taxaJuros = elemento("taxaJuros").value;
  const periodicidade = elemento("periodicidadeTaxa").value;
  const percentual = elemento("percentualIndice").value;
  const referencia = elemento("taxaReferenciaAnual").value;
  const vencimento = elemento("dataVencimento").value;

  if (taxaJuros !== "") {
    dados.taxa_juros = Number(taxaJuros);
  }

  if (periodicidade !== "") {
    dados.periodicidade_taxa = periodicidade;
  }

  if (percentual !== "") {
    dados.percentual_indice = Number(percentual);
  }

  if (referencia !== "") {
    dados.taxa_referencia_anual = Number(referencia);
  }

  if (vencimento !== "") {
    dados.data_vencimento = vencimento;
  }

  return dados;
}

function validarRendaFixa() {
  const tipo = elemento("tipoInvestimento").value;
  const modalidade = elemento("modalidadeRendimento").value;

  if (tipo !== "renda_fixa" && tipo !== "tesouro_direto") {
    return true;
  }

  if (!modalidade) {
    mostrarNotificacao("Selecione a modalidade de rendimento.", "erro");
    return false;
  }

  if (modalidade === "prefixado") {
    if (
      elemento("taxaJuros").value === "" ||
      elemento("periodicidadeTaxa").value === ""
    ) {
      mostrarNotificacao(
        "Informe a taxa de juros e sua periodicidade.",
        "erro",
      );
      return false;
    }
  }

  if (modalidade === "cdi" || modalidade === "selic") {
    if (
      elemento("percentualIndice").value === "" ||
      elemento("taxaReferenciaAnual").value === ""
    ) {
      mostrarNotificacao(
        "Informe o percentual do índice e a taxa de referência anual.",
        "erro",
      );
      return false;
    }
  }

  if (modalidade === "ipca_mais") {
    if (
      elemento("taxaJuros").value === "" ||
      elemento("taxaReferenciaAnual").value === ""
    ) {
      mostrarNotificacao(
        "Informe a taxa adicional e a referência anual do IPCA.",
        "erro",
      );
      return false;
    }
  }

  if (
    modalidade === "poupanca" &&
    elemento("taxaReferenciaAnual").value === ""
  ) {
    mostrarNotificacao(
      "Informe a taxa anual de referência para a estimativa.",
      "erro",
    );
    return false;
  }

  if (modalidade === "outro" && elemento("taxaJuros").value === "") {
    mostrarNotificacao("Informe a taxa de juros.", "erro");
    return false;
  }

  return true;
}

async function salvarInvestimento(evento) {
  evento.preventDefault();

  if (!validarRendaFixa()) return;

  const id = elemento("idInvestimento").value;

  const dados = {
    nome: elemento("nomeInvestimento").value.trim(),
    tipo: elemento("tipoInvestimento").value,
    instituicao: elemento("instituicaoInvestimento").value.trim(),
    ticker: elemento("tickerInvestimento").value.trim(),
    data_aplicacao: elemento("dataAplicacao").value,
    descricao: elemento("descricaoInvestimento").value.trim(),
    ...obterDadosRendaFixa(),
  };

  try {
    if (id) {
      await requisicao(`${API_INVESTIMENTOS}/${id}`, "PUT", dados);

      mostrarNotificacao("Investimento atualizado com sucesso!");
    } else {
      await requisicao(API_INVESTIMENTOS, "POST", dados);

      mostrarNotificacao("Investimento cadastrado com sucesso!");
    }

    fecharModalInvestimento();
    await carregarInvestimentos();
  } catch (erro) {
    console.error("Erro ao salvar investimento:", erro);
    mostrarNotificacao(erro.message, "erro");
  }
}

/* =========================================
   MOVIMENTAÇÕES
========================================= */

function abrirModalMovimentacao(id) {
  const investimento = investimentos.find(function (item) {
    return Number(item.id_investimento) === Number(id);
  });

  if (!investimento) {
    mostrarNotificacao("Investimento não encontrado.", "erro");
    return;
  }

  elemento("formMovimentacao").reset();

  elemento("idInvestimentoMovimentacao").value = investimento.id_investimento;
  elemento("nomeInvestimentoMovimentacao").textContent = investimento.nome;
  elemento("dataMovimentacao").value = dataHoje();

  elemento("modalMovimentacao").classList.add("ativo");
}

function fecharModalMovimentacao() {
  elemento("modalMovimentacao").classList.remove("ativo");
}

async function salvarMovimentacao(evento) {
  evento.preventDefault();

  const id = elemento("idInvestimentoMovimentacao").value;

  const conta = elemento("contaMovimentacao").value;
  const quantidade = elemento("quantidadeMovimentacao").value;
  const precoUnitario = elemento("precoUnitario").value;

  const dados = {
    tipo: elemento("tipoMovimentacao").value,
    valor: converterMoedaParaNumero(elemento("valorMovimentacao").value),
    id_conta: conta ? Number(conta) : null,
    quantidade: quantidade === "" ? null : Number(quantidade),
    preco_unitario: precoUnitario === "" ? null : Number(precoUnitario),
    data_movimentacao: elemento("dataMovimentacao").value,
    descricao: elemento("descricaoMovimentacao").value.trim(),
  };

  if (!dados.tipo || !dados.valor || dados.valor <= 0) {
    mostrarNotificacao("Informe o tipo e um valor válido.", "erro");
    return;
  }

  try {
    await requisicao(`${API_INVESTIMENTOS}/${id}/movimentacoes`, "POST", dados);

    mostrarNotificacao("Movimentação registrada com sucesso!");

    fecharModalMovimentacao();

    await carregarInvestimentos();
    await carregarMovimentacoes(id);
  } catch (erro) {
    console.error("Erro ao salvar movimentação:", erro);
    mostrarNotificacao(erro.message, "erro");
  }
}

/* =========================================
   HISTÓRICO DE MOVIMENTAÇÕES
========================================= */

async function carregarMovimentacoes(id) {
  try {
    const resultado = await requisicao(
      `${API_INVESTIMENTOS}/${id}/movimentacoes`,
      "GET",
    );

    const movimentacoes = obterLista(resultado, ["movimentacoes"]);

    elemento("tituloMovimentacoes").textContent = "Histórico de movimentações";

    renderizarMovimentacoes(movimentacoes);

    elemento("secaoMovimentacoes").scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  } catch (erro) {
    console.error("Erro ao carregar movimentações:", erro);
    mostrarNotificacao(erro.message, "erro");
  }
}

function renderizarMovimentacoes(movimentacoes) {
  const lista = elemento("listaMovimentacoes");

  if (!movimentacoes.length) {
    lista.innerHTML = `
      <tr>
        <td colspan="5">Nenhuma movimentação encontrada.</td>
      </tr>
    `;
    return;
  }

  lista.innerHTML = movimentacoes
    .map(function (movimentacao) {
      return `
        <tr>
          <td>${formatarData(movimentacao.data_movimentacao)}</td>
          <td>${escaparHTML(movimentacao.nome_investimento || movimentacao.investimento || "-")}</td>
          <td>${escaparHTML(nomeTipoMovimentacao(movimentacao.tipo))}</td>
          <td>${formatarMoeda(movimentacao.valor)}</td>
          <td>
            ${escaparHTML(movimentacao.descricao || "-")}
            ${
              movimentacao.conta
                ? `<small>Conta: ${escaparHTML(movimentacao.conta)}</small>`
                : ""
            }
          </td>
        </tr>
      `;
    })
    .join("");
}

/* =========================================
   ENCERRAR INVESTIMENTO
========================================= */

async function encerrarInvestimento(id) {
  const confirmar = confirm("Deseja realmente encerrar este investimento?");

  if (!confirmar) return;

  try {
    await requisicao(`${API_INVESTIMENTOS}/${id}/encerrar`, "PATCH");

    mostrarNotificacao("Investimento encerrado com sucesso!");

    await carregarInvestimentos();
  } catch (erro) {
    console.error("Erro ao encerrar investimento:", erro);
    mostrarNotificacao(erro.message, "erro");
  }
}

/* =========================================
   EVENTOS
========================================= */

elemento("abrirFormulario").addEventListener("click", abrirModalInvestimento);

elemento("fecharFormulario").addEventListener("click", fecharModalInvestimento);

elemento("cancelarFormulario").addEventListener(
  "click",
  fecharModalInvestimento,
);

elemento("fecharMovimentacao").addEventListener(
  "click",
  fecharModalMovimentacao,
);

elemento("cancelarMovimentacao").addEventListener(
  "click",
  fecharModalMovimentacao,
);

elemento("formInvestimento").addEventListener("submit", salvarInvestimento);

elemento("formMovimentacao").addEventListener("submit", salvarMovimentacao);

elemento("tipoInvestimento").addEventListener(
  "change",
  atualizarCamposRendaFixa,
);

elemento("modalidadeRendimento").addEventListener(
  "change",
  atualizarCamposRendaFixa,
);

/* MÁSCARA DO VALOR DA MOVIMENTAÇÃO */

elemento("valorMovimentacao").addEventListener("input", function (evento) {
  evento.target.value = formatarEntradaMoeda(evento.target.value);
});

elemento("listaInvestimentos").addEventListener("click", function (evento) {
  const botao = evento.target.closest("button[data-acao]");

  if (!botao) return;

  const acao = botao.dataset.acao;
  const id = Number(botao.dataset.id);

  if (acao === "detalhes") {
    carregarMovimentacoes(id);
  }

  if (acao === "movimentar") {
    abrirModalMovimentacao(id);
  }

  if (acao === "editar") {
    editarInvestimento(id);
  }

  if (acao === "encerrar") {
    encerrarInvestimento(id);
  }
});

/* =========================================
   SAÍDA SEGURA DO SISTEMA
========================================= */

const modalSaida = elemento("modalSaida");
const btnCancelarSaida = elemento("btnCancelarSaida");
const btnConfirmarSaida = elemento("btnConfirmarSaida");

function abrirModalSaida() {
  modalSaida.classList.remove("oculto");
}

function fecharModalSaida() {
  modalSaida.classList.add("oculto");
}

elemento("btnSair").addEventListener("click", abrirModalSaida);

btnCancelarSaida.addEventListener("click", fecharModalSaida);

modalSaida.addEventListener("click", function (evento) {
  if (evento.target === modalSaida) {
    fecharModalSaida();
  }
});

document.addEventListener("keydown", function (evento) {
  if (evento.key === "Escape" && !modalSaida.classList.contains("oculto")) {
    fecharModalSaida();
  }
});

btnConfirmarSaida.addEventListener("click", async function () {
  btnConfirmarSaida.disabled = true;
  btnConfirmarSaida.textContent = "Saindo...";

  try {
    await requisicao("/api/auth/logout", "POST");

    window.location.replace("/");
  } catch (erro) {
    console.error("Erro ao sair:", erro);

    mostrarNotificacao(
      "Não foi possível encerrar a sessão. Tente novamente.",
      "erro",
    );

    btnConfirmarSaida.disabled = false;
    btnConfirmarSaida.textContent = "Sim, sair";
  }
});

/* =========================================
   INICIALIZAÇÃO
========================================= */

async function iniciarPagina() {
  await carregarContas();
  await carregarInvestimentos();
}

iniciarPagina();
