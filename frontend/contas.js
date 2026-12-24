const listaContas = document.getElementById("listaContas");
const modalConta = document.getElementById("modalConta");
const formConta = document.getElementById("formConta");
const mensagemConta = document.getElementById("mensagemConta");
const campoSaldoInicial = document.getElementById("saldoInicial");

const modalSaida = document.getElementById("modalSaida");
const btnCancelarSaida = document.getElementById("btnCancelarSaida");
const btnConfirmarSaida = document.getElementById("btnConfirmarSaida");

let contas = [];
let contaEditando = null;

const dinheiro = (valor) => {
  return Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
};

// MÁSCARA MONETÁRIA

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) {
    return "";
  }

  return dinheiro(Number(digitos) / 100);
}

// CONVERTER VALOR FORMATADO PARA NÚMERO

function converterMoedaParaNumero(valor) {
  const digitos = String(valor).replace(/\D/g, "");

  if (!digitos) {
    return 0;
  }

  return Number(digitos) / 100;
}

// FORMATAR VALOR EXISTENTE

function formatarValorExistente(valor) {
  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    return "";
  }

  const centavos = Math.round(numero * 100);

  return formatarEntradaMoeda(String(centavos));
}

// APLICAR MÁSCARA AO DIGITAR

campoSaldoInicial.addEventListener("input", (event) => {
  event.target.value = formatarEntradaMoeda(event.target.value);
});

const tipos = {
  corrente: "Conta corrente",
  poupanca: "Poupança",
  dinheiro: "Dinheiro em espécie",
  investimento: "Conta de investimento",
  outro: "Outro",
};

const icones = {
  corrente: "🏦",
  poupanca: "🐖",
  dinheiro: "💵",
  investimento: "📈",
  outro: "💳",
};

// REQUISIÇÕES À API

async function requisicao(url, opcoes = {}) {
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
    throw new Error(dados.erro || "Ocorreu um erro.");
  }

  return dados;
}

// CARREGAR USUÁRIO

async function carregarUsuario() {
  const resposta = await requisicao("/api/auth/me");

  const usuario = resposta.usuario;

  document.getElementById("nomeUsuario").textContent = usuario.nome;

  document.getElementById("avatarUsuario").textContent = usuario.nome
    .charAt(0)
    .toUpperCase();
}

// LISTAR CONTAS

async function carregarContas() {
  try {
    contas = await requisicao("/api/contas");

    renderizarContas();
  } catch (erro) {
    listaContas.textContent = erro.message;
  }
}

// MOSTRAR CONTAS

function renderizarContas() {
  listaContas.replaceChildren();

  const ativas = contas.filter((conta) => conta.status === "ativa");

  const saldoGeral = ativas.reduce(
    (total, conta) => total + Number(conta.saldo_atual),
    0,
  );

  document.getElementById("saldoGeral").textContent = dinheiro(saldoGeral);

  document.getElementById("quantidadeContas").textContent = ativas.length;

  if (contas.length === 0) {
    const aviso = document.createElement("p");
    aviso.textContent = "Você ainda não possui contas cadastradas.";
    listaContas.appendChild(aviso);
    return;
  }

  contas.forEach((conta) => {
    const card = document.createElement("article");

    card.className = "conta-card";

    if (conta.status === "inativa") {
      card.classList.add("inativa");
    }

    const topo = document.createElement("div");
    topo.className = "conta-topo";

    const icone = document.createElement("div");
    icone.className = "conta-icone";
    icone.textContent = icones[conta.tipo] || "💳";

    const status = document.createElement("span");
    status.className = "status-conta";

    if (conta.status === "inativa") {
      status.classList.add("inativa");
      status.textContent = "Inativa";
    } else {
      status.textContent = "Ativa";
    }

    topo.append(icone, status);

    const tipo = document.createElement("p");
    tipo.className = "conta-tipo";
    tipo.textContent = tipos[conta.tipo] || conta.tipo;

    const nome = document.createElement("h3");
    nome.textContent = conta.nome;

    const instituicao = document.createElement("p");
    instituicao.className = "conta-instituicao";
    instituicao.textContent = conta.instituicao || "Sem instituição";

    const saldo = document.createElement("div");
    saldo.className = "conta-saldo";

    const legenda = document.createElement("span");
    legenda.textContent = "Saldo atual";

    const valor = document.createElement("h2");
    valor.textContent = dinheiro(conta.saldo_atual);

    saldo.append(legenda, valor);

    card.append(topo, tipo, nome, instituicao, saldo);

    if (conta.status === "ativa") {
      const acoes = document.createElement("div");
      acoes.className = "conta-acoes";

      const editar = document.createElement("button");
      editar.textContent = "Editar";

      editar.addEventListener("click", () => {
        abrirEdicao(conta.id_conta);
      });

      const desativar = document.createElement("button");
      desativar.textContent = "Desativar";
      desativar.className = "desativar";

      desativar.addEventListener("click", () => {
        desativarConta(conta.id_conta);
      });

      acoes.append(editar, desativar);
      card.appendChild(acoes);
    }

    listaContas.appendChild(card);
  });
}

