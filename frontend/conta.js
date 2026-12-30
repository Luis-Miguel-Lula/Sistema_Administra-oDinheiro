/* =========================================================
   Leon$ - Minha conta
   Status da conta, ativação/desativação de 2FA, exportação de dados
   (LGPD) e exclusão definitiva da conta. Sem alert/confirm/prompt.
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

  if (typeof REQUISICAO !== "function") {
    return;
  }

  function el(id) {
    return document.getElementById(id);
  }

  // Resumo da conta
  const nomeConta = el("nomeConta");
  const emailConta = el("emailConta");
  const statusEmail = el("statusEmail");
  const btnReenviarConta = el("btnReenviarConta");
  const status2fa = el("status2fa");
  const statusTermos = el("statusTermos");

  // 2FA
  const doisFatoresInativo = el("doisFatoresInativo");
  const doisFatoresConfigurando = el("doisFatoresConfigurando");
  const doisFatoresAtivo = el("doisFatoresAtivo");
  const textoDoisFatoresInativo = el("textoDoisFatoresInativo");
  const btnConfigurar2fa = el("btnConfigurar2fa");
  const btnCancelarConfigurar2fa = el("btnCancelarConfigurar2fa");
  const chaveManual = el("chaveManual");
  const contaAutenticador = el("contaAutenticador");
  const formAtivar2fa = el("formAtivar2fa");
  const codigoAtivar2fa = el("codigoAtivar2fa");
  const erroCodigoAtivar2fa = el("erroCodigoAtivar2fa");
  const mensagemAtivar2fa = el("mensagemAtivar2fa");
  const btnAtivar2fa = el("btnAtivar2fa");
  const formDesativar2fa = el("formDesativar2fa");
  const senhaDesativar2fa = el("senhaDesativar2fa");
  const codigoDesativar2fa = el("codigoDesativar2fa");
  const erroSenhaDesativar2fa = el("erroSenhaDesativar2fa");
  const erroCodigoDesativar2fa = el("erroCodigoDesativar2fa");
  const mensagemDesativar2fa = el("mensagemDesativar2fa");
  const btnDesativar2fa = el("btnDesativar2fa");
  const codigosRecuperacaoBox = el("codigosRecuperacaoBox");
  const listaCodigosRecuperacao = el("listaCodigosRecuperacao");
  const btnCopiarCodigos = el("btnCopiarCodigos");
  const statusCodigos = el("statusCodigos");

  // Privacidade / LGPD
  const formExportarDados = el("formExportarDados");
  const senhaExportacao = el("senhaExportacao");
  const erroSenhaExportacao = el("erroSenhaExportacao");
  const campoExportacaoCodigo = el("campoExportacaoCodigo");
  const codigoExportacao = el("codigoExportacao");
  const erroCodigoExportacao = el("erroCodigoExportacao");
  const btnExportarDados = el("btnExportarDados");
  const statusExportacao = el("statusExportacao");
  const btnAbrirExclusao = el("btnAbrirExclusao");
  const formExcluirConta = el("formExcluirConta");
  const senhaExclusao = el("senhaExclusao");
  const codigoExclusao = el("codigoExclusao");
  const campoCodigoExclusao = el("campoCodigoExclusao");
  const confirmacaoExclusao = el("confirmacaoExclusao");
  const erroSenhaExclusao = el("erroSenhaExclusao");
  const erroCodigoExclusao = el("erroCodigoExclusao");
  const erroConfirmacaoExclusao = el("erroConfirmacaoExclusao");
  const mensagemExclusao = el("mensagemExclusao");
  const btnExcluirConta = el("btnExcluirConta");
  const btnCancelarExclusao = el("btnCancelarExclusao");

  let estadoConta = {
    emailVerificado: true,
    doisFatoresAtivo: false,
    codigosRecuperacao: [],
  };

  function anunciarStatus(texto) {
    const regiao = el("statusPagina");
    if (!regiao) {
      return;
    }
    regiao.textContent = texto || "";
    regiao.hidden = !texto;
  }

  function mostrarAlertaPagina(texto) {
    const alerta = el("alertaPagina");
    if (!alerta) {
      return;
    }
    alerta.textContent = texto || "";
    alerta.hidden = !texto;
  }

  function mostrarErroFormulario(elemento, texto) {
    if (!elemento) {
      return;
    }
    elemento.textContent = texto || "";
    elemento.hidden = !texto;
  }

  function mostrarErroCampo(campoEl, erroEl, texto) {
    if (campoEl) {
      campoEl.setAttribute("aria-invalid", "true");
    }
    mostrarErroFormulario(erroEl, texto);
  }

  function limparErroCampo(campoEl, erroEl) {
    if (campoEl) {
      campoEl.removeAttribute("aria-invalid");
    }
    mostrarErroFormulario(erroEl, "");
  }

  function limparErroFormulario(elemento) {
    mostrarErroFormulario(elemento, "");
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

  async function definirCarregando(botao, carregando, textoOriginal, textoNovo) {
    if (!botao) {
      return;
    }
    botao.disabled = carregando;
    if (carregando) {
      botao.setAttribute("aria-busy", "true");
      botao.textContent = textoNovo;
    } else {
      botao.removeAttribute("aria-busy");
      botao.textContent = textoOriginal;
    }
  }

  function definirBadge(elemento, texto, tipo) {
    if (!elemento) {
      return;
    }
    elemento.textContent = texto;
    elemento.className = `badge badge-${tipo}`;
  }

  function atualizarResumo(dados) {
    const usuario = dados && dados.usuario;
    if (usuario) {
      if (nomeConta) {
        nomeConta.textContent = usuario.nome || "—";
      }
      if (emailConta) {
        emailConta.textContent = usuario.email || "—";
      }
    }

    const verificacao = dados && dados.verificacaoEmail;
    const emailPendente = Boolean(verificacao && verificacao.pendente);
    estadoConta.emailVerificado = !emailPendente;

    if (emailPendente) {
      definirBadge(statusEmail, "Pendente", "aviso");
      if (btnReenviarConta) {
        btnReenviarConta.hidden = false;
      }
    } else {
      definirBadge(statusEmail, "Verificado", "sucesso");
      if (btnReenviarConta) {
        btnReenviarConta.hidden = true;
      }
    }

    const seguranca = (dados && dados.seguranca) || {};
    estadoConta.doisFatoresAtivo = Boolean(seguranca.doisFatoresAtivo);

    if (estadoConta.doisFatoresAtivo) {
      definirBadge(status2fa, "Ativo", "sucesso");
    } else {
      definirBadge(status2fa, "Desativado", "neutro");
    }

    if (statusTermos) {
      const termos = dados && dados.termos;
      if (termos && termos.pendente) {
        statusTermos.textContent = "Aceite pendente";
      } else if (termos && termos.versaoAceita) {
        statusTermos.textContent = `Versão ${termos.versaoAceita} aceita`;
      } else {
        statusTermos.textContent = "Aceitos";
      }
    }

    if (campoCodigoExclusao && estadoConta.doisFatoresAtivo) {
      campoCodigoExclusao.hidden = false;
    } else if (campoCodigoExclusao) {
      campoCodigoExclusao.hidden = true;
    }

    if (campoExportacaoCodigo) {
      campoExportacaoCodigo.hidden = !estadoConta.doisFatoresAtivo;
    }

    atualizarEstado2fa();
  }

  function atualizarEstado2fa() {
    if (doisFatoresInativo) {
      doisFatoresInativo.hidden = estadoConta.doisFatoresAtivo;
    }
    if (doisFatoresAtivo) {
      doisFatoresAtivo.hidden = !estadoConta.doisFatoresAtivo;
    }
    if (!estadoConta.doisFatoresAtivo) {
      if (doisFatoresConfigurando) {
        doisFatoresConfigurando.hidden = true;
      }
      if (textoDoisFatoresInativo) {
        textoDoisFatoresInativo.textContent =
          "A autenticação em dois fatores está desativada.";
      }
    }
  }

  async function carregarConta() {
    mostrarAlertaPagina("");
    try {
      const dados = await REQUISICAO("/api/auth/me");
      atualizarResumo(dados);
    } catch (erro) {
      if (erro && erro.status === 401) {
        return;
      }
      mostrarAlertaPagina(
        mensagemDeErro(
          erro,
          "Não foi possível carregar os dados da sua conta agora.",
        ),
      );
    }
  }

  // ---------- Reenvio de verificação de e-mail ----------

  if (btnReenviarConta) {
    btnReenviarConta.addEventListener("click", async () => {
      limparErroFormulario(el("alertaPagina"));
      await definirCarregando(
        btnReenviarConta,
        true,
        "Reenviar verificação",
        "Enviando...",
      );
      anunciarStatus("Enviando novo link de verificação...");

      try {
        const resultado = await REQUISICAO(
          "/api/auth/reenviar-verificacao",
          { method: "POST", body: {} },
        );
        const enviado = Boolean(
          resultado &&
            resultado.verificacaoEmail &&
            resultado.verificacaoEmail.enviado,
        );
        const texto =
          (resultado && resultado.mensagem) ||
          (enviado
            ? "Enviamos um novo link de verificação."
            : "Não foi possível enviar o e-mail agora.");
        anunciarStatus(texto);
        if (!enviado) {
          mostrarAlertaPagina(texto);
        }
      } catch (erro) {
        const texto = mensagemDeErro(
          erro,
          "Não foi possível reenviar a verificação agora.",
        );
        mostrarAlertaPagina(texto);
        anunciarStatus("");
      } finally {
        await definirCarregando(
          btnReenviarConta,
          false,
          "Reenviar verificação",
          "Enviando...",
        );
      }
    });
  }

  // ---------- Ativar 2FA ----------

  if (btnConfigurar2fa) {
    btnConfigurar2fa.addEventListener("click", async () => {
      limparErroFormulario(mensagemAtivar2fa);
      await definirCarregando(
        btnConfigurar2fa,
        true,
        "Configurar autenticação em dois fatores",
        "Preparando...",
      );

      try {
        const dados = await REQUISICAO("/api/auth/2fa/configurar", {
          method: "POST",
          body: {},
        });

        if (chaveManual) {
          chaveManual.textContent = (dados && dados.chaveManual) || "";
        }
        if (contaAutenticador) {
          contaAutenticador.textContent =
            (dados && dados.conta) || (dados && dados.emissor) || "";
        }
        if (codigoAtivar2fa) {
          codigoAtivar2fa.value = "";
          limparErroCampo(codigoAtivar2fa, erroCodigoAtivar2fa);
        }

        if (doisFatoresInativo) {
          doisFatoresInativo.hidden = true;
        }
        if (doisFatoresConfigurando) {
          doisFatoresConfigurando.hidden = false;
        }
        if (codigoAtivar2fa) {
          codigoAtivar2fa.focus();
        }
        anunciarStatus("Configuração do 2FA iniciada.");
      } catch (erro) {
        const texto = mensagemDeErro(
          erro,
          "Não foi possível iniciar a configuração do 2FA agora.",
        );
        if (textoDoisFatoresInativo) {
          textoDoisFatoresInativo.textContent = texto;
        }
        mostrarAlertaPagina(texto);
      } finally {
        await definirCarregando(
          btnConfigurar2fa,
          false,
          "Configurar autenticação em dois fatores",
          "Preparando...",
        );
      }
    });
  }

  if (btnCancelarConfigurar2fa) {
    btnCancelarConfigurar2fa.addEventListener("click", () => {
      if (doisFatoresConfigurando) {
        doisFatoresConfigurando.hidden = true;
      }
      if (doisFatoresInativo) {
        doisFatoresInativo.hidden = estadoConta.doisFatoresAtivo;
      }
      if (codigoAtivar2fa) {
        codigoAtivar2fa.value = "";
        limparErroCampo(codigoAtivar2fa, erroCodigoAtivar2fa);
      }
      limparErroFormulario(mensagemAtivar2fa);
      if (btnConfigurar2fa) {
        btnConfigurar2fa.focus();
      }
    });
  }

  function exibirCodigosRecuperacao(codigos) {
    estadoConta.codigosRecuperacao = Array.isArray(codigos) ? codigos : [];

    if (!listaCodigosRecuperacao || !codigosRecuperacaoBox) {
      return;
    }

    listaCodigosRecuperacao.textContent = "";
    estadoConta.codigosRecuperacao.forEach((codigo) => {
      const item = document.createElement("li");
      item.textContent = String(codigo);
      listaCodigosRecuperacao.appendChild(item);
    });

    codigosRecuperacaoBox.hidden = estadoConta.codigosRecuperacao.length === 0;
    if (statusCodigos) {
      statusCodigos.textContent = "";
    }
  }

  if (formAtivar2fa) {
    formAtivar2fa.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      limparErroFormulario(mensagemAtivar2fa);

      const codigo = codigoAtivar2fa ? codigoAtivar2fa.value.trim() : "";
      if (!/^\d{6}$/.test(codigo)) {
        mostrarErroCampo(
          codigoAtivar2fa,
          erroCodigoAtivar2fa,
          "Informe o código de 6 dígitos do aplicativo autenticador.",
        );
        if (codigoAtivar2fa) {
          codigoAtivar2fa.focus();
        }
        return;
      }

      limparErroCampo(codigoAtivar2fa, erroCodigoAtivar2fa);
      await definirCarregando(btnAtivar2fa, true, "Ativar 2FA", "Ativando...");
      anunciarStatus("Ativando autenticação em dois fatores...");

      try {
        const dados = await REQUISICAO("/api/auth/2fa/ativar", {
          method: "POST",
          body: { codigo },
        });

        estadoConta.doisFatoresAtivo = true;
        if (status2fa) {
          definirBadge(status2fa, "Ativo", "sucesso");
        }
        if (doisFatoresConfigurando) {
          doisFatoresConfigurando.hidden = true;
        }
        if (doisFatoresAtivo) {
          doisFatoresAtivo.hidden = false;
        }
        if (campoCodigoExclusao) {
          campoCodigoExclusao.hidden = false;
        }
        if (campoExportacaoCodigo) {
          campoExportacaoCodigo.hidden = false;
        }
        if (formAtivar2fa) {
          formAtivar2fa.reset();
        }
        exibirCodigosRecuperacao((dados && dados.codigosRecuperacao) || []);
        anunciarStatus(
          (dados && dados.mensagem) ||
            "Autenticação em dois fatores ativada.",
        );
      } catch (erro) {
        const texto = mensagemDeErro(
          erro,
          "Não foi possível ativar o 2FA agora. Tente novamente.",
        );
        mostrarErroFormulario(mensagemAtivar2fa, texto);
        anunciarStatus("");
      } finally {
        await definirCarregando(btnAtivar2fa, false, "Ativar 2FA", "Ativando...");
      }
    });
  }

  if (btnCopiarCodigos) {
    btnCopiarCodigos.addEventListener("click", async () => {
      const texto = estadoConta.codigosRecuperacao.join("\n");
      if (!texto) {
        return;
      }

      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(texto);
          if (statusCodigos) {
            statusCodigos.textContent = "Códigos copiados para a área de transferência.";
          }
        } else {
          if (statusCodigos) {
            statusCodigos.textContent =
              "Não foi possível copiar automaticamente. Selecione os códigos manualmente.";
          }
        }
      } catch (erro) {
        if (statusCodigos) {
          statusCodigos.textContent =
            "Não foi possível copiar automaticamente. Selecione os códigos manualmente.";
        }
      }
    });
  }

  // ---------- Desativar 2FA ----------

  if (formDesativar2fa) {
    formDesativar2fa.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      limparErroFormulario(mensagemDesativar2fa);
      limparErroCampo(senhaDesativar2fa, erroSenhaDesativar2fa);
      limparErroCampo(codigoDesativar2fa, erroCodigoDesativar2fa);

      const senha = senhaDesativar2fa ? senhaDesativar2fa.value : "";
      const codigo = codigoDesativar2fa ? codigoDesativar2fa.value.trim() : "";

      if (!senha) {
        mostrarErroCampo(
          senhaDesativar2fa,
          erroSenhaDesativar2fa,
          "Informe sua senha atual.",
        );
        if (senhaDesativar2fa) {
          senhaDesativar2fa.focus();
        }
        return;
      }

      if (!codigo) {
        mostrarErroCampo(
          codigoDesativar2fa,
          erroCodigoDesativar2fa,
          "Informe um código do autenticador ou de recuperação.",
        );
        if (codigoDesativar2fa) {
          codigoDesativar2fa.focus();
        }
        return;
      }

      await definirCarregando(
        btnDesativar2fa,
        true,
        "Desativar 2FA",
        "Desativando...",
      );
      anunciarStatus("Desativando autenticação em dois fatores...");

      try {
        await REQUISICAO("/api/auth/2fa/desativar", {
          method: "POST",
          body: { senha, codigo },
        });
        anunciarStatus(
          "2FA desativado. Sua sessão foi encerrada; redirecionando para o login...",
        );
        if (formDesativar2fa) {
          formDesativar2fa.reset();
        }
        window.location.replace("/entrar.html");
      } catch (erro) {
        const texto = mensagemDeErro(
          erro,
          "Não foi possível desativar o 2FA agora. Tente novamente.",
        );
        const codigoErro = erro && erro.dados && erro.dados.codigo;
        if (erro && erro.status === 401 && /senha/i.test(texto)) {
          mostrarErroCampo(senhaDesativar2fa, erroSenhaDesativar2fa, texto);
          if (senhaDesativar2fa) {
            senhaDesativar2fa.focus();
          }
        } else if (codigoErro || /c[óo]digo/i.test(texto)) {
          mostrarErroCampo(codigoDesativar2fa, erroCodigoDesativar2fa, texto);
          if (codigoDesativar2fa) {
            codigoDesativar2fa.focus();
          }
        } else {
          mostrarErroFormulario(mensagemDesativar2fa, texto);
        }
        anunciarStatus("");
      } finally {
        await definirCarregando(
          btnDesativar2fa,
          false,
          "Desativar 2FA",
          "Desativando...",
        );
      }
    });
  }

  // ---------- Exportação LGPD ----------

  if (formExportarDados) {
    formExportarDados.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      limparErroFormulario(el("alertaPagina"));
      limparErroCampo(senhaExportacao, erroSenhaExportacao);
      limparErroCampo(codigoExportacao, erroCodigoExportacao);

      const senha = senhaExportacao ? senhaExportacao.value : "";
      const codigo = codigoExportacao ? codigoExportacao.value.trim() : "";

      if (!senha) {
        mostrarErroCampo(
          senhaExportacao,
          erroSenhaExportacao,
          "Informe sua senha para exportar seus dados.",
        );
        if (senhaExportacao) {
          senhaExportacao.focus();
        }
        return;
      }

      if (estadoConta.doisFatoresAtivo && !codigo) {
        mostrarErroCampo(
          codigoExportacao,
          erroCodigoExportacao,
          "Informe o código do autenticador para exportar seus dados.",
        );
        if (codigoExportacao) {
          codigoExportacao.focus();
        }
        return;
      }

      await definirCarregando(
        btnExportarDados,
        true,
        "Baixar cópia dos meus dados",
        "Preparando exportação...",
      );
      if (statusExportacao) {
        statusExportacao.textContent = "Preparando sua exportação...";
      }
      anunciarStatus("Preparando exportação dos seus dados...");

      try {
        const corpo = { senha };
        if (estadoConta.doisFatoresAtivo && codigo) {
          corpo.codigo = codigo;
        }
        const dados = await REQUISICAO("/api/auth/exportar", {
          method: "POST",
          body: corpo,
        });

        const conteudo = JSON.stringify(dados, null, 2);
        const blob = new Blob([conteudo], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "leon-dados.json";
        link.rel = "noopener";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        formExportarDados.reset();

        const texto =
          "Exportação gerada. Verifique o arquivo leon-dados.json nos seus downloads.";
        if (statusExportacao) {
          statusExportacao.textContent = texto;
        }
        anunciarStatus(texto);
      } catch (erro) {
        const texto = mensagemDeErro(
          erro,
          "Não foi possível gerar a exportação agora. Tente novamente.",
        );
        if (/senha/i.test(texto) && !/c[óo]digo/i.test(texto)) {
          mostrarErroCampo(senhaExportacao, erroSenhaExportacao, texto);
          if (senhaExportacao) {
            senhaExportacao.focus();
          }
        } else if (/c[óo]digo/i.test(texto)) {
          mostrarErroCampo(codigoExportacao, erroCodigoExportacao, texto);
          if (codigoExportacao) {
            codigoExportacao.focus();
          }
        } else {
          mostrarAlertaPagina(texto);
        }
        if (statusExportacao) {
          statusExportacao.textContent = "";
        }
        anunciarStatus("");
      } finally {
        await definirCarregando(
          btnExportarDados,
          false,
          "Baixar cópia dos meus dados",
          "Preparando exportação...",
        );
      }
    });
  }

  // ---------- Exclusão da conta (LGPD) ----------

  function abrirFormExclusao(abrir) {
    if (!formExcluirConta) {
      return;
    }
    formExcluirConta.hidden = !abrir;
    if (btnAbrirExclusao) {
      btnAbrirExclusao.setAttribute("aria-expanded", String(abrir));
      btnAbrirExclusao.textContent = abrir
        ? "Cancelar exclusão"
        : "Quero excluir minha conta";
    }
    if (abrir && senhaExclusao) {
      senhaExclusao.focus();
    }
  }

  if (btnAbrirExclusao) {
    btnAbrirExclusao.addEventListener("click", () => {
      const abrir = formExcluirConta ? formExcluirConta.hidden : false;
      if (!abrir) {
        limparErroFormulario(mensagemExclusao);
        if (btnAbrirExclusao) {
          btnAbrirExclusao.focus();
        }
      }
      abrirFormExclusao(abrir);
    });
  }

  if (btnCancelarExclusao) {
    btnCancelarExclusao.addEventListener("click", () => {
      if (formExcluirConta) {
        formExcluirConta.reset();
      }
      limparErroFormulario(mensagemExclusao);
      limparErroCampo(senhaExclusao, erroSenhaExclusao);
      limparErroCampo(codigoExclusao, erroCodigoExclusao);
      limparErroCampo(confirmacaoExclusao, erroConfirmacaoExclusao);
      abrirFormExclusao(false);
      if (btnAbrirExclusao) {
        btnAbrirExclusao.focus();
      }
    });
  }

  if (formExcluirConta) {
    formExcluirConta.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      limparErroFormulario(mensagemExclusao);
      limparErroCampo(senhaExclusao, erroSenhaExclusao);
      limparErroCampo(codigoExclusao, erroCodigoExclusao);
      limparErroCampo(confirmacaoExclusao, erroConfirmacaoExclusao);

      const senha = senhaExclusao ? senhaExclusao.value : "";
      const confirmacao = confirmacaoExclusao
        ? confirmacaoExclusao.value.trim()
        : "";
      const codigo = codigoExclusao ? codigoExclusao.value.trim() : "";

      if (!senha) {
        mostrarErroCampo(
          senhaExclusao,
          erroSenhaExclusao,
          "Informe sua senha para excluir a conta.",
        );
        if (senhaExclusao) {
          senhaExclusao.focus();
        }
        return;
      }

      if (estadoConta.doisFatoresAtivo && !codigo) {
        mostrarErroCampo(
          codigoExclusao,
          erroCodigoExclusao,
          "Informe o código do autenticador para excluir a conta.",
        );
        if (codigoExclusao) {
          codigoExclusao.focus();
        }
        return;
      }

      if (confirmacao !== "EXCLUIR") {
        mostrarErroCampo(
          confirmacaoExclusao,
          erroConfirmacaoExclusao,
          "Digite EXCLUIR em letras maiúsculas para confirmar.",
        );
        if (confirmacaoExclusao) {
          confirmacaoExclusao.focus();
        }
        return;
      }

      await definirCarregando(
        btnExcluirConta,
        true,
        "Excluir conta permanentemente",
        "Excluindo...",
      );
      anunciarStatus("Excluindo sua conta e seus dados...");

      try {
        const corpo = { senha, confirmacao };
        if (estadoConta.doisFatoresAtivo && codigo) {
          corpo.codigo = codigo;
        }
        await REQUISICAO("/api/auth/conta", {
          method: "DELETE",
          body: corpo,
        });
        window.location.replace("/entrar.html");
      } catch (erro) {
        const texto = mensagemDeErro(
          erro,
          "Não foi possível excluir a conta agora. Tente novamente.",
        );
        if (/senha/i.test(texto) && !/c[óo]digo/i.test(texto)) {
          mostrarErroCampo(senhaExclusao, erroSenhaExclusao, texto);
          if (senhaExclusao) {
            senhaExclusao.focus();
          }
        } else if (/c[óo]digo/i.test(texto)) {
          mostrarErroCampo(codigoExclusao, erroCodigoExclusao, texto);
          if (codigoExclusao) {
            codigoExclusao.focus();
          }
        } else if (/EXCLUIR/i.test(texto)) {
          mostrarErroCampo(
            confirmacaoExclusao,
            erroConfirmacaoExclusao,
            texto,
          );
          if (confirmacaoExclusao) {
            confirmacaoExclusao.focus();
          }
        } else {
          mostrarErroFormulario(mensagemExclusao, texto);
        }
        anunciarStatus("");
      } finally {
        await definirCarregando(
          btnExcluirConta,
          false,
          "Excluir conta permanentemente",
          "Excluindo...",
        );
      }
    });
  }

  if (codigoAtivar2fa) {
    codigoAtivar2fa.addEventListener("input", () => {
      if (codigoAtivar2fa.getAttribute("aria-invalid") === "true") {
        limparErroCampo(codigoAtivar2fa, erroCodigoAtivar2fa);
      }
    });
  }

  carregarConta();
})();
