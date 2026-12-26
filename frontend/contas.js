/* =========================================================
   Leon — Minhas contas
   Usa MF.requisicao, MF.moedaBRL, MF.estados e MF.dialogos.
   Sem alert()/confirm(): validação inline e diálogos acessíveis.
   ========================================================= */

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';

const listaContas = document.getElementById("listaContas");
const estadoContas = document.getElementById("estadoContas");
const statusPagina = document.getElementById("statusPagina");
const alertaPagina = document.getElementById("alertaPagina");
const saldoGeral = document.getElementById("saldoGeral");
const quantidadeContas = document.getElementById("quantidadeContas");

const modalConta = document.getElementById("modalConta");
const formConta = document.getElementById("formConta");
const btnNovaConta = document.getElementById("btnNovaConta");
const tituloModal = document.getElementById("tituloModal");
const btnSalvarConta = document.getElementById("btnSalvarConta");
const btnFecharModal = document.getElementById("btnFecharModal");
const btnCancelarConta = document.getElementById("btnCancelarConta");
const avisoModal = document.getElementById("avisoModal");
const erroFormConta = document.getElementById("erroFormConta");

const campoNome = document.getElementById("nomeConta");
const campoTipo = document.getElementById("tipoConta");
const campoInstituicao = document.getElementById("instituicao");
const campoSaldoInicial = document.getElementById("saldoInicial");

const erroNome = document.getElementById("erroNomeConta");
const erroTipo = document.getElementById("erroTipoConta");
const erroSaldo = document.getElementById("erroSaldoInicial");

const modalSair = document.getElementById("modalSair");
const btnSair = document.getElementById("btnSair");
const btnCancelarSaida = document.getElementById("btnCancelarSaida");
const btnConfirmarSaida = document.getElementById("btnConfirmarSaida");
const erroSair = document.getElementById("erroSair");

const TIPOS = {
  corrente: "Conta corrente",
  poupanca: "Poupança",
  dinheiro: "Dinheiro em espécie",
  investimento: "Conta de investimento",
  outro: "Outro",
};

let contas = [];
let contaEditando = null;
let carregandoContas = false;

// MÁSCARA MONETÁRIA

function formatarEntradaMoeda(valor) {
  const digitos = String(valor).replace(/\D/g, "").slice(0, 14);

  if (!digitos) {
    return "";
  }

  return MF.moedaBRL(Number(digitos) / 100);
}

function formatarValorExistente(valor) {
  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    return "";
  }

  const centavos = Math.round(numero * 100);

  return formatarEntradaMoeda(String(centavos));
}

campoSaldoInicial.addEventListener("input", (evento) => {
  evento.target.value = formatarEntradaMoeda(evento.target.value);
  limparErroCampo(campoSaldoInicial, erroSaldo);
});

// FEEDBACK DA PÁGINA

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

// VALIDAÇÃO INLINE

