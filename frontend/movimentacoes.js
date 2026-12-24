const $ = (id) => document.getElementById(id);

let contas = [];
let categorias = [];
let fontes = [];
let movimentacoes = [];
let editando = null;

const dinheiro = (valor) =>
  Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

// MÁSCARA MONETÁRIA

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) return "";

  return dinheiro(Number(digitos) / 100);
}

function converterMoedaParaNumero(valor) {
  const digitos = String(valor).replace(/\D/g, "");

  if (!digitos) return 0;

  return Number(digitos) / 100;
}

function formatarValorExistente(valor) {
  const numero = Number(valor);

  if (!Number.isFinite(numero)) return "";

  const centavos = Math.round(numero * 100);

  return formatarEntradaMoeda(String(centavos));
}

$("valor").addEventListener("input", (event) => {
  event.target.value = formatarEntradaMoeda(event.target.value);
});

// DATA

function dataAtual() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function formatarData(data) {
  if (!data) return "-";

  const texto =
    typeof data === "string"
      ? data.slice(0, 10)
      : data.toISOString().slice(0, 10);

  const [ano, mes, dia] = texto.split("-");

  return `${dia}/${mes}/${ano}`;
}

// API

async function api(url, opcoes = {}) {
  const resposta = await fetch(url, {
    credentials: "same-origin",
    ...opcoes,
    headers: {
      ...(opcoes.headers || {}),
    },
  });

  const dados = await resposta.json();

  if (resposta.status === 401) {
    window.location.href = "/";
    throw new Error("Sessão encerrada.");
  }

  if (!resposta.ok) {
    throw new Error(dados.erro || "Erro na operação.");
  }

  return dados;
}

// CARREGAR USUÁRIO

async function carregarUsuario() {
  const dados = await api("/api/auth/me");

  $("nomeUsuario").textContent = dados.usuario.nome;
  $("avatarUsuario").textContent = dados.usuario.nome.charAt(0).toUpperCase();
}

// CARREGAR DADOS AUXILIARES

async function carregarDadosAuxiliares() {
  const [listaContas, listaCategorias, listaFontes] = await Promise.all([
    api("/api/contas"),
    api("/api/lancamentos/categorias"),
    api("/api/lancamentos/fontes-renda"),
  ]);

  contas = listaContas.filter((c) => c.status === "ativa");
  categorias = listaCategorias;
  fontes = listaFontes;

  $("conta").replaceChildren();

  const opcaoConta = document.createElement("option");
  opcaoConta.value = "";
  opcaoConta.textContent = "Selecione uma conta";
  $("conta").appendChild(opcaoConta);

  contas.forEach((conta) => {
    const option = document.createElement("option");
    option.value = conta.id_conta;
    option.textContent = conta.nome;
    $("conta").appendChild(option);
  });

  atualizarCategorias();
  atualizarFontes();
}

// ATUALIZAR CATEGORIAS

function atualizarCategorias() {
  $("categoria").replaceChildren();

  const opcao = document.createElement("option");
  opcao.value = "";
  opcao.textContent = "Sem categoria";
  $("categoria").appendChild(opcao);

  categorias
    .filter((c) => c.tipo === $("tipo").value)
    .forEach((categoria) => {
      const option = document.createElement("option");
      option.value = categoria.id_categoria;
      option.textContent = categoria.nome;
      $("categoria").appendChild(option);
    });
}

// ATUALIZAR FONTES

function atualizarFontes() {
  const campo = $("campoFonte");

  campo.style.display = $("tipo").value === "receita" ? "block" : "none";

  $("fonteRenda").replaceChildren();

  const opcao = document.createElement("option");
  opcao.value = "";
  opcao.textContent = "Não informada";
  $("fonteRenda").appendChild(opcao);

  fontes.forEach((fonte) => {
    const option = document.createElement("option");
    option.value = fonte.id_fonte_renda;
    option.textContent = fonte.nome;
    $("fonteRenda").appendChild(option);
  });
}

// PAGAMENTO

function atualizarPagamento() {
  const pago = $("status").value === "pago";

  $("campoPagamento").style.display = pago ? "block" : "none";

  if (pago && !$("dataPagamento").value) {
    $("dataPagamento").value = $("dataLancamento").value;
  }
}

// LISTAR MOVIMENTAÇÕES

async function carregarMovimentacoes() {
  const parametros = new URLSearchParams();

  if ($("filtroTipo").value) {
    parametros.set("tipo", $("filtroTipo").value);
  }

  if ($("filtroStatus").value) {
    parametros.set("status", $("filtroStatus").value);
  }

  movimentacoes = await api(`/api/lancamentos?${parametros.toString()}`);

  renderizarMovimentacoes();
  atualizarResumo();
}

