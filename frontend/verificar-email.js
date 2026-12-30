/* =========================================================
   Leon$ - Verificação de e-mail
   Consome o token do link (/verificar-email.html?token=...) ou mostra o
   estado pendente com reenvio para usuários autenticados.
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

  const titulo = document.getElementById("tituloVerificacao");
  const subtitulo = document.getElementById("subtituloVerificacao");
  const mensagem = document.getElementById("mensagemVerificacao");
  const carregando = document.getElementById("carregandoVerificacao");
  const blocoPendente = document.getElementById("blocoPendente");
  const blocoSucesso = document.getElementById("blocoSucesso");
  const blocoAcoes = document.getElementById("blocoAcoes");
  const mensagemSucesso = document.getElementById("mensagemSucesso");
  const emailPendente = document.getElementById("emailPendente");
  const btnReenviar = document.getElementById("btnReenviar");
  const btnJaVerifiquei = document.getElementById("btnJaVerifiquei");
  const status = document.getElementById("statusVerificacao");

  if (!titulo || !mensagem) {
    return;
  }

  const parametros = new URLSearchParams(window.location.search);
  const token = parametros.get("token") || "";

  function mostrarErro(texto) {
    mensagem.className = "alerta alerta-erro";
    mensagem.textContent = texto;
    mensagem.hidden = false;
  }

  function limparErro() {
    mensagem.textContent = "";
    mensagem.hidden = true;
  }

  function anunciar(texto) {
    if (status) {
      status.textContent = texto;
    }
  }

  function alternarBlocos(opcoes) {
    if (blocoPendente) {
      blocoPendente.hidden = !opcoes.pendente;
    }
    if (blocoSucesso) {
      blocoSucesso.hidden = !opcoes.sucesso;
    }
    if (blocoAcoes) {
      blocoAcoes.hidden = !opcoes.acoes;
    }
    if (carregando) {
      carregando.hidden = !opcoes.carregando;
    }
  }

  async function requisitar(caminho, opcoes) {
    if (REQUISICAO) {
      return REQUISICAO(caminho, opcoes);
    }

    const resposta = await fetch(caminho, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      ...opcoes,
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
      falha.dados = dados;
      throw falha;
    }

    return dados;
  }

  function mensagemDeErro(erro, padrao) {
    if (erro && erro.status && erro.status < 500 && erro.message) {
      return erro.message;
    }
    if (erro && !erro.status && erro.message) {
      return erro.message;
    }
    return padrao;
  }

  async function verificarToken() {
    if (!/^[a-f0-9]{64}$/.test(token)) {
      titulo.textContent = "Link inválido";
      subtitulo.textContent =
        "O link de verificação está incompleto ou expirado.";
      alternarBlocos({ acoes: true });
      mostrarErro(
        "Link de verificação inválido ou expirado. Solicite um novo envio.",
      );
      return;
    }

    limparErro();
    alternarBlocos({ carregando: true });
    anunciar("Verificando seu e-mail...");

    try {
      const resultado = await requisitar("/api/auth/verificar-email", {
        method: "POST",
        body: { token },
      });

      // Remove o token da barra de endereço e do histórico.
      try {
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname,
        );
      } catch (erro) {
        // Alguns navegadores restringem replaceState; não impede o fluxo.
      }

      titulo.textContent = "E-mail verificado";
      subtitulo.textContent = "Sua conta está pronta para ser usada.";
      if (mensagemSucesso) {
        mensagemSucesso.textContent =
          (resultado && resultado.mensagem) ||
          "E-mail verificado com sucesso!";
      }
      alternarBlocos({ sucesso: true });
      anunciar("E-mail verificado com sucesso.");
    } catch (erro) {
      titulo.textContent = "Não foi possível verificar";
      subtitulo.textContent =
        "O link pode ter expirado ou já ter sido utilizado.";
      mostrarErro(
        mensagemDeErro(
          erro,
          "Link de verificação inválido ou expirado. Solicite um novo envio.",
        ),
      );
      alternarBlocos({ acoes: true });
      anunciar("");
    }
  }

  function destinoAposVerificar(dados) {
    if (dados && dados.termos && dados.termos.pendente) {
      return "/aceitar-termos.html";
    }
    return "/dashboard.html";
  }

  async function carregarEstado(opcoes = {}) {
    limparErro();
    anunciar("Consultando o status da sua conta...");

    try {
      const dados = await requisitar("/api/auth/me");

      if (
        dados &&
        dados.verificacaoEmail &&
        !dados.verificacaoEmail.pendente
      ) {
        window.location.replace(destinoAposVerificar(dados));
        return;
      }

      if (emailPendente && dados && dados.usuario && dados.usuario.email) {
        emailPendente.textContent = dados.usuario.email;
      }

      alternarBlocos({ pendente: true });

      if (opcoes.aposChecagem) {
        mostrarAvisoPendente();
      }
      anunciar("Aguardando a verificação do seu e-mail.");
    } catch (erro) {
      if (erro && erro.status === 401) {
        // api.js já redireciona para o login em sessão ausente/expirada.
        return;
      }
      mostrarErro(
        mensagemDeErro(
          erro,
          "Não foi possível consultar sua conta agora. Tente novamente.",
        ),
      );
      alternarBlocos({ pendente: true });
    }
  }

  function mostrarAvisoPendente() {
    if (!mensagem) {
      return;
    }
    mensagem.className = "alerta alerta-aviso";
    mensagem.textContent =
      "Ainda não identificamos a verificação. Abra o link enviado por e-mail ou reenvie abaixo.";
    mensagem.hidden = false;

    window.setTimeout(() => {
      if (mensagem && mensagem.className.includes("alerta-aviso")) {
        mensagem.className = "alerta alerta-erro";
      }
    }, 6000);
  }

  async function reenviar() {
    if (!btnReenviar) {
      return;
    }

    limparErro();
    btnReenviar.disabled = true;
    btnReenviar.setAttribute("aria-busy", "true");
    btnReenviar.textContent = "Enviando...";
    anunciar("Enviando novo link de verificação...");

    try {
      const resultado = await requisitar("/api/auth/reenviar-verificacao", {
        method: "POST",
        body: {},
      });
      const enviado = Boolean(
        resultado &&
          resultado.verificacaoEmail &&
          resultado.verificacaoEmail.enviado,
      );
      const texto =
        (resultado && resultado.mensagem) ||
        (enviado
          ? "Enviamos um novo link de verificação para o seu e-mail."
          : "Não foi possível enviar o e-mail agora. Tente novamente mais tarde.");

      if (mensagem) {
        mensagem.className = enviado
          ? "alerta alerta-sucesso"
          : "alerta alerta-aviso";
        mensagem.textContent = texto;
        mensagem.hidden = false;
      }
      anunciar(texto);
    } catch (erro) {
      const texto = mensagemDeErro(
        erro,
        "Não foi possível reenviar a verificação agora. Tente novamente.",
      );
      if (mensagem) {
        mensagem.className = "alerta alerta-erro";
      }
      mostrarErro(texto);
      anunciar("");
    } finally {
      btnReenviar.disabled = false;
      btnReenviar.removeAttribute("aria-busy");
      btnReenviar.textContent = "Reenviar link de verificação";
    }
  }

  if (btnReenviar) {
    btnReenviar.addEventListener("click", reenviar);
  }

  if (btnJaVerifiquei) {
    btnJaVerifiquei.addEventListener("click", async () => {
      btnJaVerifiquei.disabled = true;
      btnJaVerifiquei.setAttribute("aria-busy", "true");
      btnJaVerifiquei.textContent = "Verificando...";
      await carregarEstado({ aposChecagem: true });
      btnJaVerifiquei.disabled = false;
      btnJaVerifiquei.removeAttribute("aria-busy");
      btnJaVerifiquei.textContent = "Já verifiquei, continuar";
    });
  }

  if (token) {
    verificarToken();
  } else {
    carregarEstado();
  }
})();