function definirErroCampo(campo, elementoErro, mensagem) {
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

function limparErrosConta() {
  limparErroCampo(campoNome, erroNome);
  limparErroCampo(campoTipo, erroTipo);
  limparErroCampo(campoSaldoInicial, erroSaldo);

  if (erroFormConta) {
    erroFormConta.textContent = "";
    erroFormConta.hidden = true;
  }
}

function limparFormularioConta() {
  formConta.reset();
  limparErrosConta();
  campoSaldoInicial.disabled = false;
  contaEditando = null;
}

// LISTAR CONTAS

function mostrarCarregandoContas() {
  limparAlerta();

  if (estadoContas) {
    estadoContas.hidden = true;
    estadoContas.replaceChildren();
  }

  if (listaContas) {
    listaContas.hidden = false;
    listaContas.setAttribute("aria-busy", "true");
    listaContas.innerHTML = MF.skeleton({
      linhas: 3,
      rotulo: "Carregando contas",
    });
  }

  if (saldoGeral) {
    saldoGeral.innerHTML = SKELETON_INLINE;
    saldoGeral.setAttribute("aria-busy", "true");
  }

  if (quantidadeContas) {
    quantidadeContas.innerHTML = SKELETON_INLINE;
    quantidadeContas.setAttribute("aria-busy", "true");
  }
}

function mostrarErroContas() {
  if (listaContas) {
    listaContas.hidden = true;
    listaContas.removeAttribute("aria-busy");
  }

  if (saldoGeral) {
    saldoGeral.textContent = "—";
    saldoGeral.removeAttribute("aria-busy");
  }

  if (quantidadeContas) {
    quantidadeContas.textContent = "—";
    quantidadeContas.removeAttribute("aria-busy");
  }

  if (!estadoContas) {
    return;
  }

  estadoContas.hidden = false;
  estadoContas.innerHTML = MF.estadoErro({
    titulo: "Não consegui carregar suas contas agora.",
    descricao: "Verifique sua conexão — seus dados continuam em segurança.",
    aoTentarNovamente: carregarContas,
  });
}

function criarCartaoConta(conta) {
  const inativa = conta.status === "inativa";
  const cartao = document.createElement("article");
  cartao.className = "conta-card";
  if (inativa) {
    cartao.classList.add("inativa");
  }

  const topo = document.createElement("div");
  topo.className = "conta-topo";

  const icone = document.createElement("span");
  icone.className = "conta-icone";
  icone.setAttribute("aria-hidden", "true");

  const status = document.createElement("span");
  status.className = inativa ? "badge badge-neutro" : "badge badge-sucesso";
  status.textContent = inativa ? "Inativa" : "Ativa";

  topo.append(icone, status);

  const tipo = document.createElement("p");
  tipo.className = "conta-tipo";
  tipo.textContent = TIPOS[conta.tipo] || conta.tipo || "Conta";

  const nome = document.createElement("h3");
  nome.textContent = conta.nome || "Conta";

  const instituicao = document.createElement("p");
  instituicao.className = "conta-instituicao";
  instituicao.textContent = conta.instituicao || "Sem instituição";

  const saldo = document.createElement("div");
  saldo.className = "conta-saldo";

  const legenda = document.createElement("span");
  legenda.textContent = "Saldo atual";

  const valor = document.createElement("strong");
  valor.textContent = MF.moedaBRL(conta.saldo_atual);

  saldo.append(legenda, valor);

  cartao.append(topo, tipo, nome, instituicao, saldo);

  if (!inativa) {
    const acoes = document.createElement("div");
    acoes.className = "conta-acoes";

    const editar = document.createElement("button");
    editar.type = "button";
    editar.className = "btn btn-secundario btn-pequeno";
    editar.textContent = "Editar";
    editar.addEventListener("click", () => abrirEdicao(conta.id_conta));

    const desativar = document.createElement("button");
    desativar.type = "button";
    desativar.className =
      "btn btn-secundario btn-pequeno conta-btn-desativar";
    desativar.textContent = "Desativar";
    desativar.addEventListener("click", () =>
      desativarConta(conta.id_conta),
    );

    acoes.append(editar, desativar);
    cartao.appendChild(acoes);
  }

  return cartao;
}

function renderizarContas() {
  const ativas = contas.filter((conta) => conta.status === "ativa");
  const saldoTotal = ativas.reduce(
    (total, conta) => total + Number(conta.saldo_atual || 0),
    0,
  );

  if (saldoGeral) {
    saldoGeral.textContent = MF.moedaBRL(saldoTotal);
    saldoGeral.removeAttribute("aria-busy");
  }

  if (quantidadeContas) {
    quantidadeContas.textContent = String(ativas.length);
    quantidadeContas.removeAttribute("aria-busy");
  }

  if (listaContas) {
    listaContas.replaceChildren();
    listaContas.removeAttribute("aria-busy");
  }

  if (!listaContas || !estadoContas) {
    return;
  }

  if (contas.length === 0) {
    listaContas.hidden = true;
    estadoContas.hidden = false;
    estadoContas.innerHTML = MF.estadoVazio({
      titulo: "Nenhuma conta por aqui ainda.",
      descricao:
        "Cadastre sua primeira conta e eu mostro como seus saldos ficam.",
      acao: {
        rotulo: "Cadastrar conta",
        aoClicar: () => abrirNovaConta(),
      },
    });
    return;
  }

  estadoContas.hidden = true;
  estadoContas.replaceChildren();
  listaContas.hidden = false;

  contas.forEach((conta) => {
    listaContas.appendChild(criarCartaoConta(conta));
  });
}

async function carregarContas() {
  if (carregandoContas) {
    return;
  }

  carregandoContas = true;
  mostrarCarregandoContas();

  try {
    const dados = await MF.requisicao("/api/contas");
    contas = Array.isArray(dados) ? dados : [];
    renderizarContas();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroContas();
  } finally {
    carregandoContas = false;
  }
}

// DIÁLOGO DE CADASTRO E EDIÇÃO

function abrirNovaConta() {
  limparAlerta();
  contaEditando = null;
  formConta.reset();
  limparErrosConta();

  tituloModal.textContent = "Cadastrar conta";
  campoSaldoInicial.disabled = false;
  avisoModal.textContent =
    "Informe o saldo que você possui atualmente nessa conta.";

  MF.abrirDialogo(modalConta, { focoInicial: "#nomeConta" });
}

function abrirEdicao(id) {
  const conta = contas.find(
    (item) => Number(item.id_conta) === Number(id),
  );

  if (!conta) {
    return;
  }

  limparAlerta();
  contaEditando = id;
  formConta.reset();
  limparErrosConta();

  tituloModal.textContent = "Editar conta";
  campoNome.value = conta.nome || "";
  campoTipo.value = conta.tipo || "";
  campoInstituicao.value = conta.instituicao || "";

  // O saldo inicial não pode ser alterado pela edição.
  campoSaldoInicial.value = formatarValorExistente(conta.saldo_inicial);
  campoSaldoInicial.disabled = true;
  avisoModal.textContent =
    "O saldo inicial não pode ser alterado por esta tela.";

  MF.abrirDialogo(modalConta, { focoInicial: "#nomeConta" });
}

function fecharModalConta() {
  MF.fecharDialogo(modalConta);
}

btnNovaConta.addEventListener("click", abrirNovaConta);
btnFecharModal.addEventListener("click", fecharModalConta);
btnCancelarConta.addEventListener("click", fecharModalConta);

modalConta.addEventListener("click", (evento) => {
  if (evento.target === modalConta) {
    fecharModalConta();
  }
});

modalConta.addEventListener("close", () => {
  limparFormularioConta();
});

campoNome.addEventListener("input", () =>
  limparErroCampo(campoNome, erroNome),
);
campoTipo.addEventListener("change", () =>
  limparErroCampo(campoTipo, erroTipo),
);

// SALVAR CONTA

formConta.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  limparErrosConta();

  const dados = {
    nome: campoNome.value.trim(),
    tipo: campoTipo.value,
    instituicao: campoInstituicao.value.trim(),
  };

  let primeiroInvalido = null;

  if (!dados.nome) {
    definirErroCampo(
      campoNome,
      erroNome,
      "Dê um nome para a conta para reconhecê-la depois.",
    );
    primeiroInvalido = primeiroInvalido || campoNome;
  }

  if (!TIPOS[dados.tipo]) {
    definirErroCampo(campoTipo, erroTipo, "Selecione o tipo da conta.");
    primeiroInvalido = primeiroInvalido || campoTipo;
  }

  if (!contaEditando) {
    const saldoTexto = campoSaldoInicial.value.trim();
    const saldoNumerico = MF.numeroMonetario(saldoTexto);

    if (!saldoTexto) {
      definirErroCampo(
        campoSaldoInicial,
        erroSaldo,
        "Informe o saldo inicial (pode ser R$ 0,00).",
      );
      primeiroInvalido = primeiroInvalido || campoSaldoInicial;
    } else if (!Number.isFinite(saldoNumerico) || saldoNumerico < 0) {
      definirErroCampo(
        campoSaldoInicial,
        erroSaldo,
        "Informe um saldo inicial válido.",
      );
      primeiroInvalido = primeiroInvalido || campoSaldoInicial;
    } else {
      dados.saldo_inicial = saldoNumerico;
    }
  }

  if (primeiroInvalido) {
    primeiroInvalido.focus();
    return;
  }

  btnSalvarConta.disabled = true;
  btnSalvarConta.setAttribute("aria-busy", "true");

  try {
    const resultado = await MF.requisicao(
      contaEditando ? `/api/contas/${contaEditando}` : "/api/contas",
      {
        method: contaEditando ? "PUT" : "POST",
        body: dados,
      },
    );

    const mensagem =
      resultado && resultado.mensagem
        ? resultado.mensagem
        : contaEditando
          ? "Conta atualizada."
          : "Conta cadastrada.";

    fecharModalConta();
    mostrarStatus(mensagem);
    await carregarContas();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    const mensagem =
      erro && erro.status && erro.status < 500 && erro.message
        ? erro.message
        : "Não consegui salvar sua conta agora. Seus dados continuam aqui — tente novamente.";

    erroFormConta.textContent = mensagem;
    erroFormConta.hidden = false;
  } finally {
    btnSalvarConta.disabled = false;
    btnSalvarConta.removeAttribute("aria-busy");
  }
});