// RESUMO

function atualizarResumo() {
  const pagas = movimentacoes.filter((item) => item.status === "pago");

  const receitas = pagas
    .filter((item) => item.tipo === "receita")
    .reduce((soma, item) => soma + Number(item.valor), 0);

  const despesas = pagas
    .filter((item) => item.tipo === "despesa")
    .reduce((soma, item) => soma + Number(item.valor), 0);

  $("totalReceitas").textContent = dinheiro(receitas);
  $("totalDespesas").textContent = dinheiro(despesas);
  $("resultado").textContent = dinheiro(receitas - despesas);
}

// RENDERIZAR TABELA

function renderizarMovimentacoes() {
  const tabela = $("tabelaMovimentacoes");
  tabela.replaceChildren();

  if (movimentacoes.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");

    td.colSpan = 7;
    td.textContent = "Nenhuma movimentação encontrada.";

    tr.appendChild(td);
    tabela.appendChild(tr);
    return;
  }

  movimentacoes.forEach((item) => {
    const tr = document.createElement("tr");

    function celula(texto) {
      const td = document.createElement("td");
      td.textContent = texto;
      return td;
    }

    tr.appendChild(celula(item.descricao));

    tr.appendChild(
      celula(item.fonte_renda || item.categoria || "Sem categoria"),
    );

    tr.appendChild(celula(item.conta));

    tr.appendChild(celula(formatarData(item.data_lancamento)));

    const valor = celula(
      `${item.tipo === "receita" ? "+" : "-"} ${dinheiro(item.valor)}`,
    );

    valor.className =
      item.tipo === "receita" ? "valor-positivo" : "valor-negativo";

    tr.appendChild(valor);

    const status = document.createElement("td");
    const etiqueta = document.createElement("span");

    etiqueta.className = `status-mov status-${item.status}`;
    etiqueta.textContent = {
      pago: "Pago",
      pendente: "Pendente",
      cancelado: "Cancelado",
    }[item.status];

    status.appendChild(etiqueta);
    tr.appendChild(status);

    const acoes = document.createElement("td");
    acoes.className = "acoes-tabela";

    if (item.status !== "cancelado") {
      const editar = document.createElement("button");
      editar.textContent = "Editar";
      editar.addEventListener("click", () => abrirEdicao(item));

      const cancelar = document.createElement("button");
      cancelar.textContent = "Cancelar";
      cancelar.className = "cancelar";
      cancelar.addEventListener("click", () =>
        cancelarMovimentacao(item.id_lancamento),
      );

      acoes.append(editar, cancelar);
    } else {
      acoes.textContent = "-";
    }

    tr.appendChild(acoes);
    tabela.appendChild(tr);
  });
}

// ABRIR MODAL

function abrirModal(tipo) {
  editando = null;

  $("formMovimentacao").reset();

  $("tituloModal").textContent =
    tipo === "receita" ? "Nova receita" : "Nova despesa";

  $("tipo").value = tipo;
  $("dataLancamento").value = dataAtual();
  $("status").value = "pago";
  $("dataPagamento").value = dataAtual();

  atualizarCategorias();
  atualizarFontes();
  atualizarPagamento();

  $("mensagemMov").textContent = "";
  $("mensagemMov").className = "";

  $("modalMovimentacao").classList.remove("oculto");
}

// EDITAR

function abrirEdicao(item) {
  if (!contas.some((c) => Number(c.id_conta) === Number(item.id_conta))) {
    alert(
      "A conta desta movimentação não está ativa. Não é possível editá-la.",
    );
    return;
  }

  editando = item.id_lancamento;

  $("formMovimentacao").reset();

  $("tituloModal").textContent = "Editar movimentação";

  $("descricao").value = item.descricao;
  $("tipo").value = item.tipo;
  $("valor").value = formatarValorExistente(item.valor);
  $("conta").value = item.id_conta;

  atualizarCategorias();
  atualizarFontes();

  $("categoria").value = item.id_categoria || "";
  $("fonteRenda").value = item.id_fonte_renda || "";

  $("dataLancamento").value = String(item.data_lancamento).slice(0, 10);

  $("dataVencimento").value = item.data_vencimento
    ? String(item.data_vencimento).slice(0, 10)
    : "";

  $("status").value = item.status;

  $("dataPagamento").value = item.data_pagamento
    ? String(item.data_pagamento).slice(0, 10)
    : "";

  $("observacao").value = item.observacao || "";

  atualizarPagamento();

  $("mensagemMov").textContent = "";
  $("modalMovimentacao").classList.remove("oculto");
}

