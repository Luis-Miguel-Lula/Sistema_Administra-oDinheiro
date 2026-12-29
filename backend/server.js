require("dotenv").config();

const { testarConexao, pool } = require("./database");
const { validarJwtSecret } = require("./config/seguranca");
const { criarApp } = require("./app");

const {
  iniciarProcessadorAssinaturas,
  pararProcessadorAssinaturas,
} = require("./services/processar-assinaturas");

let servidor = null;
let encerrando = false;

function obterPorta() {
  const portaTexto = String(process.env.PORT || "3000").trim();
  const porta = Number(portaTexto);

  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error("PORT deve ser um número entre 1 e 65535.");
  }

  return porta;
}

async function encerrarServidor(sinal) {
  if (encerrando) {
    return;
  }

  encerrando = true;

  console.log(`Recebido ${sinal}; encerrando o servidor com segurança...`);

  const forcarEncerramento = setTimeout(() => {
    console.error("Tempo esgotado ao encerrar; forçando saída.");
    process.exit(1);
  }, 10000);

  if (typeof forcarEncerramento.unref === "function") {
    forcarEncerramento.unref();
  }

  try {
    if (servidor) {
      await new Promise((resolver) => {
        servidor.close(() => resolver());

        if (typeof servidor.closeIdleConnections === "function") {
          servidor.closeIdleConnections();
        }
      });
    }

    await pararProcessadorAssinaturas();
    await pool.end();
  } catch (erro) {
    console.error("Erro durante o encerramento:", erro.message);
  } finally {
    clearTimeout(forcarEncerramento);
    process.exit(0);
  }
}

async function iniciarServidor() {
  if (!validarJwtSecret(process.env.JWT_SECRET)) {
    throw new Error(
      "Configure uma JWT_SECRET aleatória e secreta (mínimo de 32 caracteres) no .env",
    );
  }

  await testarConexao();

  const PORT = obterPorta();
  const app = criarApp();

  servidor = app.listen(PORT, () => {
    const enderecoPublico =
      process.env.NODE_ENV === "production"
        ? "Servidor em produção iniciado."
        : `http://localhost:${PORT}`;

    console.log("--------------------------------");
    console.log("Sistema financeiro iniciado!");
    console.log(enderecoPublico);
    console.log("--------------------------------");

    iniciarProcessadorAssinaturas();
  });

  servidor.on("error", (erro) => {
    console.error("Erro no servidor HTTP:", erro.message);
    process.exit(1);
  });
}

process.on("SIGTERM", () => {
  encerrarServidor("SIGTERM");
});

process.on("SIGINT", () => {
  encerrarServidor("SIGINT");
});

iniciarServidor().catch((erro) => {
  console.error("Falha ao iniciar o sistema:", erro.message);
  process.exit(1);
});
