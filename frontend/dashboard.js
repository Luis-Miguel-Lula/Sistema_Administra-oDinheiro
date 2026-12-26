/* =========================================================
   Leon — Dashboard
   Usa MF.requisicao, MF.moedaBRL, MF.dataBR e MF.estados.
   Sem alert(): erros aparecem no estado de erro do Leon.
   ========================================================= */

const SKELETON_INLINE =
  '<span class="skeleton skeleton-linha" aria-hidden="true"></span>';

function preencherSkeleton(elemento) {
  if (!elemento) {
    return;
  }

  elemento.innerHTML = SKELETON_INLINE;
  elemento.setAttribute("aria-busy", "true");
}

function mostrarCarregandoDashboard() {
  const estado = document.getElementById("estadoDashboard");
  const dados = document.getElementById("dadosDashboard");

  if (estado) {
    estado.hidden = true;
    estado.replaceChildren();
  }

  if (dados) {
    dados.hidden = false;
    dados.setAttribute("aria-busy", "true");
  }

  preencherSkeleton(document.getElementById("saldoTotal"));
  preencherSkeleton(document.getElementById("receitasMes"));
  preencherSkeleton(document.getElementById("despesasMes"));
  preencherSkeleton(document.getElementById("resultadoMes"));

  const totalContas = document.getElementById("totalContas");
  if (totalContas) {
    totalContas.textContent = "—";
  }

  const lista = document.getElementById("listaMovimentacoes");
  if (lista) {
    lista.classList.remove("dash-lista-vazia");
    lista.setAttribute("aria-busy", "true");
    lista.innerHTML = MF.skeleton({
      linhas: 3,
      rotulo: "Carregando movimentações",
    });
  }
}

function mostrarErroDashboard() {
  const estado = document.getElementById("estadoDashboard");
  const dados = document.getElementById("dadosDashboard");

  if (dados) {
    dados.hidden = true;
  }

  if (estado) {
    estado.hidden = false;
    estado.innerHTML = MF.estadoErro({
      titulo: "Não consegui abrir seu painel agora.",
      descricao: "Verifique sua conexão — seus dados continuam em segurança.",
      aoTentarNovamente: carregarDashboard,
    });
  }
}

function definirPrimeiroNome(nome) {
  const alvo = document.getElementById("primeiroNome");
  if (!alvo) {
    return;
  }

  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  alvo.textContent = partes.length > 0 ? partes[0] : "você";
}

function preencherValor(id, valor) {
  const elemento = document.getElementById(id);
  if (!elemento) {
    return;
  }

  elemento.textContent = MF.moedaBRL(valor);
  elemento.removeAttribute("aria-busy");
}

function renderizarMovimentacoes(movimentacoes) {
  const lista = document.getElementById("listaMovimentacoes");
  if (!lista) {
    return;
  }

  lista.replaceChildren();
  lista.removeAttribute("aria-busy");
  lista.classList.toggle(
    "dash-lista-vazia",
    movimentacoes.length === 0,
  );

  if (movimentacoes.length === 0) {
    lista.innerHTML = MF.estadoVazio({
      titulo: "Seu caderno está em branco.",
      descricao:
        "Registre sua primeira movimentação e eu mostro como seu saldo fica.",
      acao: {
        rotulo: "Registrar movimentação",
        href: "movimentacoes.html",
      },
    });
    return;
  }

  movimentacoes.forEach((item) => {
    const linha = document.createElement("div");
    linha.className = "dash-movimentacao";

    const informacoes = document.createElement("div");
    informacoes.className = "dash-movimentacao-info";

    const descricao = document.createElement("strong");
    descricao.className = "dash-movimentacao-descricao";
    descricao.textContent = item.descricao || "Movimentação";

    const detalhes = document.createElement("small");
    detalhes.className = "dash-movimentacao-detalhes";
    const categoria = item.categoria || "Sem categoria";
    const data = MF.dataBR(item.data_lancamento);
    detalhes.textContent = data ? `${categoria} • ${data}` : categoria;

    informacoes.append(descricao, detalhes);

    const valor = document.createElement("strong");
    const ehReceita = item.tipo === "receita";
    valor.className =
      "dash-movimentacao-valor " +
      (ehReceita ? "dash-valor-receita" : "dash-valor-despesa");
    valor.textContent = `${ehReceita ? "+" : "-"} ${MF.moedaBRL(item.valor)}`;

    linha.append(informacoes, valor);
    lista.appendChild(linha);
  });
}

