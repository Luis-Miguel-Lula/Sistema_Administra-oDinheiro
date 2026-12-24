const API_CARTOES = "/api/cartoes";
const API_COMPRAS = "/api/compras-cartao";

const listaCartoes = document.getElementById("listaCartoes");
const listaCompras = document.getElementById("listaCompras");
const listaFaturas = document.getElementById("listaFaturas");

const modalCartao = document.getElementById("modalCartao");
const modalCompra = document.getElementById("modalCompra");
const modalPagamento = document.getElementById("modalPagamento");

const formularioPagamento = document.getElementById("formPagamento");
const formularioCartao = document.getElementById("formCartao");
const formularioCompra = document.getElementById("formCompra");

let contasPagamento = [];
let cartoes = [];
let compras = [];
let faturas = [];

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

// MÁSCARA E CONVERSÃO DE VALORES MONETÁRIOS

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

// APLICAR MÁSCARA AOS CAMPOS MONETÁRIOS

const camposMonetarios = ["limite", "compraValor", "valorPagamento"];

camposMonetarios.forEach((id) => {
  const campo = document.getElementById(id);

  campo.addEventListener("input", () => {
    campo.value = formatarEntradaMoeda(campo.value);

    if (id === "compraValor") {
      atualizarPreviaParcela();
    }
  });
});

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
  if (!data) return "-";

  const parte = String(data).slice(0, 10).split("-");

  if (parte.length !== 3) return "-";

  return `${parte[2]}/${parte[1]}/${parte[0]}`;
}

// CALCULAR A PRÓXIMA DATA DE FECHAMENTO OU VENCIMENTO

function calcularProximaData(diaInformado) {
  const dia = Number(diaInformado);

  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    return "-";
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

  const diaFormatado = String(proximaData.getDate()).padStart(2, "0");
  const mesFormatado = String(proximaData.getMonth() + 1).padStart(2, "0");
  const anoFormatado = proximaData.getFullYear();

  return `${diaFormatado}/${mesFormatado}/${anoFormatado}`;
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

// IDENTIDADE VISUAL DOS BANCOS

function obterClasseBanco(banco) {
  const classes = {
    nubank: "banco-nubank",
    itaú: "banco-itau",
    itau: "banco-itau",
    bradesco: "banco-bradesco",
    "banco do brasil": "banco-bb",
    santander: "banco-santander",
    inter: "banco-inter",
    "c6 bank": "banco-c6",
    caixa: "banco-caixa",
    picpay: "banco-picpay",
    "mercado pago": "banco-mercado-pago",
  };

  const nome = String(banco || "")
    .trim()
    .toLowerCase();

  return classes[nome] || "banco-outro";
}

// CARREGAR DADOS DA PÁGINA

async function carregarCartoes() {
  try {
    cartoes = await requisicao(API_CARTOES);

    if (!Array.isArray(cartoes)) {
      throw new Error("Resposta inválida ao carregar cartões.");
    }

    renderizarCartoes();
    atualizarResumo();
    atualizarSelecaoCartoes();
  } catch (erro) {
    listaCartoes.innerHTML = `
      <p class="vazio">${escaparHTML(erro.message)}</p>
    `;
  }
}

async function carregarCompras() {
  try {
    compras = await requisicao(`${API_COMPRAS}/compras`);
    renderizarCompras();
  } catch (erro) {
    listaCompras.innerHTML = `
      <tr><td colspan="6">${escaparHTML(erro.message)}</td></tr>
    `;
  }
}

async function carregarFaturas() {
  try {
    faturas = await requisicao(`${API_COMPRAS}/faturas`);
    renderizarFaturas();
  } catch (erro) {
    listaFaturas.innerHTML = `
      <p class="vazio">${escaparHTML(erro.message)}</p>
    `;
  }
}

async function carregarCategorias() {
  const seletor = document.getElementById("compraCategoria");

  try {
    const resposta = await requisicao("/api/lancamentos/categorias");

    const categorias = Array.isArray(resposta)
      ? resposta
      : resposta.categorias || [];

    seletor.innerHTML = '<option value="">Sem categoria</option>';

    categorias
      .filter((categoria) => categoria.tipo === "despesa")
      .forEach((categoria) => {
        const opcao = document.createElement("option");

        opcao.value = categoria.id_categoria;
        opcao.textContent = categoria.nome;

        seletor.appendChild(opcao);
      });
  } catch (erro) {
    console.error("Não foi possível carregar categorias:", erro);
    seletor.innerHTML = '<option value="">Sem categoria</option>';
  }
}

// CARREGAR CONTAS PARA PAGAMENTO DE FATURAS

async function carregarContasPagamento() {
  const seletor = document.getElementById("contaPagamento");

  try {
    const resposta = await requisicao("/api/contas");

    contasPagamento = Array.isArray(resposta) ? resposta : [];

    const contasAtivas = contasPagamento.filter(
      (conta) => conta.status === "ativa",
    );

    seletor.innerHTML = '<option value="">Selecione uma conta</option>';

    if (contasAtivas.length === 0) {
      seletor.innerHTML =
        '<option value="">Nenhuma conta ativa encontrada</option>';

      atualizarSaldoContaPagamento();
      return;
    }

    contasAtivas.forEach((conta) => {
      const opcao = document.createElement("option");

      opcao.value = conta.id_conta;
      opcao.textContent = `${conta.nome} — Saldo: ${formatarMoeda(conta.saldo_atual)}`;

      seletor.appendChild(opcao);
    });

    atualizarSaldoContaPagamento();
  } catch (erro) {
    console.error("Erro ao carregar contas para pagamento:", erro);

    contasPagamento = [];

    seletor.innerHTML = '<option value="">Erro ao carregar contas</option>';
  }
}

async function carregarPagina() {
  await carregarCartoes();

  await Promise.all([
    carregarCompras(),
    carregarFaturas(),
    carregarCategorias(),
    carregarContasPagamento(),
  ]);
}

// RESUMO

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

  document.getElementById("limiteTotal").textContent = formatarMoeda(total);
  document.getElementById("limiteUtilizado").textContent =
    formatarMoeda(utilizado);
  document.getElementById("limiteDisponivel").textContent =
    formatarMoeda(disponivel);

  document.getElementById("quantidadeCartoes").textContent =
    `${cartoes.length} ${cartoes.length === 1 ? "cartão" : "cartões"}`;
}

