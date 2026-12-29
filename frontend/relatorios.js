/* =========================================================
   Leon$ — Relatórios financeiros
   Usa MF.requisicao, MF.moedaBRL, MF.estados e MF.dialogos.
   Gráficos via Chart.js (CDN permitido pela CSP) com tabela
   equivalente sempre disponível; sem alert()/confirm()/prompt().
   ========================================================= */

const elemento = (id) => document.getElementById(id);

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';

let graficoEvolucao = null;
let graficoCategorias = null;
let relatorioAtual = null;
let carregandoRelatorio = false;

const campoDataInicio = elemento("dataInicio");
const campoDataFim = elemento("dataFim");
const campoConta = elemento("filtroConta");
const erroPeriodo = elemento("erroPeriodo");
const btnFiltrar = elemento("btnFiltrar");
const btnLimpar = elemento("btnLimpar");
const btnExportarCSV = elemento("btnExportarCSV");
const btnExportarPDF = elemento("btnExportarPDF");

const CAMPOS_INDICADORES = [
  "totalReceitas",
  "totalDespesas",
  "saldoPeriodo",
  "totalCompras",
];

const CAMPOS_INVESTIMENTOS = [
  "totalAportado",
  "totalResgatado",
  "totalRendimentos",
  "totalTaxas",
  "resultadoInvestimentos",
];

// =====================================================
// DATAS E FORMATAÇÃO
// =====================================================

