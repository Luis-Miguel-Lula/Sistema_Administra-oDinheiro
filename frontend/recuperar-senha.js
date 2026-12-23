const formRecuperar = document.getElementById("formRecuperar");
const mensagem = document.getElementById("mensagem");
const btnRecuperar = document.getElementById("btnRecuperar");

formRecuperar.addEventListener("submit", async (event) => {
  event.preventDefault();

  mensagem.className = "";
  mensagem.textContent = "Enviando solicitação...";
  btnRecuperar.disabled = true;

  try {
    const resposta = await fetch("/api/auth/esqueci-senha", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "same-origin",
      body: JSON.stringify({
        email: document.getElementById("emailRecuperar").value,
      }),
    });

    const resultado = await resposta.json();

    if (!resposta.ok) {
      throw new Error(resultado.erro || "Não foi possível processar.");
    }

    mensagem.textContent = resultado.mensagem;
    formRecuperar.reset();
  } catch (erro) {
    mensagem.className = "erro";
    mensagem.textContent = erro.message;
  } finally {
    btnRecuperar.disabled = false;
  }
});
