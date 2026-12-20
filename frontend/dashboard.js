const formatarDinheiro = (valor) => {
  return Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
};

async function carregarDashboard() {
  try {
    const respostaUsuario = await fetch("/api/auth/me", {
      credentials: "same-origin",
    });

    if (!respostaUsuario.ok) {
      window.location.href = "/";
      return;
    }

    const dadosUsuario = await respostaUsuario.json();
    const usuario = dadosUsuario.usuario;

    document.getElementById("nomeUsuario").textContent = usuario.nome;

    document.getElementById("primeiroNome").textContent =
      usuario.nome.split(" ")[0];

    document.getElementById("avatarUsuario").textContent = usuario.nome
      .charAt(0)
      .toUpperCase();

    const resposta = await fetch("/api/dashboard", {
      credentials: "same-origin",
    });

    if (!resposta.ok) {
      throw new Error("Não foi possível carregar os dados.");
    }

    const dados = await resposta.json();

    document.getElementById("saldoTotal").textContent = formatarDinheiro(
      dados.saldo_total,
    );

    document.getElementById("receitasMes").textContent = formatarDinheiro(
      dados.receitas_mes,
    );

    document.getElementById("despesasMes").textContent = formatarDinheiro(
      dados.despesas_mes,
    );

    document.getElementById("resultadoMes").textContent = formatarDinheiro(
      dados.resultado_mes,
    );

    document.getElementById("resumoReceitas").textContent = formatarDinheiro(
      dados.receitas_mes,
    );

    document.getElementById("resumoDespesas").textContent = formatarDinheiro(
      dados.despesas_mes,
    );

    document.getElementById("totalContas").textContent = dados.total_contas;

    const lista = document.getElementById("listaMovimentacoes");

    lista.replaceChildren();

    if (dados.ultimas_movimentacoes.length === 0) {
      const aviso = document.createElement("p");
      aviso.textContent = "Nenhuma movimentação registrada.";
      lista.appendChild(aviso);
    }

    dados.ultimas_movimentacoes.forEach((item) => {
      const linha = document.createElement("div");
      linha.className = "movimentacao";

      const informacoes = document.createElement("div");
      informacoes.className = "movimentacao-info";

      const descricao = document.createElement("strong");
      descricao.textContent = item.descricao;

      const detalhes = document.createElement("small");

      const data = new Date(
        item.data_lancamento + "T00:00:00",
      ).toLocaleDateString("pt-BR");

      detalhes.textContent = `${item.categoria || "Sem categoria"} • ${data}`;

      const valor = document.createElement("strong");

      valor.textContent = `${item.tipo === "receita" ? "+" : "-"} ${formatarDinheiro(item.valor)}`;

      valor.className =
        item.tipo === "receita" ? "valor-receita" : "valor-despesa";

      informacoes.append(descricao, detalhes);
      linha.append(informacoes, valor);
      lista.appendChild(linha);
    });
  } catch (erro) {
    console.error(erro);
    alert("Erro ao carregar o dashboard. Tente novamente.");
  }
}

// Elementos da janela de saída
const btnSair = document.getElementById("btnSair");
const modalSair = document.getElementById("modalSair");
const btnCancelarSair = document.getElementById("btnCancelarSair");
const btnConfirmarSair = document.getElementById("btnConfirmarSair");

function abrirModalSair() {
  modalSair.classList.add("aberto");
  modalSair.setAttribute("aria-hidden", "false");
  btnCancelarSair.focus();
}

function fecharModalSair() {
  modalSair.classList.remove("aberto");
  modalSair.setAttribute("aria-hidden", "true");
  btnSair.focus();
}

btnSair.addEventListener("click", abrirModalSair);

btnCancelarSair.addEventListener("click", fecharModalSair);

modalSair.addEventListener("click", (evento) => {
  if (evento.target === modalSair) {
    fecharModalSair();
  }
});

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && modalSair.classList.contains("aberto")) {
    fecharModalSair();
  }
});

btnConfirmarSair.addEventListener("click", async () => {
  btnConfirmarSair.disabled = true;
  btnConfirmarSair.textContent = "Saindo...";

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
    console.error(erro);

    alert("Não foi possível encerrar a sessão. Tente novamente.");

    btnConfirmarSair.disabled = false;
    btnConfirmarSair.textContent = "Sim, sair";
  }
});

carregarDashboard();
