const abaLogin = document.getElementById("abaLogin");
const abaCadastro = document.getElementById("abaCadastro");

const formLogin = document.getElementById("formLogin");
const formCadastro = document.getElementById("formCadastro");

const mensagem = document.getElementById("mensagem");

// Alternar telas
abaLogin.addEventListener("click", () => {
  formLogin.classList.remove("oculto");
  formCadastro.classList.add("oculto");

  abaLogin.classList.add("ativa");
  abaCadastro.classList.remove("ativa");

  mensagem.textContent = "";
});

abaCadastro.addEventListener("click", () => {
  formCadastro.classList.remove("oculto");
  formLogin.classList.add("oculto");

  abaCadastro.classList.add("ativa");
  abaLogin.classList.remove("ativa");

  mensagem.textContent = "";
});

// Função para enviar requisições
async function requisicao(url, dados) {
  const resposta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify(dados),
  });

  const resultado = await resposta.json();

  if (!resposta.ok) {
    throw new Error(resultado.erro || "Erro na operação.");
  }

  return resultado;
}

// LOGIN
formLogin.addEventListener("submit", async (event) => {
  event.preventDefault();

  mensagem.className = "";
  mensagem.textContent = "Verificando acesso...";

  try {
    const resultado = await requisicao("/api/auth/login", {
      email: document.getElementById("emailLogin").value,
      senha: document.getElementById("senhaLogin").value,
    });

    mensagem.textContent = resultado.mensagem;

    console.log("Usuário autenticado:", resultado.usuario);

    window.location.href = "/dashboard.html";
  } catch (erro) {
    mensagem.className = "erro";
    mensagem.textContent = erro.message;
  }
});

// CADASTRO
formCadastro.addEventListener("submit", async (event) => {
  event.preventDefault();

  mensagem.className = "";
  mensagem.textContent = "Criando sua conta...";

  try {
    const resultado = await requisicao("/api/auth/cadastro", {
      nome: document.getElementById("nomeCadastro").value,
      email: document.getElementById("emailCadastro").value,
      senha: document.getElementById("senhaCadastro").value,
    });

    mensagem.textContent = resultado.mensagem;

    console.log("Usuário cadastrado:", resultado.usuario);

    window.location.href = "/dashboard.html";
  } catch (erro) {
    mensagem.className = "erro";
    mensagem.textContent = erro.message;
  }
});
