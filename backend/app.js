const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const { tratarErros } = require("./middleware/tratamento-erros");
const { verificarOrigem } = require("./middleware/seguranca-http");
const { criarLimitador } = require("./middleware/rate-limit");
const { agenteSeguranca } = require("./middleware/agente-seguranca");
const { interpretarTrustProxy } = require("./config/seguranca");
const { criarMonitoramentoHttp } = require("./services/monitoramento");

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
const importacaoRoutes = require("./routes/importacao");

function criarApp() {
  const app = express();

  app.disable("x-powered-by");

  // Atrás de proxy reverso (Render, Railway, Fly, Nginx etc.), configurar
  // TRUST_PROXY conforme a topologia para que req.ip e req.protocol reflitam
  // o cliente real. Sem a variável, o Express ignora X-Forwarded-*.
  const trustProxy = interpretarTrustProxy(process.env.TRUST_PROXY);

  if (trustProxy !== false) {
    app.set("trust proxy", trustProxy);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],

          // Todo o JavaScript é servido localmente (Chart.js é versionado
          // em frontend/vendor), sem scripts inline nem CDNs externos.
          scriptSrc: ["'self'"],
          scriptSrcElem: ["'self'"],
          scriptSrcAttr: ["'none'"],

          // Estilos também são servidos localmente; não há <style> nem
          // atributos style inline no HTML (ajustes dinâmicos usam CSSOM).
          styleSrc: ["'self'"],
          styleSrcElem: ["'self'"],
          styleSrcAttr: ["'none'"],

          // Imagens externas das notícias passam pelo proxy do backend
          // (/api/noticias/imagem), então o navegador só acessa a própria origem.
          imgSrc: ["'self'", "data:"],

          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: "no-referrer" },
    }),
  );

  // Restringe recursos do navegador que o sistema não utiliza.
  app.use((req, res, next) => {
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    );
    next();
  });

  // Agente de segurança: bloqueia varreduras/ataques e protege todas as
  // respostas contra vazamento de segredos e campos sensíveis.
  app.use(agenteSeguranca);

  // Monitoramento HTTP leve: conta 5xx e 403/429 e alerta via webhook.
  app.use(criarMonitoramentoHttp());

  // Proteção adicional contra CSRF em requisições que alteram estado.
  app.use(verificarOrigem);

  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  // Arquivos do frontend (sem expor arquivos ocultos, ex.: .env)
  app.use(
    express.static(path.join(__dirname, "../frontend"), {
      dotfiles: "ignore",
      index: "index.html",
    }),
  );

  // Respostas da API não devem ser armazenadas em cache e recebem um limite
  // geral de requisições por IP para conter abuso e varredura automatizada.
  const limiteApi = criarLimitador({
    max: 600,
    janelaMs: 15 * 60 * 1000,
    mensagem: "Muitas requisições. Aguarde alguns minutos e tente novamente.",
  });

  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use("/api", limiteApi);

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
  app.use("/api/importacao", importacaoRoutes);
  app.use("/api/noticias", noticiasRoutes);

  // Teste da API
  app.get("/api/status", (req, res) => {
    res.json({
      sistema: "Leon$",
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

  return app;
}

module.exports = { criarApp };
