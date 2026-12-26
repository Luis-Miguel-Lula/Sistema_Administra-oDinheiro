require("dotenv").config();

const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const { testarConexao } = require("./database");
const { validarJwtSecret } = require("./config/seguranca");
const { tratarErros } = require("./middleware/tratamento-erros");

const authRoutes = require("./routes/auth");
const dashboardRoutes = require("./routes/dashboard");
const contasRoutes = require("./routes/contas");
const lancamentosRoutes = require("./routes/lancamentos");
const cartoesRoutes = require("./routes/cartoes");
const comprasCartaoRoutes = require("./routes/compras-cartao");
const assinaturasRoutes = require("./routes/assinaturas");
const investimentosRoutes = require("./routes/investimentos");
const noticiasRoutes = require("./routes/noticias");
const relatoriosRoutes = require("./routes/relatorios");
const metasRoutes = require("./routes/metas");
const pluggyRoutes = require("./routes/pluggy");

const {
  iniciarProcessadorAssinaturas,
} = require("./services/processar-assinaturas");

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        scriptSrc: [
          "'self'",
          "https://cdn.jsdelivr.net",
          "https://cdn.pluggy.ai",
        ],
        scriptSrcElem: [
          "'self'",
          "https://cdn.jsdelivr.net",
          "https://cdn.pluggy.ai",
        ],

        // O widget Pluggy Connect roda em iframe próprio e fala com a API.
        frameSrc: ["'self'", "https://connect.pluggy.ai"],
        connectSrc: [
          "'self'",
          "https://api.pluggy.ai",
          "https://connect.pluggy.ai",
        ],

        // Permite imagens do próprio sistema e de servidores externos HTTPS.
        imgSrc: ["'self'", "data:", "https:"],
      },
    },
    // O Allowed Connect domains usa a origem do referenciador para validar o
    // domínio que embute o widget; `no-referrer` bloqueia o Connect no Firefox.
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  }),
);

app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// Arquivos do frontend
app.use(express.static(path.join(__dirname, "../frontend")));

// Rotas de autenticação
app.use("/api/auth", authRoutes.router);

// Rotas do sistema
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/contas", contasRoutes);
app.use("/api/lancamentos", lancamentosRoutes);
app.use("/api/cartoes", cartoesRoutes);
app.use("/api/compras-cartao", comprasCartaoRoutes);
app.use("/api/assinaturas", assinaturasRoutes);
app.use("/api/investimentos", investimentosRoutes);
app.use("/api/relatorios", relatoriosRoutes);
app.use("/api/metas", metasRoutes);
app.use("/api/noticias", noticiasRoutes);
app.use("/api/pluggy", pluggyRoutes);

// Teste da API
app.get("/api/status", (req, res) => {
  res.json({
    sistema: "Gestão Financeira Pessoal",
    status: "online",
  });
});

// Erros de rotas inexistentes
app.use("/api", (req, res) => {
  res.status(404).json({
    erro: "Rota não encontrada.",
  });
});

// Tratamento global de erros (inclui JSON inválido e exceções assíncronas)
app.use(tratarErros);

const PORT = process.env.PORT || 3000;

async function iniciarServidor() {
  if (!validarJwtSecret(process.env.JWT_SECRET)) {
    throw new Error(
      "Configure uma JWT_SECRET aleatória e secreta (mínimo de 32 caracteres) no .env",
    );
  }

  await testarConexao();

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