function renderizarDashboard(dados) {
  const dadosSeguros = dados || {};

  preencherValor("saldoTotal", dadosSeguros.saldo_total);
  preencherValor("receitasMes", dadosSeguros.receitas_mes);
  preencherValor("despesasMes", dadosSeguros.despesas_mes);
  preencherValor("resultadoMes", dadosSeguros.resultado_mes);

  const resultado = document.getElementById("resultadoMes");
  if (resultado) {
    const valorResultado = Number(dadosSeguros.resultado_mes) || 0;
    resultado.dataset.sinal =
      valorResultado < 0 ? "negativo" : valorResultado > 0 ? "positivo" : "neutro";
  }

  const totalContas = document.getElementById("totalContas");
  if (totalContas) {
    totalContas.textContent = String(dadosSeguros.total_contas ?? 0);
  }

  const movimentacoes = Array.isArray(dadosSeguros.ultimas_movimentacoes)
    ? dadosSeguros.ultimas_movimentacoes
    : [];
  renderizarMovimentacoes(movimentacoes);

  const lista = document.getElementById("listaMovimentacoes");
  const dadosEl = document.getElementById("dadosDashboard");
  if (lista) {
    lista.setAttribute("aria-busy", "false");
  }
  if (dadosEl) {
    dadosEl.removeAttribute("aria-busy");
  }
}

let carregandoDashboard = false;

async function carregarDashboard() {
  if (carregandoDashboard) {
    return;
  }

  carregandoDashboard = true;
  mostrarCarregandoDashboard();

  try {
    const dadosUsuario = await MF.requisicao("/api/auth/me");
    definirPrimeiroNome(dadosUsuario && dadosUsuario.usuario && dadosUsuario.usuario.nome);

    const dados = await MF.requisicao("/api/dashboard");
    renderizarDashboard(dados);
  } catch (erro) {
    if (erro && erro.status === 401) {
      return;
    }

    mostrarErroDashboard();
  } finally {
    carregandoDashboard = false;
  }
}

// Saída em diálogo acessível
function configurarSaida() {
  const btnSair = document.getElementById("btnSair");
  const modalSair = document.getElementById("modalSair");
  const btnCancelarSair = document.getElementById("btnCancelarSair");
  const btnConfirmarSair = document.getElementById("btnConfirmarSair");
  const erroSair = document.getElementById("erroSair");

  if (!btnSair || !modalSair || !btnCancelarSair || !btnConfirmarSair) {
    return;
  }

  btnSair.addEventListener("click", () => {
    if (erroSair) {
      erroSair.hidden = true;
      erroSair.textContent = "";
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

// Boas-vindas pós-cadastro: oferece conectar banco/cartão pelo Pluggy
const CHAVE_BOAS_VINDAS_PLUGGY = "leon.boasVindasPluggy";

function configurarBoasVindas() {
  const dialogo = document.getElementById("dialogoBoasVindas");
  const btnConectar = document.getElementById("btnConectarBoasVindas");
  const btnPular = document.getElementById("btnPularBoasVindas");
  const regiao = document.getElementById("pluggyBoasVindasRegiao");

  if (!dialogo || !btnConectar || !btnPular || !regiao) {
    return;
  }

  let deveAbrir = false;

  try {
    deveAbrir =
      window.sessionStorage.getItem(CHAVE_BOAS_VINDAS_PLUGGY) === "1";

    if (deveAbrir) {
      window.sessionStorage.removeItem(CHAVE_BOAS_VINDAS_PLUGGY);
    }
  } catch (erro) {
    deveAbrir = false;
  }

  if (!deveAbrir) {
    return;
  }

  let controlador = null;

  if (
    window.MF &&
    MF.pluggy &&
    typeof MF.pluggy.configurar === "function"
  ) {
    controlador = MF.pluggy.configurar({
      botao: btnConectar,
      regiao,
      aoFinalizar: async () => {
        btnPular.textContent = "Ver meu painel";
        await carregarDashboard();
      },
    });
  } else {
    btnConectar.disabled = true;
  }

  function fecharBoasVindas() {
    if (controlador) {
      controlador.limparRegiao();
    }
    MF.fecharDialogo(dialogo);
  }

  btnPular.addEventListener("click", fecharBoasVindas);

  dialogo.addEventListener("click", (evento) => {
    if (evento.target === dialogo) {
      fecharBoasVindas();
    }
  });

  dialogo.addEventListener("close", () => {
    if (controlador) {
      controlador.limparRegiao();
    }
  });

  MF.abrirDialogo(dialogo, {
    focoInicial: "#btnConectarBoasVindas",
  });
}

configurarSaida();
configurarBoasVindas();
carregarDashboard();