// CARTÕES

function renderizarCartoes() {
  if (cartoes.length === 0) {
    listaCartoes.innerHTML = `
      <p class="vazio">Você ainda não possui cartões cadastrados.</p>
    `;
    return;
  }

  listaCartoes.innerHTML = cartoes
    .map((cartao) => {
      const limite = Number(cartao.limite || 0);
      const utilizado = Number(cartao.limite_utilizado || 0);
      const disponivel = Number(cartao.limite_disponivel || 0);

      const percentual =
        limite > 0 ? Math.min((utilizado / limite) * 100, 100) : 0;

      const inativo = cartao.status === "inativo";

      const banco = cartao.banco_emissor || "Outro";
      const classeBanco = obterClasseBanco(banco);

      return `
        <article class="cartao-item ${inativo ? "inativo" : ""}">
          <div class="cartao-visual ${classeBanco}">

            <span class="cartao-banco">
              ${escaparHTML(banco)}
            </span>

            <span class="cartao-nome">
              ${escaparHTML(cartao.nome)}
            </span>

            <span class="digitos">
              •••• ${escaparHTML(cartao.ultimos_quatro_digitos || "----")}
            </span>

            <span class="bandeira">
              ${escaparHTML(cartao.bandeira || "Cartão")}
            </span>

          </div>

          <span class="status-cartao ${inativo ? "inativo" : ""}">
            ${inativo ? "Inativo" : "Ativo"}
          </span>

          <div class="cartao-info">
            <span>Limite total</span>
            <strong>${formatarMoeda(limite)}</strong>
          </div>

          <div class="cartao-info">
            <span>Utilizado</span>
            <strong>${formatarMoeda(utilizado)}</strong>
          </div>

          <div class="progresso-container">
            <div class="progresso-barra" style="width: ${percentual}%"></div>
          </div>

          <div class="cartao-info">
            <span>Disponível</span>
            <strong>${formatarMoeda(disponivel)}</strong>
          </div>

          <div class="cartao-info">
            <span>Próximo fechamento</span>
            <strong>${calcularProximaData(cartao.dia_fechamento)}</strong>
          </div>

          <div class="cartao-info">
            <span>Próximo vencimento</span>
            <strong>${calcularProximaData(cartao.dia_vencimento)}</strong>
          </div>

          <div class="acoes-cartao">
            <button class="btn-editar"
              data-acao="editar"
              data-id="${cartao.id_cartao}">
              Editar
            </button>

            ${
              !inativo
                ? `
                  <button class="btn-desativar"
                    data-acao="desativar"
                    data-id="${cartao.id_cartao}">
                    Desativar
                  </button>
                `
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");
}

function atualizarSelecaoCartoes() {
  const seletor = document.getElementById("compraCartao");

  const valorAnterior = seletor.value;

  const ativos = cartoes.filter((cartao) => cartao.status === "ativo");

  seletor.innerHTML = '<option value="">Selecione um cartão</option>';

  ativos.forEach((cartao) => {
    const opcao = document.createElement("option");

    opcao.value = cartao.id_cartao;
    opcao.textContent = `${cartao.nome} - ${cartao.banco_emissor || "Banco não informado"} - ${cartao.bandeira || "Cartão"}`;

    seletor.appendChild(opcao);
  });

  if (ativos.some((cartao) => String(cartao.id_cartao) === valorAnterior)) {
    seletor.value = valorAnterior;
  }
}

// COMPRAS

function renderizarCompras() {
  if (compras.length === 0) {
    listaCompras.innerHTML = `
      <tr>
        <td colspan="6">Nenhuma compra cadastrada.</td>
      </tr>
    `;
    return;
  }

  listaCompras.innerHTML = compras
    .map(
      (compra) => `
        <tr>
          <td>${escaparHTML(compra.descricao)}</td>
          <td>${escaparHTML(compra.nome_cartao)}</td>
          <td>${escaparHTML(compra.nome_categoria || "Sem categoria")}</td>
          <td>${formatarData(compra.data_compra)}</td>
          <td>${compra.quantidade_parcelas}x</td>
          <td><strong>${formatarMoeda(compra.valor_total)}</strong></td>
        </tr>
      `,
    )
    .join("");
}

function abrirModalCompra() {
  formularioCompra.reset();

  document.getElementById("compraData").value = dataLocalHoje();
  document.getElementById("mensagemCompra").textContent = "";
  document.getElementById("mensagemCompra").className = "mensagem";

  atualizarPreviaParcela();

  if (cartoes.filter((c) => c.status === "ativo").length === 0) {
    alert("Cadastre um cartão ativo antes de registrar uma compra.");
    return;
  }

  modalCompra.classList.add("aberto");
}

function fecharModalCompra() {
  modalCompra.classList.remove("aberto");
}

function atualizarPreviaParcela() {
  const valor = converterMoedaParaNumero(
    document.getElementById("compraValor").value,
  );

  const parcelas = Number(document.getElementById("compraParcelas").value);
  const previa = document.getElementById("previaParcela");

  if (!Number.isFinite(valor) || valor <= 0 || parcelas < 1) {
    previa.textContent = "Preencha o valor para visualizar as parcelas.";
    return;
  }

  const valorCentavos = Math.round(valor * 100);
  const parcelaBase = Math.floor(valorCentavos / parcelas);
  const resto = valorCentavos % parcelas;

  const primeiraParcela = (parcelaBase + (resto > 0 ? 1 : 0)) / 100;

  previa.textContent =
    `${parcelas}x de aproximadamente ${formatarMoeda(primeiraParcela)}. ` +
    `O valor será distribuído automaticamente nas faturas.`;
}

document
  .getElementById("btnNovaCompra")
  .addEventListener("click", abrirModalCompra);

document
  .getElementById("btnFecharCompra")
  .addEventListener("click", fecharModalCompra);

document
  .getElementById("btnCancelarCompra")
  .addEventListener("click", fecharModalCompra);

modalCompra.addEventListener("click", (evento) => {
  if (evento.target === modalCompra) fecharModalCompra();
});

document
  .getElementById("compraParcelas")
  .addEventListener("change", atualizarPreviaParcela);

formularioCompra.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const botao = document.getElementById("btnSalvarCompra");
  const mensagem = document.getElementById("mensagemCompra");

  const valorTotal = converterMoedaParaNumero(
    document.getElementById("compraValor").value,
  );

  if (!Number.isFinite(valorTotal) || valorTotal <= 0) {
    mensagem.textContent = "Informe um valor de compra válido.";
    mensagem.className = "mensagem erro";
    return;
  }

  const dados = {
    id_cartao: Number(document.getElementById("compraCartao").value),
    id_categoria: document.getElementById("compraCategoria").value || null,
    descricao: document.getElementById("compraDescricao").value.trim(),
    valor_total: valorTotal,
    quantidade_parcelas: Number(
      document.getElementById("compraParcelas").value,
    ),
    data_compra: document.getElementById("compraData").value,
  };

  try {
    botao.disabled = true;
    botao.textContent = "Registrando...";

    await requisicao(`${API_COMPRAS}/compras`, {
      method: "POST",
      body: JSON.stringify(dados),
    });

    mensagem.textContent = "Compra registrada com sucesso!";
    mensagem.className = "mensagem sucesso";

    await Promise.all([
      carregarCartoes(),
      carregarCompras(),
      carregarFaturas(),
    ]);

    setTimeout(fecharModalCompra, 700);
  } catch (erro) {
    mensagem.textContent = erro.message;
    mensagem.className = "mensagem erro";
  } finally {
    botao.disabled = false;
    botao.textContent = "Registrar compra";
  }
});

// PAGAMENTO DE FATURAS

function atualizarSaldoContaPagamento() {
  const idConta = Number(document.getElementById("contaPagamento").value);

  const conta = contasPagamento.find(
    (item) => Number(item.id_conta) === idConta,
  );

  const texto = document.getElementById("saldoContaPagamento");

  if (!conta) {
    texto.textContent = "Selecione uma conta para visualizar o saldo.";
    return;
  }

  texto.textContent = `Saldo disponível: ${formatarMoeda(conta.saldo_atual)}`;
}

function abrirModalPagamento(fatura) {
  const contasAtivas = contasPagamento.filter(
    (conta) => conta.status === "ativa",
  );

  if (contasAtivas.length === 0) {
    alert("Você precisa ter uma conta bancária ativa para pagar a fatura.");
    return;
  }

  formularioPagamento.reset();

  document.getElementById("idFaturaPagamento").value = fatura.id_fatura;

  document.getElementById("nomeFaturaPagamento").value =
    `${fatura.nome_cartao} — Em aberto: ${formatarMoeda(fatura.valor_pendente)}`;

  document.getElementById("dataPagamento").value = dataLocalHoje();

  document.getElementById("valorPagamento").value = "";

  document.getElementById("mensagemPagamento").textContent = "";
  document.getElementById("mensagemPagamento").className = "mensagem";

  document.getElementById("saldoContaPagamento").textContent =
    "Selecione uma conta para visualizar o saldo.";

  modalPagamento.classList.add("aberto");
}

function fecharModalPagamento() {
  modalPagamento.classList.remove("aberto");
}

document
  .getElementById("contaPagamento")
  .addEventListener("change", atualizarSaldoContaPagamento);

document
  .getElementById("btnFecharPagamento")
  .addEventListener("click", fecharModalPagamento);

document
  .getElementById("btnCancelarPagamento")
  .addEventListener("click", fecharModalPagamento);

modalPagamento.addEventListener("click", (evento) => {
  if (evento.target === modalPagamento) {
    fecharModalPagamento();
  }
});

formularioPagamento.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const botao = document.getElementById("btnSalvarPagamento");
  const mensagem = document.getElementById("mensagemPagamento");

  const idFatura = Number(document.getElementById("idFaturaPagamento").value);

  const idConta = Number(document.getElementById("contaPagamento").value);

  const valorPago = converterMoedaParaNumero(
    document.getElementById("valorPagamento").value,
  );

  const conta = contasPagamento.find(
    (item) => Number(item.id_conta) === idConta,
  );

  const fatura = faturas.find((item) => Number(item.id_fatura) === idFatura);

  if (!conta || !fatura) {
    mensagem.textContent = "Não foi possível identificar a conta ou a fatura.";
    mensagem.className = "mensagem erro";
    return;
  }

  if (!Number.isFinite(valorPago) || valorPago <= 0) {
    mensagem.textContent = "Informe um valor de pagamento válido.";
    mensagem.className = "mensagem erro";
    return;
  }

  if (valorPago > Number(conta.saldo_atual)) {
    mensagem.textContent = "O valor informado é maior que o saldo da conta.";
    mensagem.className = "mensagem erro";
    return;
  }

  if (valorPago > Number(fatura.valor_pendente)) {
    mensagem.textContent =
      "O pagamento não pode ser maior que o valor pendente.";
    mensagem.className = "mensagem erro";
    return;
  }

  const dados = {
    id_conta: idConta,
    valor_pago: valorPago,
    data_pagamento: document.getElementById("dataPagamento").value,
    descricao: document.getElementById("descricaoPagamento").value.trim(),
  };

  try {
    botao.disabled = true;
    botao.textContent = "Processando...";

    await requisicao(`${API_COMPRAS}/faturas/${idFatura}/pagamentos`, {
      method: "POST",
      body: JSON.stringify(dados),
    });

    mensagem.textContent = "Pagamento registrado com sucesso!";
    mensagem.className = "mensagem sucesso";

    await Promise.all([
      carregarCartoes(),
      carregarFaturas(),
      carregarContasPagamento(),
    ]);

    setTimeout(fecharModalPagamento, 900);
  } catch (erro) {
    mensagem.textContent = erro.message;
    mensagem.className = "mensagem erro";
  } finally {
    botao.disabled = false;
    botao.textContent = "Confirmar pagamento";
  }
});

// FATURAS

function renderizarFaturas() {
  if (faturas.length === 0) {
    listaFaturas.innerHTML = `
      <p class="vazio">Nenhuma fatura encontrada. Registre uma compra para começar.</p>
    `;
    return;
  }

  listaFaturas.innerHTML = faturas
    .map((fatura) => {
      const status = String(fatura.status || "").toLowerCase();

      return `
        <article class="fatura-card">
          <h3>${escaparHTML(fatura.nome_cartao)}</h3>

          <p class="fatura-referencia">
            Referência: ${formatarData(fatura.mes_referencia)}
          </p>

          <div class="fatura-linha">
            <span>Valor total</span>
            <strong>${formatarMoeda(fatura.valor_total)}</strong>
          </div>

          <div class="fatura-linha">
            <span>Valor pago</span>
            <strong>${formatarMoeda(fatura.valor_pago)}</strong>
          </div>

          <div class="fatura-linha">
            <span>Em aberto</span>
            <strong>${formatarMoeda(fatura.valor_pendente)}</strong>
          </div>

          <div class="fatura-linha">
            <span>Fechamento</span>
            <strong>${formatarData(fatura.data_fechamento)}</strong>
          </div>

          <div class="fatura-linha">
            <span>Vencimento</span>
            <strong>${formatarData(fatura.data_vencimento)}</strong>
          </div>

          <span class="fatura-status ${escaparHTML(status)}">
            ${escaparHTML(status.toUpperCase())}
          </span>

          ${
            Number(fatura.valor_pendente) > 0 &&
            status !== "paga" &&
            status !== "cancelada"
              ? `
                <button
                  type="button"
                  class="btn-pagar-fatura"
                  data-acao="pagar-fatura"
                  data-id="${fatura.id_fatura}">
                  Pagar fatura
                </button>
              `
              : ""
          }
        </article>
      `;
    })
    .join("");
}

listaFaturas.addEventListener("click", (evento) => {
  const botao = evento.target.closest('button[data-acao="pagar-fatura"]');

  if (!botao) return;

  const id = Number(botao.dataset.id);

  const fatura = faturas.find((item) => Number(item.id_fatura) === id);

  if (fatura) {
    abrirModalPagamento(fatura);
  }
});

// CADASTRO E EDIÇÃO DE CARTÕES

function abrirModalCartao(cartao = null) {
  formularioCartao.reset();

  document.getElementById("mensagemFormulario").textContent = "";
  document.getElementById("mensagemFormulario").className = "mensagem";

  document.getElementById("tituloModal").textContent = cartao
    ? "Editar cartão"
    : "Novo cartão";

  document.getElementById("idCartao").value = cartao ? cartao.id_cartao : "";

  if (cartao) {
    document.getElementById("nome").value = cartao.nome || "";

    document.getElementById("bancoEmissor").value = cartao.banco_emissor || "";

    document.getElementById("bandeira").value = cartao.bandeira || "";

    document.getElementById("ultimosDigitos").value =
      cartao.ultimos_quatro_digitos || "";

    document.getElementById("limite").value = formatarValorExistente(
      cartao.limite,
    );

    document.getElementById("diaFechamento").value = cartao.dia_fechamento;
    document.getElementById("diaVencimento").value = cartao.dia_vencimento;
  }

  modalCartao.classList.add("aberto");
}

function fecharModalCartao() {
  modalCartao.classList.remove("aberto");
}

document.getElementById("btnNovoCartao").addEventListener("click", () => {
  abrirModalCartao();
});

document
  .getElementById("btnFecharModal")
  .addEventListener("click", fecharModalCartao);

document
  .getElementById("btnCancelar")
  .addEventListener("click", fecharModalCartao);

modalCartao.addEventListener("click", (evento) => {
  if (evento.target === modalCartao) fecharModalCartao();
});

formularioCartao.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const id = document.getElementById("idCartao").value;
  const mensagem = document.getElementById("mensagemFormulario");
  const botao = document.getElementById("btnSalvar");

  const limite = converterMoedaParaNumero(
    document.getElementById("limite").value,
  );

  if (!Number.isFinite(limite) || limite <= 0) {
    mensagem.textContent = "Informe um limite de cartão válido.";
    mensagem.className = "mensagem erro";
    return;
  }

  const dados = {
    nome: document.getElementById("nome").value.trim(),

    banco_emissor: document.getElementById("bancoEmissor").value,

    bandeira: document.getElementById("bandeira").value,

    ultimos_quatro_digitos: document
      .getElementById("ultimosDigitos")
      .value.trim(),

    limite: limite,

    dia_fechamento: Number(document.getElementById("diaFechamento").value),

    dia_vencimento: Number(document.getElementById("diaVencimento").value),
  };

  try {
    botao.disabled = true;
    botao.textContent = "Salvando...";

    if (id) {
      await requisicao(`${API_CARTOES}/${id}`, {
        method: "PUT",
        body: JSON.stringify(dados),
      });
    } else {
      await requisicao(API_CARTOES, {
        method: "POST",
        body: JSON.stringify(dados),
      });
    }

    mensagem.textContent = "Cartão salvo com sucesso!";
    mensagem.className = "mensagem sucesso";

    await carregarCartoes();

    setTimeout(fecharModalCartao, 600);
  } catch (erro) {
    mensagem.textContent = erro.message;
    mensagem.className = "mensagem erro";
  } finally {
    botao.disabled = false;
    botao.textContent = "Salvar cartão";
  }
});

// AÇÕES DOS CARTÕES

listaCartoes.addEventListener("click", async (evento) => {
  const botao = evento.target.closest("button[data-acao]");

  if (!botao) return;

  const id = Number(botao.dataset.id);
  const cartao = cartoes.find((item) => Number(item.id_cartao) === id);

  if (!cartao) return;

  if (botao.dataset.acao === "editar") {
    abrirModalCartao(cartao);
    return;
  }

  if (botao.dataset.acao === "desativar") {
    const confirmar = confirm(
      `Deseja realmente desativar o cartão "${cartao.nome}"?`,
    );

    if (!confirmar) return;

    try {
      await requisicao(`${API_CARTOES}/${id}/desativar`, {
        method: "PATCH",
      });

      alert("Cartão desativado com sucesso!");
      await carregarCartoes();
    } catch (erro) {
      alert(erro.message);
    }
  }
});

// SAÍDA SEGURA DO SISTEMA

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
  if (evento.key === "Escape" && !modalSaida.classList.contains("oculto")) {
    fecharModalSaida();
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

// INICIALIZAÇÃO

carregarPagina();
