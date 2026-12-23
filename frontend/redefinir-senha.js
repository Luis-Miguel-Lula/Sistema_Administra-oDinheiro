const formRedefinir = document.getElementById("formRedefinir");
const mensagem = document.getElementById("mensagem");
const btnRedefinir = document.getElementById("btnRedefinir");

const parametros = new URLSearchParams(window.location.search);
const token = parametros.get("token");

if (!token || !/^[a-f0-9]{64}$/.test(token)) {
  mensagem.className = "erro";
  mensagem.textContent =
    "Link inválido. Solicite uma nova recuperação de senha.";

  btnRedefinir.disabled = true;
}

formRedefinir.addEventListener("submit", async (event) => {
  event.preventDefault();

  const senha = document.getElementById("novaSenha").value;
  const confirmarSenha = document.getElementById("confirmarSenha").value;

  if (senha !== confirmarSenha) {
    mensagem.className = "erro";
    mensagem.textContent = "As senhas não coincidem.";
    return;
  }

  if (senha.length < 8 || senha.length > 72) {
    mensagem.className = "erro";
    mensagem.textContent = "A senha deve ter entre 8 e 72 caracteres.";
    return;
  }

  mensagem.className = "";
  mensagem.textContent = "Salvando nova senha...";
  btnRedefinir.disabled = true;

  try {
    const resposta = await fetch("/api/auth/redefinir-senha", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "same-origin",
      body: JSON.stringify({
        token: token,
        senha: senha,
      }),
    });

    const resultado = await resposta.json();

    if (!resposta.ok) {
      throw new Error(resultado.erro || "Não foi possível redefinir.");
    }

    mensagem.textContent = resultado.mensagem;
    formRedefinir.reset();

    // Remove o token da barra de endereço.
    window.history.replaceState({}, document.title, window.location.pathname);

    setTimeout(() => {
      window.location.href = "/index.html";
    }, 2500);
  } catch (erro) {
    mensagem.className = "erro";
    mensagem.textContent = erro.message;
    btnRedefinir.disabled = false;
  }
});