// ABRIR MODAL DE CADASTRO

document.getElementById("btnNovaConta").addEventListener("click", () => {
  contaEditando = null;

  formConta.reset();

  document.getElementById("tituloModal").textContent = "Cadastrar conta";

  campoSaldoInicial.disabled = false;

  document.getElementById("avisoModal").textContent =
    "Informe o saldo que você possui nessa conta.";

  mensagemConta.textContent = "";
  mensagemConta.className = "";

  modalConta.classList.remove("oculto");
});

// ABRIR MODAL DE EDIÇÃO

function abrirEdicao(id) {
  const conta = contas.find((item) => item.id_conta === id);

  if (!conta) return;

  contaEditando = id;

  document.getElementById("tituloModal").textContent = "Editar conta";

  document.getElementById("nomeConta").value = conta.nome;

  document.getElementById("tipoConta").value = conta.tipo;

  document.getElementById("instituicao").value = conta.instituicao || "";

  // O saldo inicial não deve ser alterado pela edição.
  campoSaldoInicial.value = formatarValorExistente(conta.saldo_inicial);

  campoSaldoInicial.disabled = true;

  document.getElementById("avisoModal").textContent =
    "O saldo inicial não pode ser alterado por esta tela.";

  mensagemConta.textContent = "";
  mensagemConta.className = "";

  modalConta.classList.remove("oculto");
}

// FECHAR MODAL DE CADASTRO

function fecharModal() {
  modalConta.classList.add("oculto");
  formConta.reset();
  campoSaldoInicial.disabled = false;
  contaEditando = null;
}

document
  .getElementById("btnFecharModal")
  .addEventListener("click", fecharModal);

// SALVAR CONTA

formConta.addEventListener("submit", async (event) => {
  event.preventDefault();

  const dados = {
    nome: document.getElementById("nomeConta").value,
    tipo: document.getElementById("tipoConta").value,
    instituicao: document.getElementById("instituicao").value,
  };

  if (!contaEditando) {
    const saldoNumerico = converterMoedaParaNumero(campoSaldoInicial.value);

    if (!Number.isFinite(saldoNumerico) || saldoNumerico < 0) {
      mensagemConta.className = "erro";
      mensagemConta.textContent = "Informe um saldo inicial válido.";
      return;
    }

    dados.saldo_inicial = saldoNumerico;
  }

  try {
    let resultado;

    if (contaEditando) {
      resultado = await requisicao(`/api/contas/${contaEditando}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(dados),
      });
    } else {
      resultado = await requisicao("/api/contas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(dados),
      });
    }

    mensagemConta.className = "";
    mensagemConta.textContent = resultado.mensagem;

    await carregarContas();

    setTimeout(fecharModal, 700);
  } catch (erro) {
    mensagemConta.className = "erro";
    mensagemConta.textContent = erro.message;
  }
});

// DESATIVAR CONTA

async function desativarConta(id) {
  const confirmar = confirm(
    "Deseja realmente desativar esta conta? O histórico será preservado.",
  );

  if (!confirmar) return;

  try {
    const resultado = await requisicao(`/api/contas/${id}/desativar`, {
      method: "PATCH",
    });

    alert(resultado.mensagem);

    await carregarContas();
  } catch (erro) {
    alert(erro.message);
  }
}

// SAIR DA CONTA COM CONFIRMAÇÃO

// Abrir confirmação

document.getElementById("btnSair").addEventListener("click", () => {
  modalSaida.classList.remove("oculto");
});

// Cancelar saída

btnCancelarSaida.addEventListener("click", () => {
  modalSaida.classList.add("oculto");
});

// Fechar clicando fora da caixa

modalSaida.addEventListener("click", (event) => {
  if (event.target === modalSaida) {
    modalSaida.classList.add("oculto");
  }
});

// Fechar pressionando ESC

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    modalSaida.classList.add("oculto");
  }
});

// Confirmar saída

btnConfirmarSaida.addEventListener("click", async () => {
  btnConfirmarSaida.disabled = true;
  btnConfirmarSaida.textContent = "Saindo...";

  try {
    await requisicao("/api/auth/logout", {
      method: "POST",
    });

    window.location.replace("/");
  } catch (erro) {
    alert(erro.message);

    btnConfirmarSaida.disabled = false;
    btnConfirmarSaida.textContent = "Sim, sair";
  }
});

// INICIAR

async function iniciarPagina() {
  try {
    await carregarUsuario();
    await carregarContas();
  } catch (erro) {
    console.error(erro);

    if (erro.message !== "Sessão encerrada.") {
      alert("Não foi possível carregar a página.");
    }
  }
}

iniciarPagina();