// DESATIVAR CONTA

async function desativarConta(id) {
  limparAlerta();

  const confirmado = await MF.confirmarAcao({
    titulo: "Desativar esta conta?",
    descricao:
      "O histórico será preservado e a conta deixa de contar no saldo total.",
    rotuloConfirmar: "Sim, desativar",
    rotuloCancelar: "Cancelar",
  });

  if (!confirmado) {
    return;
  }

  try {
    const resultado = await MF.requisicao(`/api/contas/${id}/desativar`, {
      method: "PATCH",
    });

    mostrarStatus(
      resultado && resultado.mensagem
        ? resultado.mensagem
        : "Conta desativada com sucesso!",
    );
    await carregarContas();
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarAlerta(
      "Não consegui desativar essa conta agora. Tente novamente.",
    );
  }
}

// SAIR DA CONTA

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

// CONEXÃO BANCÁRIA (PLUGGY)

const btnConectarPluggy = document.getElementById("btnConectarPluggy");
const pluggyRegiao = document.getElementById("pluggyRegiao");

if (window.MF && MF.pluggy && btnConectarPluggy && pluggyRegiao) {
  MF.pluggy.configurar({
    botao: btnConectarPluggy,
    regiao: pluggyRegiao,
    aoStatus: mostrarStatus,
    aoFinalizar: async () => {
      await carregarContas();
    },
  });
}

// INICIAR

carregarContas();