function dataLocalISO(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function definirPeriodoInicial() {
  const hoje = new Date();
  const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

  if (campoDataInicio) {
    campoDataInicio.value = dataLocalISO(primeiroDia);
  }

  if (campoDataFim) {
    campoDataFim.value = dataLocalISO(hoje);
  }
}

function formatarNumero(valor) {
  const numero = Number(valor);
  const seguro = Number.isFinite(numero) ? numero : 0;
  return seguro.toLocaleString("pt-BR");
}

function formatarMes(mes) {
  const texto = String(mes || "");
  const partes = texto.split("-");

  if (partes.length >= 2 && partes[0] && partes[1]) {
    return `${partes[1]}/${partes[0]}`;
  }

  return texto || "Mês não informado";
}

// =====================================================
// FEEDBACK DA PÁGINA
// =====================================================

function mostrarStatus(mensagem) {
  const status = elemento("statusPagina");
  if (!status) {
    return;
  }
  status.textContent = mensagem;
  status.hidden = false;
}

function limparStatus() {
  const status = elemento("statusPagina");
  if (!status) {
    return;
  }
  status.textContent = "";
  status.hidden = true;
}

function mostrarAlerta(mensagem) {
  const alerta = elemento("alertaPagina");
  if (!alerta) {
    return;
  }
  alerta.replaceChildren();
  const texto = document.createElement("span");
  texto.textContent = mensagem;
  alerta.appendChild(texto);
  alerta.hidden = false;
}

function limparAlerta() {
  const alerta = elemento("alertaPagina");
  if (!alerta) {
    return;
  }
  alerta.replaceChildren();
  alerta.hidden = true;
}

// =====================================================
// FILTROS
// =====================================================

function definirErroPeriodo(mensagem, camposInvalidos = []) {
  if (erroPeriodo) {
    erroPeriodo.textContent = mensagem || "";
    erroPeriodo.hidden = !mensagem;
  }

  [campoDataInicio, campoDataFim].forEach((campo) => {
    if (!campo) {
      return;
    }
    if (mensagem && camposInvalidos.includes(campo)) {
      campo.setAttribute("aria-invalid", "true");
    } else {
      campo.removeAttribute("aria-invalid");
    }
  });
}

function validarPeriodo() {
  const inicio = campoDataInicio ? campoDataInicio.value : "";
  const fim = campoDataFim ? campoDataFim.value : "";

  if (inicio && fim && inicio > fim) {
    definirErroPeriodo(
      "A data inicial não pode ser posterior à data final.",
      [campoDataInicio, campoDataFim],
    );
    if (campoDataInicio) {
      campoDataInicio.focus();
    }
    return false;
  }

  definirErroPeriodo("", []);
  return true;
}

function obterParametrosFiltro() {
  const parametros = new URLSearchParams();

  if (campoDataInicio && campoDataInicio.value) {
    parametros.append("data_inicio", campoDataInicio.value);
  }

  if (campoDataFim && campoDataFim.value) {
    parametros.append("data_fim", campoDataFim.value);
  }

  if (campoConta && campoConta.value) {
    parametros.append("id_conta", campoConta.value);
  }

  return parametros;
}

function limparFiltros() {
  if (campoDataInicio) {
    campoDataInicio.value = "";
  }

  if (campoDataFim) {
    campoDataFim.value = "";
  }

  if (campoConta) {
    campoConta.value = "";
  }

  definirErroPeriodo("", []);
  carregarRelatorios();
}

async function carregarContas() {
  if (!campoConta) {
    return;
  }

  try {
    const dados = await MF.requisicao("/api/contas");
    const contas = Array.isArray(dados)
      ? dados
      : dados && Array.isArray(dados.contas)
        ? dados.contas
        : [];

    contas.forEach((conta) => {
      if (!conta || conta.id_conta === undefined || conta.id_conta === null) {
        return;
      }

      const opcao = document.createElement("option");
      opcao.value = String(conta.id_conta);
      opcao.textContent = String(conta.nome || `Conta ${conta.id_conta}`);
      campoConta.appendChild(opcao);
    });
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarAlerta("Não foi possível carregar a lista de contas.");
  }
}

// =====================================================
// ESTADOS DE CARREGAMENTO
// =====================================================

function mostrarSkeletonIndicadores() {
  CAMPOS_INDICADORES.forEach((id) => {
    const alvo = elemento(id);
    if (!alvo) {
      return;
    }
    alvo.innerHTML = SKELETON_INLINE;
    alvo.setAttribute("aria-busy", "true");
    alvo.removeAttribute("data-sinal");
  });

  const quantidade = elemento("quantidadeCompras");
  if (quantidade) {
    quantidade.textContent = "…";
  }
}

function mostrarSkeletonInvestimentos() {
  CAMPOS_INVESTIMENTOS.forEach((id) => {
    const alvo = elemento(id);
    if (!alvo) {
      return;
    }
    alvo.innerHTML = SKELETON_INLINE;
    alvo.setAttribute("aria-busy", "true");
    alvo.removeAttribute("data-sinal");
  });
}

function mostrarSkeletonGrafico(nome) {
  const estado = elemento(`estadoGrafico${nome}`);
  const detalhes = elemento(`detalhes${nome === "Evolucao" ? "Evolucao" : "Categorias"}`);
  const canvas = elemento(`grafico${nome}`);
  const skeleton = elemento(`skeletonGrafico${nome}`);
  const aviso = elemento(`avisoGrafico${nome}`);
  const area = elemento(`areaGrafico${nome}`);

  if (estado) {
    estado.hidden = true;
    estado.replaceChildren();
  }
  if (detalhes) {
    detalhes.hidden = true;
  }
  if (canvas) {
    canvas.hidden = true;
  }
  if (aviso) {
    aviso.hidden = true;
    aviso.textContent = "";
  }
  if (skeleton) {
    skeleton.hidden = false;
  }
  if (area) {
    area.setAttribute("aria-busy", "true");
  }
}

function mostrarSkeletonParcelas() {
  const tabela = elemento("tabelaParcelas");
  if (!tabela) {
    return;
  }

  tabela.innerHTML =
    '<tr><td colspan="3">' +
    '<span class="skeleton skeleton-linha" aria-hidden="true"></span>' +
    '<span class="sr-only">Carregando parcelas</span>' +
    "</td></tr>";
}

function mostrarCarregandoRelatorio() {
  ["estadoRelatorios", "estadoRelatoriosVazio"].forEach((id) => {
    const estado = elemento(id);
    if (!estado) {
      return;
    }
    estado.hidden = true;
    estado.replaceChildren();
  });

  const conteudo = elemento("conteudoRelatorio");
  if (conteudo) {
    conteudo.hidden = false;
  }

  mostrarSkeletonIndicadores();
  mostrarSkeletonInvestimentos();
  mostrarSkeletonGrafico("Evolucao");
  mostrarSkeletonGrafico("Categorias");
  mostrarSkeletonParcelas();

  const tabelaEvolucao = elemento("tabelaEvolucao");
  if (tabelaEvolucao) {
    tabelaEvolucao.replaceChildren();
  }

  const tabelaCategorias = elemento("tabelaCategorias");
  if (tabelaCategorias) {
    tabelaCategorias.replaceChildren();
  }

  [btnFiltrar, btnLimpar].forEach((botao) => {
    if (!botao) {
      return;
    }
    botao.disabled = true;
  });

  if (btnFiltrar) {
    btnFiltrar.setAttribute("aria-busy", "true");
  }
}

function mostrarIndicadoresIndisponiveis() {
  CAMPOS_INDICADORES.forEach((id) => {
    const alvo = elemento(id);
    if (!alvo) {
      return;
    }
    alvo.textContent = "—";
    alvo.removeAttribute("aria-busy");
    alvo.removeAttribute("data-sinal");
  });

  const quantidade = elemento("quantidadeCompras");
  if (quantidade) {
    quantidade.textContent = "—";
  }

  CAMPOS_INVESTIMENTOS.forEach((id) => {
    const alvo = elemento(id);
    if (!alvo) {
      return;
    }
    alvo.textContent = "—";
    alvo.removeAttribute("aria-busy");
    alvo.removeAttribute("data-sinal");
  });
}

// =====================================================
// GRÁFICOS E TABELAS
// =====================================================

function destruirGraficos() {
  if (graficoEvolucao) {
    graficoEvolucao.destroy();
    graficoEvolucao = null;
  }

  if (graficoCategorias) {
    graficoCategorias.destroy();
    graficoCategorias = null;
  }
}

function lerToken(nome) {
  const valor = getComputedStyle(document.documentElement).getPropertyValue(nome);
  return valor ? valor.trim() : "";
}

function renderizarTabelaEvolucao(meses) {
  const tabela = elemento("tabelaEvolucao");
  const detalhes = elemento("detalhesEvolucao");

  if (tabela) {
    const fragmento = document.createDocumentFragment();

    meses.forEach((item) => {
      const linha = document.createElement("tr");
      const tdMes = document.createElement("td");
      tdMes.textContent = formatarMes(item && item.mes);

      const tdReceitas = document.createElement("td");
      tdReceitas.className = "valor";
      tdReceitas.textContent = MF.moedaBRL(item && item.receitas);

      const tdDespesas = document.createElement("td");
      tdDespesas.className = "valor";
      tdDespesas.textContent = MF.moedaBRL(item && item.despesas);

      linha.append(tdMes, tdReceitas, tdDespesas);
      fragmento.appendChild(linha);
    });

    tabela.replaceChildren(fragmento);
  }

  if (detalhes) {
    detalhes.hidden = meses.length === 0;
  }
}

function renderizarTabelaCategorias(categorias) {
  const tabela = elemento("tabelaCategorias");
  const detalhes = elemento("detalhesCategorias");

  if (tabela) {
    const fragmento = document.createDocumentFragment();

    categorias.forEach((item) => {
      const linha = document.createElement("tr");
      const tdCategoria = document.createElement("td");
      tdCategoria.textContent = String(
        (item && item.categoria) || "Sem categoria",
      );

      const tdTotal = document.createElement("td");
      tdTotal.className = "valor";
      tdTotal.textContent = MF.moedaBRL(item && item.total);

      linha.append(tdCategoria, tdTotal);
      fragmento.appendChild(linha);
    });

    tabela.replaceChildren(fragmento);
  }

  if (detalhes) {
    detalhes.hidden = categorias.length === 0;
  }
}

function mostrarAvisoGrafico(id, mensagem) {
  const aviso = elemento(id);
  if (!aviso) {
    return;
  }
  aviso.textContent = mensagem;
  aviso.hidden = false;
}

function criarGraficoEvolucao(canvas, meses) {
  const nomesMeses = meses.map((item) => formatarMes(item && item.mes));
  const receitas = meses.map((item) => Number((item && item.receitas) || 0));
  const despesas = meses.map((item) => Number((item && item.despesas) || 0));
  const corReceita = lerToken("--cor-oliva");
  const corDespesa = lerToken("--cor-despesa");
  const corTexto = lerToken("--cor-tinta-suave");
  const corGrade = lerToken("--cor-borda");

  return new Chart(canvas, {
    type: "bar",
    data: {
      labels: nomesMeses,
      datasets: [
        {
          label: "Receitas",
          data: receitas,
          backgroundColor: corReceita,
          borderRadius: 5,
        },
        {
          label: "Despesas",
          data: despesas,
          backgroundColor: corDespesa,
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: corTexto },
        },
        tooltip: {
          callbacks: {
            label: (contexto) =>
              `${contexto.dataset.label}: ${MF.moedaBRL(contexto.raw)}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: corTexto },
          grid: { color: corGrade },
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: corTexto,
            callback: (valor) => MF.moedaBRL(valor),
          },
          grid: { color: corGrade },
        },
      },
    },
  });
}

function criarGraficoCategorias(canvas, categorias) {
  const nomes = categorias.map((item) =>
    String((item && item.categoria) || "Sem categoria"),
  );
  const valores = categorias.map((item) => Number((item && item.total) || 0));
  const paleta = [
    lerToken("--cor-tigre"),
    lerToken("--cor-oliva"),
    lerToken("--cor-madeira"),
    lerToken("--cor-despesa"),
    lerToken("--cor-tigre-escuro"),
    lerToken("--cor-aviso"),
    lerToken("--cor-carvao-suave"),
    lerToken("--cor-pessego"),
    lerToken("--cor-erva"),
  ].filter(Boolean);
  const cores = nomes.map((_, indice) => paleta[indice % paleta.length]);
  const corTexto = lerToken("--cor-tinta-suave");
  const corBorda = lerToken("--cor-superficie");

  return new Chart(canvas, {
    type: "doughnut",
    data: {
      labels: nomes,
      datasets: [
        {
          data: valores,
          backgroundColor: cores,
          borderWidth: 2,
          borderColor: corBorda,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: corTexto },
        },
        tooltip: {
          callbacks: {
            label: (contexto) =>
              `${contexto.label}: ${MF.moedaBRL(contexto.raw)}`,
          },
        },
      },
    },
  });
}

function atualizarGraficos(dados) {
  destruirGraficos();

  const meses = Array.isArray(dados && dados.evolucao_mensal)
    ? dados.evolucao_mensal
    : [];
  const categorias = Array.isArray(dados && dados.despesas_por_categoria)
    ? dados.despesas_por_categoria
    : [];
  const temChart = typeof Chart !== "undefined";

  const estadoEvolucao = elemento("estadoGraficoEvolucao");
  const canvasEvolucao = elemento("graficoEvolucao");
  const skeletonEvolucao = elemento("skeletonGraficoEvolucao");
  const avisoEvolucao = elemento("avisoGraficoEvolucao");
  const areaEvolucao = elemento("areaGraficoEvolucao");

  if (skeletonEvolucao) {
    skeletonEvolucao.hidden = true;
  }
  if (areaEvolucao) {
    areaEvolucao.removeAttribute("aria-busy");
  }
  if (avisoEvolucao) {
    avisoEvolucao.hidden = true;
    avisoEvolucao.textContent = "";
  }

  if (meses.length === 0) {
    if (canvasEvolucao) {
      canvasEvolucao.hidden = true;
    }
    renderizarTabelaEvolucao([]);
    if (estadoEvolucao) {
      estadoEvolucao.hidden = false;
      estadoEvolucao.innerHTML = MF.estadoVazio({
        titulo: "Sem evolução mensal no período.",
        descricao: "Ajuste as datas para acompanhar receitas e despesas mês a mês.",
        ilustracao: "assets/mascote/leon-vazio.svg",
      });
    }
  } else {
    if (estadoEvolucao) {
      estadoEvolucao.hidden = true;
      estadoEvolucao.replaceChildren();
    }
    renderizarTabelaEvolucao(meses);

    if (!temChart) {
      if (canvasEvolucao) {
        canvasEvolucao.hidden = true;
      }
      mostrarAvisoGrafico(
        "avisoGraficoEvolucao",
        "Não foi possível carregar o gráfico. Consulte os dados na tabela abaixo.",
      );
    } else if (canvasEvolucao) {
      canvasEvolucao.hidden = false;
      try {
        graficoEvolucao = criarGraficoEvolucao(canvasEvolucao, meses);
      } catch (erro) {
        graficoEvolucao = null;
        canvasEvolucao.hidden = true;
        mostrarAvisoGrafico(
          "avisoGraficoEvolucao",
          "Não foi possível desenhar o gráfico. Consulte os dados na tabela abaixo.",
        );
      }
    }
  }

  const estadoCategorias = elemento("estadoGraficoCategorias");
  const canvasCategorias = elemento("graficoCategorias");
  const skeletonCategorias = elemento("skeletonGraficoCategorias");
  const avisoCategorias = elemento("avisoGraficoCategorias");
  const areaCategorias = elemento("areaGraficoCategorias");

  if (skeletonCategorias) {
    skeletonCategorias.hidden = true;
  }
  if (areaCategorias) {
    areaCategorias.removeAttribute("aria-busy");
  }
  if (avisoCategorias) {
    avisoCategorias.hidden = true;
    avisoCategorias.textContent = "";
  }

  if (categorias.length === 0) {
    if (canvasCategorias) {
      canvasCategorias.hidden = true;
    }
    renderizarTabelaCategorias([]);
    if (estadoCategorias) {
      estadoCategorias.hidden = false;
      estadoCategorias.innerHTML = MF.estadoVazio({
        titulo: "Nenhuma despesa por categoria no período.",
        descricao: "Quando você registrar despesas pagas, a distribuição aparece aqui.",
        ilustracao: "assets/mascote/leon-vazio.svg",
      });
    }
  } else {
    if (estadoCategorias) {
      estadoCategorias.hidden = true;
      estadoCategorias.replaceChildren();
    }
    renderizarTabelaCategorias(categorias);

    if (!temChart) {
      if (canvasCategorias) {
        canvasCategorias.hidden = true;
      }
      mostrarAvisoGrafico(
        "avisoGraficoCategorias",
        "Não foi possível carregar o gráfico. Consulte os dados na tabela abaixo.",
      );
    } else if (canvasCategorias) {
      canvasCategorias.hidden = false;
      try {
        graficoCategorias = criarGraficoCategorias(canvasCategorias, categorias);
      } catch (erro) {
        graficoCategorias = null;
        canvasCategorias.hidden = true;
        mostrarAvisoGrafico(
          "avisoGraficoCategorias",
          "Não foi possível desenhar o gráfico. Consulte os dados na tabela abaixo.",
        );
      }
    }
  }
}

// =====================================================
// DADOS DO RELATÓRIO
// =====================================================

function relatorioVazio(dados) {
  const resumo = (dados && dados.resumo) || {};
  const cartoes = (dados && dados.cartoes) || {};
  const investimentos = (dados && dados.investimentos) || {};
  const evolucao = Array.isArray(dados && dados.evolucao_mensal)
    ? dados.evolucao_mensal
    : [];
  const categorias = Array.isArray(dados && dados.despesas_por_categoria)
    ? dados.despesas_por_categoria
    : [];
  const parcelas = Array.isArray(cartoes.parcelas) ? cartoes.parcelas : [];

  const valores = [
    resumo.total_receitas,
    resumo.total_despesas,
    resumo.saldo_periodo,
    cartoes.total_compras,
    cartoes.quantidade_compras,
    investimentos.total_aportado,
    investimentos.total_resgatado,
    investimentos.total_rendimentos,
    investimentos.total_taxas,
    investimentos.resultado_movimentacoes,
  ];

  return (
    valores.every((valor) => Number(valor || 0) === 0) &&
    evolucao.length === 0 &&
    categorias.length === 0 &&
    parcelas.length === 0
  );
}

function atualizarIndicadores(dados) {
  const resumo = (dados && dados.resumo) || {};
  const cartoes = (dados && dados.cartoes) || {};

  const preencher = (id, texto) => {
    const alvo = elemento(id);
    if (!alvo) {
      return;
    }
    alvo.textContent = texto;
    alvo.removeAttribute("aria-busy");
  };

  preencher("totalReceitas", MF.moedaBRL(resumo.total_receitas));
  preencher("totalDespesas", MF.moedaBRL(resumo.total_despesas));

  const saldo = Number(resumo.saldo_periodo) || 0;
  preencher("saldoPeriodo", MF.moedaBRL(saldo));
  const alvoSaldo = elemento("saldoPeriodo");
  if (alvoSaldo) {
    if (saldo > 0) {
      alvoSaldo.dataset.sinal = "positivo";
    } else if (saldo < 0) {
      alvoSaldo.dataset.sinal = "negativo";
    } else {
      delete alvoSaldo.dataset.sinal;
    }
  }

  preencher("totalCompras", MF.moedaBRL(cartoes.total_compras));
  const quantidade = elemento("quantidadeCompras");
  if (quantidade) {
    quantidade.textContent = formatarNumero(cartoes.quantidade_compras);
  }
}

function atualizarInvestimentos(investimentos) {
  const dados = investimentos || {};

  const preencher = (id, texto) => {
    const alvo = elemento(id);
    if (!alvo) {
      return;
    }
    alvo.textContent = texto;
    alvo.removeAttribute("aria-busy");
  };

  preencher("totalAportado", MF.moedaBRL(dados.total_aportado));
  preencher("totalResgatado", MF.moedaBRL(dados.total_resgatado));
  preencher("totalRendimentos", MF.moedaBRL(dados.total_rendimentos));
  preencher("totalTaxas", MF.moedaBRL(dados.total_taxas));

  const resultado = Number(dados.resultado_movimentacoes) || 0;
  preencher("resultadoInvestimentos", MF.moedaBRL(resultado));
  const alvoResultado = elemento("resultadoInvestimentos");
  if (alvoResultado) {
    if (resultado > 0) {
      alvoResultado.dataset.sinal = "positivo";
    } else if (resultado < 0) {
      alvoResultado.dataset.sinal = "negativo";
    } else {
      delete alvoResultado.dataset.sinal;
    }
  }
}

function criarBadgeParcela(status) {
  const bruto = String(status || "").toLowerCase();
  const badge = document.createElement("span");
  badge.className = "badge";

  if (bruto === "paga" || bruto === "pago") {
    badge.classList.add("badge-sucesso");
    badge.textContent = "Paga";
  } else if (bruto === "atrasada" || bruto === "vencida") {
    badge.classList.add("badge-despesa");
    badge.textContent = "Atrasada";
  } else if (bruto === "cancelada") {
    badge.classList.add("badge-neutro");
    badge.textContent = "Cancelada";
  } else if (bruto === "pendente" || bruto === "aberta") {
    badge.classList.add("badge-aviso");
    badge.textContent = "Pendente";
  } else {
    badge.classList.add("badge-neutro");
    badge.textContent = bruto
      ? bruto.charAt(0).toUpperCase() + bruto.slice(1)
      : "Sem status";
  }

  return badge;
}

function atualizarParcelas(parcelas) {
  const tabela = elemento("tabelaParcelas");
  if (!tabela) {
    return;
  }

  const lista = Array.isArray(parcelas) ? parcelas : [];
  tabela.replaceChildren();

  if (lista.length === 0) {
    const linha = document.createElement("tr");
    const celula = document.createElement("td");
    celula.colSpan = 3;
    celula.className = "relatorio-tabela-vazia";
    celula.textContent = "Nenhuma parcela encontrada no período.";
    linha.appendChild(celula);
    tabela.appendChild(linha);
    return;
  }

  const fragmento = document.createDocumentFragment();
  lista.forEach((parcela) => {
    const registro = parcela && typeof parcela === "object" ? parcela : {};
    const linha = document.createElement("tr");

    const tdStatus = document.createElement("td");
    tdStatus.appendChild(criarBadgeParcela(registro.status));

    const tdQuantidade = document.createElement("td");
    tdQuantidade.className = "valor";
    tdQuantidade.textContent = formatarNumero(registro.quantidade);

    const tdTotal = document.createElement("td");
    tdTotal.className = "valor";
    tdTotal.textContent = MF.moedaBRL(registro.total);

    linha.append(tdStatus, tdQuantidade, tdTotal);
    fragmento.appendChild(linha);
  });

  tabela.appendChild(fragmento);
}

function mostrarRelatorio(dados) {
  const estado = elemento("estadoRelatorios");
  if (estado) {
    estado.hidden = true;
    estado.replaceChildren();
  }

  const vazio = elemento("estadoRelatoriosVazio");
  if (vazio) {
    vazio.hidden = true;
    vazio.replaceChildren();
  }

  const conteudo = elemento("conteudoRelatorio");
  if (conteudo) {
    conteudo.hidden = false;
  }

  atualizarIndicadores(dados);
  atualizarInvestimentos(dados.investimentos || {});
  atualizarParcelas((dados.cartoes && dados.cartoes.parcelas) || []);
  atualizarGraficos(dados);
  mostrarStatus("Relatório atualizado com sucesso.");
}

function mostrarRelatorioVazio(dados) {
  destruirGraficos();
  atualizarIndicadores(dados);
  atualizarInvestimentos(dados.investimentos || {});

  const conteudo = elemento("conteudoRelatorio");
  if (conteudo) {
    conteudo.hidden = true;
  }

  const estado = elemento("estadoRelatorios");
  if (estado) {
    estado.hidden = true;
    estado.replaceChildren();
  }

  const vazio = elemento("estadoRelatoriosVazio");
  if (vazio) {
    vazio.hidden = false;
    vazio.innerHTML = MF.estadoVazio({
      titulo: "Nenhum resultado para esse período.",
      descricao:
        "Ajuste as datas ou escolha outra conta para encontrar suas movimentações.",
      acao: {
        rotulo: "Limpar filtros",
        aoClicar: () => {
          limparAlerta();
          limparFiltros();
        },
      },
    });
  }

  mostrarStatus("Nenhuma movimentação encontrada para os filtros escolhidos.");
}

function mostrarErroRelatorio(mensagem) {
  destruirGraficos();
  mostrarIndicadoresIndisponiveis();

  const conteudo = elemento("conteudoRelatorio");
  if (conteudo) {
    conteudo.hidden = true;
  }

  const vazio = elemento("estadoRelatoriosVazio");
  if (vazio) {
    vazio.hidden = true;
    vazio.replaceChildren();
  }

  const estado = elemento("estadoRelatorios");
  if (estado) {
    estado.hidden = false;
    estado.innerHTML = MF.estadoErro({
      titulo: "Não consegui carregar o relatório agora.",
      descricao:
        mensagem || "Verifique sua conexão e tente novamente em instantes.",
      aoTentarNovamente: () => {
        limparAlerta();
        carregarRelatorios();
      },
    });
  }

  limparStatus();
}

async function carregarRelatorios() {
  if (carregandoRelatorio) {
    return;
  }

  carregandoRelatorio = true;
  limparStatus();
  mostrarCarregandoRelatorio();

  try {
    const parametros = obterParametrosFiltro();
    const consulta = parametros.toString();
    const dados = await MF.requisicao(
      `/api/relatorios${consulta ? `?${consulta}` : ""}`,
    );
    const relatorio = dados && typeof dados === "object" ? dados : {};
    relatorioAtual = relatorio;

    if (relatorioVazio(relatorio)) {
      mostrarRelatorioVazio(relatorio);
    } else {
      mostrarRelatorio(relatorio);
    }
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    relatorioAtual = null;
    const mensagem =
      erro && erro.status >= 400 && erro.status < 500 && erro.message
        ? erro.message
        : "Verifique sua conexão e tente novamente.";
    mostrarErroRelatorio(mensagem);
  } finally {
    carregandoRelatorio = false;
    [btnFiltrar, btnLimpar].forEach((botao) => {
      if (!botao) {
        return;
      }
      botao.disabled = false;
      botao.removeAttribute("aria-busy");
    });
  }
}

// =====================================================
// EXPORTAÇÃO
// =====================================================

function escaparCSV(valor) {
  let texto = String(valor === null || valor === undefined ? "" : valor);

  if (/^[=+\-@]/.test(texto)) {
    texto = "'" + texto;
  }

  return '"' + texto.replace(/"/g, '""') + '"';
}

function exportarCSV() {
  limparAlerta();

  if (!relatorioAtual) {
    mostrarAlerta("Carregue um relatório antes de exportar.");
    return;
  }

  try {
    const dados = relatorioAtual;
    const resumo = dados.resumo || {};
    const filtros = dados.filtros || {};
    const investimentos = dados.investimentos || {};
    const cartoes = dados.cartoes || {};
    const evolucao = Array.isArray(dados.evolucao_mensal)
      ? dados.evolucao_mensal
      : [];
    const categorias = Array.isArray(dados.despesas_por_categoria)
      ? dados.despesas_por_categoria
      : [];
    const parcelas = Array.isArray(cartoes.parcelas) ? cartoes.parcelas : [];
    const linhas = [];

    linhas.push(["RELATÓRIO FINANCEIRO"]);
    linhas.push(["Data inicial", filtros.data_inicio || "Não informada"]);
    linhas.push(["Data final", filtros.data_fim || "Não informada"]);
    linhas.push([]);

    linhas.push(["RESUMO FINANCEIRO"]);
    linhas.push(["Indicador", "Valor"]);
    linhas.push(["Receitas pagas", resumo.total_receitas]);
    linhas.push(["Despesas pagas", resumo.total_despesas]);
    linhas.push(["Resultado do período", resumo.saldo_periodo]);
    linhas.push([]);

    linhas.push(["EVOLUÇÃO MENSAL"]);
    linhas.push(["Mês", "Receitas", "Despesas"]);
    evolucao.forEach((item) => {
      linhas.push([item.mes, item.receitas, item.despesas]);
    });
    linhas.push([]);

    linhas.push(["DESPESAS POR CATEGORIA"]);
    linhas.push(["Categoria", "Total"]);
    categorias.forEach((item) => {
      linhas.push([item.categoria, item.total]);
    });
    linhas.push([]);

    linhas.push(["INVESTIMENTOS"]);
    linhas.push(["Movimentação", "Valor"]);
    linhas.push(["Total aportado", investimentos.total_aportado]);
    linhas.push(["Total resgatado", investimentos.total_resgatado]);
    linhas.push(["Rendimentos", investimentos.total_rendimentos]);
    linhas.push(["Taxas", investimentos.total_taxas]);
    linhas.push([
      "Resultado das movimentações",
      investimentos.resultado_movimentacoes,
    ]);
    linhas.push([]);

    linhas.push(["CARTÕES"]);
    linhas.push(["Quantidade de compras", cartoes.quantidade_compras]);
    linhas.push(["Total de compras", cartoes.total_compras]);
    linhas.push([]);

    linhas.push(["PARCELAS"]);
    linhas.push(["Status", "Quantidade", "Total"]);
    parcelas.forEach((item) => {
      linhas.push([item.status, item.quantidade, item.total]);
    });

    const conteudo =
      "\uFEFF" +
      linhas.map((linha) => linha.map(escaparCSV).join(";")).join("\r\n");

    const arquivo = new Blob([conteudo], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");
    link.href = url;
    link.download = "relatorio-financeiro.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    mostrarStatus("Relatório CSV exportado com sucesso.");
  } catch (erro) {
    mostrarAlerta("Não foi possível exportar o CSV agora. Tente novamente.");
  }
}

function exportarPDF() {
  limparAlerta();

  if (!relatorioAtual) {
    mostrarAlerta("Carregue um relatório antes de exportar.");
    return;
  }

  mostrarStatus("Abrindo a janela de impressão para salvar em PDF.");
  if (typeof window.print === "function") {
    window.print();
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
  definirPeriodoInicial();
  configurarSaida();

  [campoDataInicio, campoDataFim].forEach((campo) => {
    if (!campo) {
      return;
    }
    campo.addEventListener("input", () => definirErroPeriodo("", []));
    campo.addEventListener("change", () => definirErroPeriodo("", []));
  });

  if (btnFiltrar) {
    btnFiltrar.addEventListener("click", () => {
      if (carregandoRelatorio) {
        return;
      }
      limparAlerta();
      if (!validarPeriodo()) {
        return;
      }
      carregarRelatorios();
    });
  }

  if (btnLimpar) {
    btnLimpar.addEventListener("click", () => {
      if (carregandoRelatorio) {
        return;
      }
      limparAlerta();
      limparFiltros();
    });
  }

  if (btnExportarCSV) {
    btnExportarCSV.addEventListener("click", exportarCSV);
  }

  if (btnExportarPDF) {
    btnExportarPDF.addEventListener("click", exportarPDF);
  }

  carregarContas();
  carregarRelatorios();
}

iniciar();
