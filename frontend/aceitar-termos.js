/* =========================================================
   Leon$ — Aceite dos Termos de Uso e da Política de Privacidade
   Exigido para contas criadas antes da versão vigente dos termos
   ou quando os documentos forem atualizados.
   ========================================================= */

(function () {
  "use strict";

  if (typeof document === "undefined") {
    return;
  }

  const REQUISICAO =
    (window.MF && window.MF.requisicao) ||
    (typeof MF !== "undefined" && MF.requisicao) ||
    null;

  const form = document.getElementById("formAceite");
  const checkbox = document.getElementById("aceiteTermos");
  const erroCheckbox = document.getElementById("erroAceiteTermos");
  const mensagem = document.getElementById("mensagemAceite");
  const status = document.getElementById("statusAceite");
  const btnAceitar = document.getElementById("btnAceitarTermos");
  const btnSair = document.getElementById("btnSairTermos");
  const identificacao = document.getElementById("identificacaoConta");
  const nomeConta = document.getElementById("nomeConta");
  const emailConta = document.getElementById("emailConta");

  if (!form || !checkbox || !btnAceitar) {
    return;
  }

  function mostrarErro(texto) {
    if (!mensagem) {
      return;
    }
    mensagem.textContent = texto;
    mensagem.hidden = false;
  }

  function limparErro() {
    if (!mensagem) {
      return;
    }
    mensagem.textContent = "";
    mensagem.hidden = true;
  }

  function validarCheckbox() {
    if (checkbox.checked) {
      checkbox.removeAttribute("aria-invalid");
      if (erroCheckbox) {
        erroCheckbox.textContent = "";
        erroCheckbox.hidden = true;
      }
      return true;
    }

    checkbox.setAttribute("aria-invalid", "true");
    if (erroCheckbox) {
      erroCheckbox.textContent =
        "É necessário ler e aceitar os Termos de Uso e a Política de Privacidade.";
      erroCheckbox.hidden = false;
    }
    checkbox.focus();
    return false;
  }

  async function postar(caminho, corpo) {
    if (REQUISICAO) {
      return REQUISICAO(caminho, { method: "POST", body: corpo });
    }

    const resposta = await fetch(caminho, {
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
          "Não foi possível concluir a operação.",
      );
      falha.status = resposta.status;
      throw falha;
    }

    return dados;
  }

  checkbox.addEventListener("change", () => {
    if (checkbox.getAttribute("aria-invalid") === "true") {
      validarCheckbox();
    }
  });

  async function carregarConta() {
    if (!REQUISICAO) {
      return;
    }

    try {
      const dados = await REQUISICAO("/api/auth/me");
      const usuario = dados && dados.usuario;

      if (usuario) {
        if (nomeConta) {
          nomeConta.textContent = usuario.nome || "";
        }
        if (emailConta) {
          emailConta.textContent = usuario.email ? ` (${usuario.email})` : "";
        }
        if (identificacao) {
          identificacao.hidden = false;
        }
      }

      if (dados && dados.termos && !dados.termos.pendente) {
        window.location.replace("/dashboard.html");
      }
    } catch (erro) {
      // 401 já é tratado por MF.requisicao (redireciona para o login).
    }
  }

  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    limparErro();

    if (!validarCheckbox()) {
      return;
    }

    btnAceitar.disabled = true;
    btnAceitar.setAttribute("aria-busy", "true");
    btnAceitar.textContent = "Registrando aceite...";
    if (status) {
      status.textContent = "Registrando seu aceite...";
    }

    try {
      await postar("/api/auth/aceitar-termos", { aceiteTermos: true });
      if (status) {
        status.textContent = "Aceite registrado. Abrindo seu painel...";
      }
      window.location.href = "/dashboard.html";
    } catch (erro) {
      const texto =
        erro && erro.status && erro.status < 500 && erro.message
          ? erro.message
          : "Não foi possível registrar o aceite agora. Tente novamente.";
      mostrarErro(texto);
      if (status) {
        status.textContent = "";
      }
      btnAceitar.disabled = false;
      btnAceitar.removeAttribute("aria-busy");
      btnAceitar.textContent = "Aceitar e continuar";
    }
  });

  if (btnSair) {
    btnSair.addEventListener("click", async () => {
      btnSair.disabled = true;
      btnSair.setAttribute("aria-busy", "true");
      btnSair.textContent = "Saindo...";

      try {
        await postar("/api/auth/logout", {});
      } catch (erro) {
        // Mesmo em falha de rede, o cookie local será limpo na tela de login.
      }

      window.location.replace("/entrar.html");
    });
  }

  carregarConta();
})();