// FECHAR MODAL

function fecharModal() {
  $("modalMovimentacao").classList.add("oculto");
  editando = null;
}

$("fecharModal").addEventListener("click", fecharModal);

$("modalMovimentacao").addEventListener("click", (event) => {
  if (event.target === $("modalMovimentacao")) {
    fecharModal();
  }
});

// MUDAR TIPO

$("tipo").addEventListener("change", () => {
  atualizarCategorias();
  atualizarFontes();
});

// MUDAR STATUS

$("status").addEventListener("change", atualizarPagamento);

$("dataLancamento").addEventListener("change", () => {
  if ($("status").value === "pago") {
    $("dataPagamento").value = $("dataLancamento").value;
  }
});

// CADASTRAR OU EDITAR

$("formMovimentacao").addEventListener("submit", async (event) => {
  event.preventDefault();

  const valorNumerico = converterMoedaParaNumero($("valor").value);

  if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) {
    $("mensagemMov").textContent = "Informe um valor válido.";
    $("mensagemMov").className = "erro";
    return;
  }

  const dados = {
    descricao: $("descricao").value.trim(),
    tipo: $("tipo").value,
    valor: valorNumerico,
    id_conta: $("conta").value,
    id_categoria: $("categoria").value || null,
    id_fonte_renda:
      $("tipo").value === "receita" ? $("fonteRenda").value || null : null,
    data_lancamento: $("dataLancamento").value,
    data_vencimento: $("dataVencimento").value || null,
    status: $("status").value,
    data_pagamento:
      $("status").value === "pago"
        ? $("dataPagamento").value || $("dataLancamento").value
        : null,
    observacao: $("observacao").value.trim() || null,
  };

  try {
    const resultado = await api(
      editando ? `/api/lancamentos/${editando}` : "/api/lancamentos",
      {
        method: editando ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(dados),
      },
    );

    $("mensagemMov").textContent = resultado.mensagem;
    $("mensagemMov").className = "";

    await carregarMovimentacoes();

    setTimeout(fecharModal, 600);
  } catch (erro) {
    $("mensagemMov").textContent = erro.message;
    $("mensagemMov").className = "erro";
  }
});

// CANCELAR MOVIMENTAÇÃO

async function cancelarMovimentacao(id) {
  const confirmar = confirm(
    "Deseja cancelar esta movimentação? O histórico será preservado.",
  );

  if (!confirmar) return;

  try {
    const resultado = await api(`/api/lancamentos/${id}/cancelar`, {
      method: "PATCH",
    });

    alert(resultado.mensagem);

    await carregarMovimentacoes();
  } catch (erro) {
    alert(erro.message);
  }
}

// FILTROS

$("filtroTipo").addEventListener("change", carregarMovimentacoes);
$("filtroStatus").addEventListener("change", carregarMovimentacoes);

// BOTÕES

$("btnReceita").addEventListener("click", () => abrirModal("receita"));
$("btnDespesa").addEventListener("click", () => abrirModal("despesa"));

// SAIR DA CONTA

$("btnSair").addEventListener("click", () => {
  $("modalSaida").classList.remove("oculto");
});

$("btnCancelarSaida").addEventListener("click", () => {
  $("modalSaida").classList.add("oculto");
});

$("modalSaida").addEventListener("click", (event) => {
  if (event.target === $("modalSaida")) {
    $("modalSaida").classList.add("oculto");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    $("modalSaida").classList.add("oculto");
  }
});

// CONFIRMAR SAÍDA

$("btnConfirmarSaida").addEventListener("click", async () => {
  const botao = $("btnConfirmarSaida");

  botao.disabled = true;
  botao.textContent = "Saindo...";

  try {
    await api("/api/auth/logout", {
      method: "POST",
    });

    window.location.replace("/");
  } catch (erro) {
    alert(erro.message);

    botao.disabled = false;
    botao.textContent = "Sim, sair";
  }
});

// INICIAR

async function iniciar() {
  try {
    await carregarUsuario();
    await carregarDadosAuxiliares();
    await carregarMovimentacoes();
  } catch (erro) {
    console.error(erro);

    if (erro.message !== "Sessão encerrada.") {
      alert("Não foi possível carregar as movimentações: " + erro.message);
    }
  }
}

iniciar();
