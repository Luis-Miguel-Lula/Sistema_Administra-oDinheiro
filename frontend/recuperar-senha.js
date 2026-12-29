/* =========================================================
   Leon$ — Recuperar senha
   Validação inline + MF.requisicao; mensagens em role=alert/status.
   ========================================================= */

(function () {
  "use strict";

  const formRecuperar = document.getElementById("formRecuperar");
  const campoEmail = document.getElementById("emailRecuperar");
  const erroEmail = document.getElementById("erroEmailRecuperar");
  const mensagem = document.getElementById("mensagem");
  const statusRegiao = document.getElementById("statusRecuperar");
  const confirmacao = document.getElementById("confirmacaoRecuperar");
  const btnRecuperar = document.getElementById("btnRecuperar");

  if (!formRecuperar || !campoEmail) {
    return;
  }

  const REQUISICAO =
    (window.MF && window.MF.requisicao) ||
    (typeof MF !== "undefined" && MF.requisicao) ||
    null;

  const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const TEXTO_BOTAO = "Enviar link de recuperação";

  function limparErro() {
    campoEmail.removeAttribute("aria-invalid");
    if (erroEmail) {
      erroEmail.textContent = "";
      erroEmail.hidden = true;
    }
  }

  function mostrarErroCampo(texto) {
    campoEmail.setAttribute("aria-invalid", "true");
    if (erroEmail) {
      erroEmail.textContent = texto;
      erroEmail.hidden = false;
    }
  }

  function validar() {
    const texto = campoEmail.value.trim();

    if (!texto) {
      mostrarErroCampo("Informe o e-mail cadastrado.");
      return false;
    }

    if (texto.length > 150) {
      mostrarErroCampo("O e-mail deve ter no máximo 150 caracteres.");
      return false;
    }

    if (!EMAIL_VALIDO.test(texto)) {
      mostrarErroCampo("Digite um e-mail válido, como voce@exemplo.com.");
      return false;
    }

    limparErro();
    return true;
  }

  campoEmail.addEventListener("blur", () => {
    if (campoEmail.value.trim() !== "") {
      validar();
    }
  });

  campoEmail.addEventListener("input", () => {
    if (campoEmail.getAttribute("aria-invalid") === "true") {
      validar();
    }
  });

  async function postar(corpo) {
    if (REQUISICAO) {
      return REQUISICAO("/api/auth/esqueci-senha", { method: "POST", body: corpo });
    }

    const resposta = await fetch("/api/auth/esqueci-senha", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });

    let dados = null;
    try {
      dados = await resposta.json();
    } catch (erro) {
      dados = null;
    }

    if (!resposta.ok) {
      const falha = new Error(
        (dados && (dados.erro || dados.mensagem)) ||
          "Não foi possível processar.",
      );
      falha.status = resposta.status;
      throw falha;
    }

    return dados;
  }

  formRecuperar.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    if (mensagem) {
      mensagem.hidden = true;
      mensagem.textContent = "";
    }
    if (confirmacao) {
      confirmacao.hidden = true;
      confirmacao.textContent = "";
    }

    if (!validar()) {
      campoEmail.focus();
      return;
    }

    const email = campoEmail.value.trim();

    btnRecuperar.disabled = true;
    btnRecuperar.setAttribute("aria-busy", "true");
    btnRecuperar.textContent = "Enviando...";
    if (statusRegiao) {
      statusRegiao.textContent = "Enviando solicitação de recuperação...";
    }

    try {
      const resultado = await postar({ email });
      const texto =
        (resultado && resultado.mensagem) ||
        "Se o e-mail estiver cadastrado, você receberá um link de recuperação.";

      formRecuperar.reset();
      limparErro();

      if (confirmacao) {
        confirmacao.textContent = texto;
        confirmacao.hidden = false;
      }
      if (statusRegiao) {
        statusRegiao.textContent = texto;
      }
      if (mensagem) {
        mensagem.hidden = true;
      }
    } catch (erro) {
      const texto =
        erro && erro.status && erro.status < 500 && erro.message
          ? erro.message
          : erro && !erro.status && erro.message
            ? erro.message
            : "Não consegui enviar o link agora. Verifique sua conexão e tente novamente.";

      if (mensagem) {
        mensagem.textContent = texto;
        mensagem.hidden = false;
      }
      if (statusRegiao) {
        statusRegiao.textContent = "";
      }
    } finally {
      btnRecuperar.disabled = false;
      btnRecuperar.removeAttribute("aria-busy");
      btnRecuperar.textContent = TEXTO_BOTAO;
    }
  });
})();
