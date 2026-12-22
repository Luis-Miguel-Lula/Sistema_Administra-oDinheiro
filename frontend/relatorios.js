let graficoEvolucao = null;
let graficoCategorias = null;
let relatorioAtual = null;

const elemento = (id) => document.getElementById(id);

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatarNumero(valor) {
  return Number(valor || 0).toLocaleString("pt-BR");
}

function dataLocalISO(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function definirPeriodoInicial() {
  const hoje = new Date();

  const primeiroDia = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

  elemento("dataInicio").value = dataLocalISO(primeiroDia);
  elemento("dataFim").value = dataLocalISO(hoje);
}

function mostrarMensagem(mensagem, erro) {
  const campo = elemento("mensagemRelatorio");

  campo.textContent = mensagem;
  campo.style.color = erro ? "#b45309" : "#176b43";
}

async function carregarContas() {
  try {
    const resposta = await fetch("/api/contas", {
      credentials: "same-origin",
    });

    if (resposta.status === 401) {
      window.location.href = "login.html";
      return;
    }

    if (!resposta.ok) {
      throw new Error("Não foi possível carregar as contas.");
    }

    const dados = await resposta.json();

    const contas = Array.isArray(dados) ? dados : dados.contas || [];

    const seletor = elemento("filtroConta");

    contas.forEach((conta) => {
      const opcao = document.createElement("option");

      opcao.value = conta.id_conta;
      opcao.textContent = conta.nome;

      seletor.appendChild(opcao);
    });
  } catch (erro) {
    console.error("Erro ao carregar contas:", erro);
    mostrarMensagem("Não foi possível carregar a lista de contas.", true);
  }
}

function obterFiltros() {
  const dataInicio = elemento("dataInicio").value;
  const dataFim = elemento("dataFim").value;
  const idConta = elemento("filtroConta").value;

  if (dataInicio && dataFim && dataInicio > dataFim) {
    throw new Error("A data inicial não pode ser posterior à data final.");
  }

  const parametros = new URLSearchParams();

  if (dataInicio) {
    parametros.append("data_inicio", dataInicio);
  }

  if (dataFim) {
    parametros.append("data_fim", dataFim);
  }

  if (idConta) {
    parametros.append("id_conta", idConta);
  }

  return parametros.toString();
}

async function carregarRelatorios() {
  try {
    mostrarMensagem("Atualizando relatórios...", false);

    const filtros = obterFiltros();

    const url = filtros ? `/api/relatorios?${filtros}` : "/api/relatorios";

    const resposta = await fetch(url, {
      credentials: "same-origin",
    });

    if (resposta.status === 401) {
      window.location.href = "login.html";
      return;
    }

    const dados = await resposta.json();

    if (!resposta.ok) {
      throw new Error(dados.erro || "Erro ao carregar relatórios.");
    }

    relatorioAtual = dados;

    atualizarIndicadores(dados);
    atualizarInvestimentos(dados.investimentos);
    atualizarParcelas(dados.cartoes.parcelas);
    atualizarGraficos(dados);

    mostrarMensagem("Relatórios atualizados com sucesso.", false);
  } catch (erro) {
    console.error("Erro ao carregar relatórios:", erro);
    mostrarMensagem(erro.message, true);
  }
}

function atualizarIndicadores(dados) {
  elemento("totalReceitas").textContent = formatarMoeda(
    dados.resumo.total_receitas,
  );

  elemento("totalDespesas").textContent = formatarMoeda(
    dados.resumo.total_despesas,
  );

  elemento("saldoPeriodo").textContent = formatarMoeda(
    dados.resumo.saldo_periodo,
  );

  elemento("totalCompras").textContent = formatarMoeda(
    dados.cartoes.total_compras,
  );

  elemento("quantidadeCompras").textContent = formatarNumero(
    dados.cartoes.quantidade_compras,
  );

  const saldo = Number(dados.resumo.saldo_periodo);

  elemento("saldoPeriodo").style.color = saldo >= 0 ? "#176b43" : "#c44545";
}

function atualizarInvestimentos(investimentos) {
  elemento("totalAportado").textContent = formatarMoeda(
    investimentos.total_aportado,
  );

  elemento("totalResgatado").textContent = formatarMoeda(
    investimentos.total_resgatado,
  );

  elemento("totalRendimentos").textContent = formatarMoeda(
    investimentos.total_rendimentos,
  );

  elemento("totalTaxas").textContent = formatarMoeda(investimentos.total_taxas);

  elemento("resultadoInvestimentos").textContent = formatarMoeda(
    investimentos.resultado_movimentacoes,
  );

  elemento("resultadoInvestimentos").style.color =
    Number(investimentos.resultado_movimentacoes) >= 0 ? "#176b43" : "#c44545";
}

function atualizarParcelas(parcelas) {
  const tabela = elemento("tabelaParcelas");

  tabela.innerHTML = "";

  if (!parcelas || parcelas.length === 0) {
    const linha = document.createElement("tr");
    const celula = document.createElement("td");

    celula.colSpan = 3;
    celula.textContent = "Nenhuma parcela encontrada no período.";

    linha.appendChild(celula);
    tabela.appendChild(linha);

    return;
  }

  parcelas.forEach((parcela) => {
    const linha = document.createElement("tr");

    const celulaStatus = document.createElement("td");
    const celulaQuantidade = document.createElement("td");
    const celulaTotal = document.createElement("td");

    celulaStatus.textContent = parcela.status === "paga" ? "Paga" : "Pendente";

    celulaQuantidade.textContent = formatarNumero(parcela.quantidade);
    celulaTotal.textContent = formatarMoeda(parcela.total);

    linha.appendChild(celulaStatus);
    linha.appendChild(celulaQuantidade);
    linha.appendChild(celulaTotal);

    tabela.appendChild(linha);
  });
}

function atualizarGraficos(dados) {
  if (typeof Chart === "undefined") {
    mostrarMensagem(
      "Não foi possível carregar a biblioteca dos gráficos.",
      true,
    );
    return;
  }

  const meses = dados.evolucao_mensal || [];

  const nomesMeses = meses.map((item) => {
    const partes = item.mes.split("-");

    return `${partes[1]}/${partes[0]}`;
  });

  const receitas = meses.map((item) => Number(item.receitas));
  const despesas = meses.map((item) => Number(item.despesas));

  if (graficoEvolucao) {
    graficoEvolucao.destroy();
  }

  graficoEvolucao = new Chart(elemento("graficoEvolucao"), {
    type: "bar",

    data: {
      labels: nomesMeses,

      datasets: [
        {
          label: "Receitas",
          data: receitas,
          backgroundColor: "#2c9b62",
          borderRadius: 5,
        },
        {
          label: "Despesas",
          data: despesas,
          backgroundColor: "#df6969",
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
        },

        tooltip: {
          callbacks: {
            label: function (contexto) {
              return (
                contexto.dataset.label + ": " + formatarMoeda(contexto.raw)
              );
            },
          },
        },
      },

      scales: {
        y: {
          beginAtZero: true,

          ticks: {
            callback: function (valor) {
              return formatarMoeda(valor);
            },
          },
        },
      },
    },
  });

  const categorias = dados.despesas_por_categoria || [];

  const nomesCategorias = categorias.map((item) => item.categoria);

  const valoresCategorias = categorias.map((item) => Number(item.total));

  if (graficoCategorias) {
    graficoCategorias.destroy();
  }

  graficoCategorias = new Chart(elemento("graficoCategorias"), {
    type: "doughnut",

    data: {
      labels: nomesCategorias,

      datasets: [
        {
          data: valoresCategorias,

          backgroundColor: [
            "#247b50",
            "#e3a13e",
            "#4d8bc5",
            "#d96c6c",
            "#8a70bd",
            "#58a9a0",
            "#9aa6a0",
          ],

          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      plugins: {
        legend: {
          position: "bottom",
        },

        tooltip: {
          callbacks: {
            label: function (contexto) {
              return contexto.label + ": " + formatarMoeda(contexto.raw);
            },
          },
        },
      },
    },
  });
}

// EXPORTAÇÃO CSV

function escaparCSV(valor) {
  let texto = String(valor === null || valor === undefined ? "" : valor);

  if (/^[=+\-@]/.test(texto)) {
    texto = "'" + texto;
  }

  return '"' + texto.replace(/"/g, '""') + '"';
}

function exportarCSV() {
  if (!relatorioAtual) {
    mostrarMensagem("Carregue um relatório antes de exportar.", true);
    return;
  }

  const dados = relatorioAtual;
  const linhas = [];

  linhas.push(["RELATÓRIO FINANCEIRO"]);
  linhas.push(["Data inicial", dados.filtros.data_inicio || "Não informada"]);
  linhas.push(["Data final", dados.filtros.data_fim || "Não informada"]);
  linhas.push([]);

  linhas.push(["RESUMO FINANCEIRO"]);
  linhas.push(["Indicador", "Valor"]);
  linhas.push(["Receitas pagas", dados.resumo.total_receitas]);
  linhas.push(["Despesas pagas", dados.resumo.total_despesas]);
  linhas.push(["Resultado do período", dados.resumo.saldo_periodo]);
  linhas.push([]);

  linhas.push(["EVOLUÇÃO MENSAL"]);
  linhas.push(["Mês", "Receitas", "Despesas"]);

  dados.evolucao_mensal.forEach((item) => {
    linhas.push([item.mes, item.receitas, item.despesas]);
  });

  linhas.push([]);
  linhas.push(["DESPESAS POR CATEGORIA"]);
  linhas.push(["Categoria", "Total"]);

  dados.despesas_por_categoria.forEach((item) => {
    linhas.push([item.categoria, item.total]);
  });

  linhas.push([]);
  linhas.push(["INVESTIMENTOS"]);
  linhas.push(["Movimentação", "Valor"]);
  linhas.push(["Total aportado", dados.investimentos.total_aportado]);
  linhas.push(["Total resgatado", dados.investimentos.total_resgatado]);
  linhas.push(["Rendimentos", dados.investimentos.total_rendimentos]);
  linhas.push(["Taxas", dados.investimentos.total_taxas]);
  linhas.push([
    "Resultado das movimentações",
    dados.investimentos.resultado_movimentacoes,
  ]);

  linhas.push([]);
  linhas.push(["CARTÕES"]);
  linhas.push(["Quantidade de compras", dados.cartoes.quantidade_compras]);
  linhas.push(["Total de compras", dados.cartoes.total_compras]);
  linhas.push([]);

  linhas.push(["PARCELAS"]);
  linhas.push(["Status", "Quantidade", "Total"]);

  dados.cartoes.parcelas.forEach((item) => {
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
}

// EXPORTAÇÃO PDF

function exportarPDF() {
  if (!relatorioAtual) {
    mostrarMensagem("Carregue um relatório antes de exportar.", true);
    return;
  }

  window.print();
}

// LIMPAR FILTROS

function limparFiltros() {
  elemento("dataInicio").value = "";
  elemento("dataFim").value = "";
  elemento("filtroConta").value = "";

  carregarRelatorios();
}

// SAIR DA CONTA

function configurarModalSair() {
  const modal = elemento("modalSair");
  const btnSair = elemento("btnSair");
  const btnCancelar = elemento("btnCancelarSair");
  const btnConfirmar = elemento("btnConfirmarSair");

  function abrirModalSair() {
    modal.classList.add("aberto");
    modal.setAttribute("aria-hidden", "false");
    btnCancelar.focus();
  }

  function fecharModalSair() {
    modal.classList.remove("aberto");
    modal.setAttribute("aria-hidden", "true");
    btnSair.focus();
  }

  btnSair.addEventListener("click", abrirModalSair);

  btnCancelar.addEventListener("click", fecharModalSair);

  modal.addEventListener("click", function (evento) {
    if (evento.target === modal) {
      fecharModalSair();
    }
  });

  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape" && modal.classList.contains("aberto")) {
      fecharModalSair();
    }
  });

  btnConfirmar.addEventListener("click", async function () {
    btnConfirmar.disabled = true;
    btnConfirmar.textContent = "Saindo...";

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

      alert("Não foi possível sair da conta. Tente novamente.");

      btnConfirmar.disabled = false;
      btnConfirmar.textContent = "Sim, sair";
    }
  });
}

// INICIALIZAÇÃO

document.addEventListener("DOMContentLoaded", async function () {
  definirPeriodoInicial();

  configurarModalSair();

  elemento("btnFiltrar").addEventListener("click", carregarRelatorios);

  elemento("btnLimpar").addEventListener("click", limparFiltros);

  elemento("btnExportarCSV").addEventListener("click", exportarCSV);

  elemento("btnExportarPDF").addEventListener("click", exportarPDF);

  await carregarContas();
  await carregarRelatorios();
});
