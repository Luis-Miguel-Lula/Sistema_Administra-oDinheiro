/* =========================================================
   Leon$ — Autenticação (entrar / criar conta)
   Abas acessíveis, validação inline e chamadas via MF.requisicao.
   Sem alert()/confirm()/prompt().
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

  const abaLogin = document.getElementById("abaLogin");
  const abaCadastro = document.getElementById("abaCadastro");
  const painelLogin = document.getElementById("painelLogin");
  const painelCadastro = document.getElementById("painelCadastro");

  if (!abaLogin || !abaCadastro || !painelLogin || !painelCadastro) {
    return;
  }

  const tituloAuth = document.getElementById("tituloAuth");
  const subtituloAuth = document.getElementById("subtituloAuth");

  const TEXTOS_ABA = {
    login: {
      titulo: "Que bom te ver por aqui",
      subtitulo:
        "Entre na sua conta ou crie uma nova em poucos segundos.",
    },
    cadastro: {
      titulo: "Vamos começar pelo começo",
      subtitulo:
        "Crie sua conta gratuita e organize seu dinheiro com o Leon$.",
    },
  };

  const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // ---------- Abas (role=tab) ----------

  let abaAtual = "login";

  function definirAba(nome, opcoes) {
    const alvo = nome === "cadastro" ? "cadastro" : "login";
    abaAtual = alvo;

    const ehLogin = alvo === "login";

    if (!ehLogin) {
      sairDaEtapaDoisFatores();
    }

    abaLogin.setAttribute("aria-selected", String(ehLogin));
    abaLogin.tabIndex = ehLogin ? 0 : -1;
    abaCadastro.setAttribute("aria-selected", String(!ehLogin));
    abaCadastro.tabIndex = ehLogin ? -1 : 0;

    painelLogin.hidden = !ehLogin;
    painelCadastro.hidden = ehLogin;

    if (tituloAuth) {
      tituloAuth.textContent = TEXTOS_ABA[alvo].titulo;
    }
    if (subtituloAuth) {
      subtituloAuth.textContent = TEXTOS_ABA[alvo].subtitulo;
    }

    limparMensagens();

    if (opcoes && opcoes.atualizarUrl !== false) {
      const url = new URL(window.location.href);
      if (alvo === "cadastro") {
        url.searchParams.set("aba", "cadastro");
      } else {
        url.searchParams.delete("aba");
      }
      window.history.replaceState({}, "", url.toString());
    }

    if (opcoes && opcoes.focar) {
      (ehLogin ? abaLogin : abaCadastro).focus();
    }
  }

  function ativarPelaTecla(evento, indice) {
    const abas = [abaLogin, abaCadastro];
    let proximo = indice;

    if (evento.key === "ArrowRight" || evento.key === "ArrowDown") {
      proximo = (indice + 1) % abas.length;
    } else if (evento.key === "ArrowLeft" || evento.key === "ArrowUp") {
      proximo = (indice - 1 + abas.length) % abas.length;
    } else if (evento.key === "Home") {
      proximo = 0;
    } else if (evento.key === "End") {
      proximo = abas.length - 1;
    } else {
      return;
    }

    evento.preventDefault();
    definirAba(abas[proximo].id === "abaCadastro" ? "cadastro" : "login", {
      focar: true,
    });
  }

  abaLogin.addEventListener("click", () => definirAba("login"));
  abaCadastro.addEventListener("click", () => definirAba("cadastro"));

  [abaLogin, abaCadastro].forEach((aba, indice) => {
    aba.addEventListener("keydown", (evento) => ativarPelaTecla(evento, indice));
  });

  document.querySelectorAll("[data-ir-para]").forEach((botao) => {
    botao.addEventListener("click", () => {
      const destino = botao.getAttribute("data-ir-para") === "cadastro" ? "cadastro" : "login";
      definirAba(destino, { focar: false });
      const primeiroCampo = destino === "cadastro" ? "nomeCadastro" : "emailLogin";
      const campo = document.getElementById(primeiroCampo);
      if (campo) {
        campo.focus();
      }
    });
  });

  // ---------- Mensagens ----------

  const mensagemLogin = document.getElementById("mensagemLogin");
  const mensagemCadastro = document.getElementById("mensagemCadastro");
  const statusLogin = document.getElementById("statusLogin");
  const statusCadastro = document.getElementById("statusCadastro");

  function limparMensagens() {
    [mensagemLogin, mensagemCadastro].forEach((el) => {
      if (el) {
        el.hidden = true;
        el.textContent = "";
      }
    });
    [statusLogin, statusCadastro].forEach((el) => {
      if (el) {
        el.textContent = "";
      }
    });
  }

  function mostrarErroFormulario(el, texto) {
    if (!el) {
      return;
    }
    el.textContent = texto;
    el.hidden = false;
  }

  function anunciarStatus(el, texto) {
    if (el) {
      el.textContent = texto;
    }
  }

  // ---------- Validação inline ----------

  function campo(id) {
    return document.getElementById(id);
  }

  function mostrarErroCampo(campoEl, erroEl, texto) {
    if (!campoEl || !erroEl) {
      return;
    }
    campoEl.setAttribute("aria-invalid", "true");
    erroEl.textContent = texto;
    erroEl.hidden = false;
  }

  function limparErroCampo(campoEl, erroEl) {
    if (!campoEl || !erroEl) {
      return;
    }
    campoEl.removeAttribute("aria-invalid");
    erroEl.textContent = "";
    erroEl.hidden = true;
  }

  function validarEmail(valor, obrigatorio) {
    const texto = valor.trim();
    if (!texto) {
      return obrigatorio ? "Informe seu e-mail." : "";
    }
    if (texto.length > 150) {
      return "O e-mail deve ter no máximo 150 caracteres.";
    }
    if (!EMAIL_VALIDO.test(texto)) {
      return "Digite um e-mail válido, como voce@exemplo.com.";
    }
    return "";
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

  // Login aceita senhas legadas curtas (a política forte vale para criar ou
  // redefinir a senha); apenas impede abuso do limite do bcrypt.
  function validarSenhaLogin(valor) {
    if (!valor) {
      return "Informe sua senha.";
    }
    if (valor.length > 72 || tamanhoEmBytes(valor) > 72) {
      return "A senha deve ter no máximo 72 caracteres.";
    }
    return "";
  }

  function validarSenhaForte(valor) {
    if (!valor) {
      return "Informe sua senha.";
    }
    if (valor.length < 12 || valor.length > 72 || tamanhoEmBytes(valor) > 72) {
      return "A senha deve ter entre 12 e 72 caracteres.";
    }
    if (!/[A-Za-zÀ-ÿ]/.test(valor) || !/\d/.test(valor)) {
      return "A senha deve combinar letras e números.";
    }
    if (/^(.)\1+$/.test(valor)) {
      return "A senha não pode ser composta por um único caractere repetido.";
    }
    if (SENHAS_COMUNS.has(valor.trim().toLowerCase())) {
      return "Essa senha é muito comum. Escolha uma senha diferente.";
    }
    return "";
  }

  function validarNome(valor) {
    const texto = valor.trim();
    if (!texto) {
      return "Informe seu nome.";
    }
    if (texto.length > 100) {
      return "O nome deve ter no máximo 100 caracteres.";
    }
    return "";
  }

  // Campos e validadores de cada formulário
  const CAMPOS_LOGIN = [
    {
      campo: campo("emailLogin"),
      erro: campo("erroEmailLogin"),
      validar: (valor) => validarEmail(valor, true),
    },
    {
      campo: campo("senhaLogin"),
      erro: campo("erroSenhaLogin"),
      validar: validarSenhaLogin,
    },
  ];

  const CAMPOS_CADASTRO = [
    {
      campo: campo("nomeCadastro"),
      erro: campo("erroNomeCadastro"),
      validar: validarNome,
    },
    {
      campo: campo("emailCadastro"),
      erro: campo("erroEmailCadastro"),
      validar: (valor) => validarEmail(valor, true),
    },
    {
      campo: campo("senhaCadastro"),
      erro: campo("erroSenhaCadastro"),
      validar: validarSenhaForte,
    },
    {
      campo: campo("aceiteTermosCadastro"),
      erro: campo("erroTermosCadastro"),
      validar: (marcado) =>
        marcado
          ? ""
          : "É necessário ler e aceitar os Termos de Uso e a Política de Privacidade.",
    },
  ];

  function valorDoCampo(definicao) {
    if (definicao.campo.type === "checkbox") {
      return definicao.campo.checked;
    }
    return definicao.campo.value;
  }

  function validarCampo(definicao) {
    const mensagemErro = definicao.validar(valorDoCampo(definicao));

    if (mensagemErro) {
      mostrarErroCampo(definicao.campo, definicao.erro, mensagemErro);
      return false;
    }

    limparErroCampo(definicao.campo, definicao.erro);
    return true;
  }

  function validarFormulario(definicoes) {
    let primeiroInvalido = null;

    definicoes.forEach((definicao) => {
      if (!validarCampo(definicao) && !primeiroInvalido) {
        primeiroInvalido = definicao.campo;
      }
    });

    if (primeiroInvalido) {
      primeiroInvalido.focus();
      return false;
    }

    return true;
  }

  function conectarValidacaoAoVivo(definicoes) {
    definicoes.forEach((definicao) => {
      const ehCheckbox = definicao.campo.type === "checkbox";

      if (!ehCheckbox) {
        definicao.campo.addEventListener("blur", () => {
          if (definicao.campo.value !== "") {
            validarCampo(definicao);
          }
        });
      }

      const aoAlterar = () => {
        if (definicao.campo.getAttribute("aria-invalid") === "true") {
          validarCampo(definicao);
        }
      };

      definicao.campo.addEventListener("input", aoAlterar);
      definicao.campo.addEventListener("change", aoAlterar);
    });
  }

  conectarValidacaoAoVivo(CAMPOS_LOGIN);
  conectarValidacaoAoVivo(CAMPOS_CADASTRO);

  // ---------- Requisição ----------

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
      const mensagem =
        (dados && (dados.erro || dados.mensagem)) ||
        "Não foi possível concluir a operação.";
      const falha = new Error(mensagem);
      falha.status = resposta.status;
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

  async function definirCarregando(botao, carregando, textoOriginal, textoNovo) {
    botao.disabled = carregando;

    if (carregando) {
      botao.setAttribute("aria-busy", "true");
      botao.textContent = textoNovo;
    } else {
      botao.removeAttribute("aria-busy");
      botao.textContent = textoOriginal;
    }
  }

  // ---------- Login ----------

  const formLogin = document.getElementById("formLogin");
  const btnEntrar = document.getElementById("btnEntrar");
  const camposLogin = document.getElementById("camposLogin");
  const etapaDoisFatores = document.getElementById("etapaDoisFatores");
  const codigoDoisFatores = document.getElementById("codigoDoisFatores");
  const erroCodigoDoisFatores = document.getElementById("erroCodigoDoisFatores");
  const btnVerificarDoisFatores = document.getElementById("btnVerificarDoisFatores");
  const btnVoltarLogin = document.getElementById("btnVoltarLogin");

  let desafioDoisFatores = null;
  let aguardandoDoisFatores = false;

  function destinoPosLogin(resultado) {
    if (resultado && resultado.termos && resultado.termos.pendente) {
      return "/aceitar-termos.html";
    }
    if (
      resultado &&
      resultado.verificacaoEmail &&
      resultado.verificacaoEmail.pendente
    ) {
      return "/verificar-email.html";
    }
    return "/dashboard.html";
  }

  function sairDaEtapaDoisFatores() {
    aguardandoDoisFatores = false;
    desafioDoisFatores = null;

    if (etapaDoisFatores) {
      etapaDoisFatores.hidden = true;
    }
    if (camposLogin) {
      camposLogin.hidden = false;
    }
    if (codigoDoisFatores) {
      codigoDoisFatores.value = "";
      limparErroCampo(codigoDoisFatores, erroCodigoDoisFatores);
    }
  }

  function iniciarEtapaDoisFatores(desafio) {
    if (!etapaDoisFatores || !camposLogin || !codigoDoisFatores) {
      return false;
    }

    aguardandoDoisFatores = true;
    desafioDoisFatores = desafio;
    camposLogin.hidden = true;
    etapaDoisFatores.hidden = false;
    codigoDoisFatores.value = "";
    limparErroCampo(codigoDoisFatores, erroCodigoDoisFatores);
    codigoDoisFatores.focus();
    anunciarStatus(
      statusLogin,
      "Informe o código de verificação para concluir o login.",
    );
    return true;
  }

  if (btnVoltarLogin) {
    btnVoltarLogin.addEventListener("click", () => {
      sairDaEtapaDoisFatores();
      limparMensagens();
      if (campo("emailLogin")) {
        campo("emailLogin").focus();
      }
    });
  }

  if (codigoDoisFatores) {
    codigoDoisFatores.addEventListener("input", () => {
      if (codigoDoisFatores.getAttribute("aria-invalid") === "true") {
        limparErroCampo(codigoDoisFatores, erroCodigoDoisFatores);
      }
    });
  }

  async function concluirDoisFatores() {
    const codigo = codigoDoisFatores ? codigoDoisFatores.value.trim() : "";

    if (!codigo) {
      mostrarErroCampo(
        codigoDoisFatores,
        erroCodigoDoisFatores,
        "Informe o código de verificação.",
      );
      if (codigoDoisFatores) {
        codigoDoisFatores.focus();
      }
      return;
    }

    limparErroCampo(codigoDoisFatores, erroCodigoDoisFatores);
    await definirCarregando(
      btnVerificarDoisFatores,
      true,
      "Verificar código",
      "Verificando...",
    );
    anunciarStatus(statusLogin, "Verificando o código...");

    try {
      const resultado = await postar("/api/auth/2fa/verificar", {
        desafio: desafioDoisFatores,
        codigo,
      });

      anunciarStatus(statusLogin, "Código confirmado. Abrindo seu painel...");
      window.location.href = destinoPosLogin(resultado);
    } catch (erro) {
      const codigoErro = erro && erro.dados && erro.dados.codigo;

      if (codigoErro === "DOIS_FATORES_EXPIRADO") {
        sairDaEtapaDoisFatores();
        const senhaLogin = campo("senhaLogin");
        if (senhaLogin) {
          senhaLogin.value = "";
        }
        mostrarErroFormulario(
          mensagemLogin,
          mensagemDeErro(
            erro,
            "Desafio expirado ou inválido. Entre novamente.",
          ),
        );
        anunciarStatus(statusLogin, "");
        if (campo("senhaLogin")) {
          campo("senhaLogin").focus();
        }
      } else {
        mostrarErroCampo(
          codigoDoisFatores,
          erroCodigoDoisFatores,
          mensagemDeErro(
            erro,
            "Não foi possível verificar o código agora. Tente novamente.",
          ),
        );
        anunciarStatus(statusLogin, "");
        if (codigoDoisFatores) {
          codigoDoisFatores.focus();
        }
      }
    } finally {
      await definirCarregando(
        btnVerificarDoisFatores,
        false,
        "Verificar código",
        "Verificando...",
      );
    }
  }

  formLogin.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    limparMensagens();

    if (aguardandoDoisFatores) {
      await concluirDoisFatores();
      return;
    }

    if (!validarFormulario(CAMPOS_LOGIN)) {
      return;
    }

    const email = campo("emailLogin").value.trim();
    const senha = campo("senhaLogin").value;

    await definirCarregando(btnEntrar, true, "Entrar na minha conta", "Entrando...");
    anunciarStatus(statusLogin, "Verificando seu acesso...");

    try {
      const resultado = await postar("/api/auth/login", { email, senha });

      if (
        resultado &&
        resultado.doisFatores &&
        resultado.doisFatores.necessario &&
        resultado.doisFatores.desafio
      ) {
        if (!iniciarEtapaDoisFatores(resultado.doisFatores.desafio)) {
          mostrarErroFormulario(
            mensagemLogin,
            "Não foi possível iniciar a verificação em dois fatores.",
          );
        }
        return;
      }

      anunciarStatus(statusLogin, "Acesso liberado. Abrindo seu painel...");
      window.location.href = destinoPosLogin(resultado);
    } catch (erro) {
      mostrarErroFormulario(
        mensagemLogin,
        mensagemDeErro(
          erro,
          "Não consegui entrar agora. Verifique sua conexão e tente novamente.",
        ),
      );
      anunciarStatus(statusLogin, "");
    } finally {
      await definirCarregando(btnEntrar, false, "Entrar na minha conta", "Entrando...");
    }
  });

  // ---------- Cadastro ----------

  const formCadastro = document.getElementById("formCadastro");
  const btnCadastrar = document.getElementById("btnCadastrar");

  formCadastro.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    limparMensagens();

    if (!validarFormulario(CAMPOS_CADASTRO)) {
      return;
    }

    const nome = campo("nomeCadastro").value.trim();
    const email = campo("emailCadastro").value.trim();
    const senha = campo("senhaCadastro").value;
    const aceiteTermos = campo("aceiteTermosCadastro").checked;

    await definirCarregando(
      btnCadastrar,
      true,
      "Criar minha conta grátis",
      "Criando sua conta...",
    );
    anunciarStatus(statusCadastro, "Criando sua conta...");

    try {
      const resultado = await postar("/api/auth/cadastro", {
        nome,
        email,
        senha,
        aceiteTermos,
      });
      const emailPendente = Boolean(
        resultado &&
          resultado.verificacaoEmail &&
          resultado.verificacaoEmail.pendente,
      );
      anunciarStatus(
        statusCadastro,
        emailPendente
          ? "Conta criada. Confirme seu e-mail para continuar..."
          : "Conta criada. Abrindo seu painel...",
      );
      window.location.href = emailPendente
        ? "/verificar-email.html"
        : "/dashboard.html";
    } catch (erro) {
      mostrarErroFormulario(
        mensagemCadastro,
        mensagemDeErro(
          erro,
          "Não consegui criar sua conta agora. Seus dados continuam aqui — tente novamente.",
        ),
      );
      anunciarStatus(statusCadastro, "");
    } finally {
      await definirCarregando(
        btnCadastrar,
        false,
        "Criar minha conta grátis",
        "Criando sua conta...",
      );
    }
  });

  // ---------- Estado inicial (aba pela URL) ----------

  const parametros = new URLSearchParams(window.location.search);
  const abaInicial = parametros.get("aba") === "cadastro" ? "cadastro" : "login";
  definirAba(abaInicial, { atualizarUrl: false });
})();
