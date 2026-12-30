/* =========================================================
   Leon$ — Redefinir senha
   Valida o token, valida os campos inline e envia via MF.requisicao.
   ========================================================= */

(function () {
  "use strict";

  const formRedefinir = document.getElementById("formRedefinir");
  const campoNovaSenha = document.getElementById("novaSenha");
  const campoConfirmar = document.getElementById("confirmarSenha");
  const erroNovaSenha = document.getElementById("erroNovaSenha");
  const erroConfirmar = document.getElementById("erroConfirmarSenha");
  const mensagem = document.getElementById("mensagem");
  const statusRegiao = document.getElementById("statusRedefinir");
  const confirmacao = document.getElementById("confirmacaoRedefinir");
  const btnRedefinir = document.getElementById("btnRedefinir");

  if (!formRedefinir || !campoNovaSenha || !campoConfirmar) {
    return;
  }

  const REQUISICAO =
    (window.MF && window.MF.requisicao) ||
    (typeof MF !== "undefined" && MF.requisicao) ||
    null;

  const TEXTO_BOTAO = "Salvar nova senha";
  const parametros = new URLSearchParams(window.location.search);
  const token = parametros.get("token") || "";
  const tokenValido = /^[a-f0-9]{64}$/.test(token);

  function mostrarErroFormulario(texto) {
    if (mensagem) {
      mensagem.textContent = texto;
      mensagem.hidden = false;
    }
  }

  function limparErroFormulario() {
    if (mensagem) {
      mensagem.hidden = true;
      mensagem.textContent = "";
    }
  }

  function mostrarErroCampo(campo, erroEl, texto) {
    campo.setAttribute("aria-invalid", "true");
    if (erroEl) {
      erroEl.textContent = texto;
      erroEl.hidden = false;
    }
  }

  function limparErroCampo(campo, erroEl) {
    campo.removeAttribute("aria-invalid");
    if (erroEl) {
      erroEl.textContent = "";
      erroEl.hidden = true;
    }
  }

  function tamanhoEmBytes(texto) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(texto).length;
    }
    return new Blob([texto]).size;
  }

  const SENHAS_COMUNS = new Set([
    "123456789012",
    "1234567890123",
    "12345678901234",
    "111111111111",
    "000000000000",
    "senha1234567",
    "senha12345678",
    "senha123456789",
    "senhasegura123",
    "senhasegura1234",
    "password1234",
    "password12345",
    "qwerty123456",
    "administrador1",
    "administrador123",
    "leonfinancas",
    "leonfinancas123",
  ]);

  function validarNovaSenha() {
    const senha = campoNovaSenha.value;

    if (!senha) {
      mostrarErroCampo(campoNovaSenha, erroNovaSenha, "Informe sua nova senha.");
      return false;
    }

    if (senha.length < 12 || senha.length > 72 || tamanhoEmBytes(senha) > 72) {
      mostrarErroCampo(
        campoNovaSenha,
        erroNovaSenha,
        "A senha deve ter entre 12 e 72 caracteres.",
      );
      return false;
    }

    if (!/[A-Za-zÀ-ÿ]/.test(senha) || !/\d/.test(senha)) {
      mostrarErroCampo(
        campoNovaSenha,
        erroNovaSenha,
        "A senha deve combinar letras e números.",
      );
      return false;
    }

    if (/^(.)\1+$/.test(senha)) {
      mostrarErroCampo(
        campoNovaSenha,
        erroNovaSenha,
        "A senha não pode ser composta por um único caractere repetido.",
      );
      return false;
    }

    if (SENHAS_COMUNS.has(senha.trim().toLowerCase())) {
      mostrarErroCampo(
        campoNovaSenha,
        erroNovaSenha,
        "Essa senha é muito comum. Escolha uma senha diferente.",
      );
      return false;
    }

    limparErroCampo(campoNovaSenha, erroNovaSenha);
    return true;
  }

  function validarConfirmacao() {
    const senha = campoNovaSenha.value;
    const confirmar = campoConfirmar.value;

    if (!confirmar) {
      mostrarErroCampo(campoConfirmar, erroConfirmar, "Confirme sua nova senha.");
      return false;
    }

    if (senha !== confirmar) {
      mostrarErroCampo(
        campoConfirmar,
        erroConfirmar,
        "As senhas não coincidem. Digite a mesma senha nos dois campos.",
      );
      return false;
    }

    limparErroCampo(campoConfirmar, erroConfirmar);
    return true;
  }

  function validarFormulario() {
    const senhaOk = validarNovaSenha();
    const confirmarOk = validarConfirmacao();

    if (!senhaOk) {
      campoNovaSenha.focus();
      return false;
    }

    if (!confirmarOk) {
      campoConfirmar.focus();
      return false;
    }

    return true;
  }

  campoNovaSenha.addEventListener("blur", () => {
    if (campoNovaSenha.value !== "") {
      validarNovaSenha();
    }
  });

  campoConfirmar.addEventListener("blur", () => {
    if (campoConfirmar.value !== "") {
      validarConfirmacao();
    }
  });

  campoNovaSenha.addEventListener("input", () => {
    if (campoNovaSenha.getAttribute("aria-invalid") === "true") {
      validarNovaSenha();
    }
    if (
      campoConfirmar.value !== "" &&
      campoConfirmar.getAttribute("aria-invalid") === "true"
    ) {
      validarConfirmacao();
    }
  });

  campoConfirmar.addEventListener("input", () => {
    if (campoConfirmar.getAttribute("aria-invalid") === "true") {
      validarConfirmacao();
    }
  });

  function desabilitarFormulario() {
    if (btnRedefinir) {
      btnRedefinir.disabled = true;
    }
    campoNovaSenha.disabled = true;
    campoConfirmar.disabled = true;
  }

  if (!tokenValido) {
    mostrarErroFormulario(
      "Link inválido ou expirado. Solicite uma nova recuperação de senha.",
    );
    desabilitarFormulario();
  }

  async function postar(corpo) {
    if (REQUISICAO) {
      return REQUISICAO("/api/auth/redefinir-senha", {
        method: "POST",
        body: corpo,
      });
    }

    const resposta = await fetch("/api/auth/redefinir-senha", {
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
          "Não foi possível redefinir.",
      );
      falha.status = resposta.status;
      throw falha;
    }

    return dados;
  }

  formRedefinir.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    if (!tokenValido) {
      return;
    }

    limparErroFormulario();

    if (!validarFormulario()) {
      return;
    }

    const senha = campoNovaSenha.value;

    btnRedefinir.disabled = true;
    btnRedefinir.setAttribute("aria-busy", "true");
    btnRedefinir.textContent = "Salvando...";
    if (statusRegiao) {
      statusRegiao.textContent = "Salvando nova senha...";
    }

    try {
      const resultado = await postar({ token, senha });
      const texto =
        (resultado && resultado.mensagem) ||
        "Senha redefinida com sucesso. Você já pode entrar.";

      formRedefinir.reset();
      limparErroCampo(campoNovaSenha, erroNovaSenha);
      limparErroCampo(campoConfirmar, erroConfirmar);
      campoNovaSenha.disabled = true;
      campoConfirmar.disabled = true;

      if (confirmacao) {
        confirmacao.textContent = `${texto} Redirecionando para o login...`;
        confirmacao.hidden = false;
      }
      if (statusRegiao) {
        statusRegiao.textContent = texto;
      }

      // Remove o token da barra de endereço.
      window.history.replaceState({}, document.title, window.location.pathname);

      window.setTimeout(() => {
        window.location.replace("/entrar.html");
      }, 2500);
    } catch (erro) {
      const texto =
        erro && erro.status && erro.status < 500 && erro.message
          ? erro.message
          : erro && !erro.status && erro.message
            ? erro.message
            : "Não consegui redefinir sua senha agora. Tente novamente em instantes.";

      mostrarErroFormulario(texto);
      if (statusRegiao) {
        statusRegiao.textContent = "";
      }
      btnRedefinir.disabled = false;
      btnRedefinir.removeAttribute("aria-busy");
      btnRedefinir.textContent = TEXTO_BOTAO;
    }
  });
})();
