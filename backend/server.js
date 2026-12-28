require("dotenv").config();

const { testarConexao } = require("./database");
const { validarJwtSecret } = require("./config/seguranca");
const { criarApp } = require("./app");

const {
  iniciarProcessadorAssinaturas,
} = require("./services/processar-assinaturas");

const PORT = process.env.PORT || 3000;

async function iniciarServidor() {
  if (!validarJwtSecret(process.env.JWT_SECRET)) {
    throw new Error(
      "Configure uma JWT_SECRET aleatória e secreta (mínimo de 32 caracteres) no .env",
    );
  }

  await testarConexao();

  const app = criarApp();

  app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("Sistema financeiro iniciado!");
    console.log(`http://localhost:${PORT}`);
    console.log("--------------------------------");

    iniciarProcessadorAssinaturas();
  });
}

iniciarServidor().catch((erro) => {
  console.error("Falha ao iniciar o sistema:", erro.message);
  process.exit(1);
});
