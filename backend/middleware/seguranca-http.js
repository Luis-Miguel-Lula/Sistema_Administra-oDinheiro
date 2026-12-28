const { normalizarUrlAplicacao } = require("../config/seguranca");

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);
const ORIGENS_PERMITIDAS_DO_CABECALHO_SEC_FETCH = new Set([
  "same-origin",
  "none",
]);

// Proteção adicional contra CSRF: navegadores enviam Origin/Sec-Fetch-Site
// em requisições que alteram estado. Requisições sem esses cabeçalhos
// (clientes HTTP não-navegador) continuam suportadas, pois o cookie de
// sessão já usa SameSite=Strict.
function verificarOrigem(req, res, next) {
  if (METODOS_SEGUROS.has(req.method)) {
    return next();
  }

  const origemRecebida = req.get("origin");

  if (origemRecebida) {
    let origemNormalizada = null;

    try {
      const url = new URL(origemRecebida);
      if (url.protocol === "http:" || url.protocol === "https:") {
        origemNormalizada = url.origin;
      }
    } catch (erro) {
      origemNormalizada = null;
    }

    const host = req.get("host");
    const protocolo = req.protocol || "http";
    let origemLocal = null;

    if (host) {
      try {
        origemLocal = new URL(`${protocolo}://${host}`).origin;
      } catch (erro) {
        origemLocal = null;
      }
    }

    const origemAplicacao = normalizarUrlAplicacao(process.env.APP_URL);

    if (
      !origemNormalizada ||
      (origemNormalizada !== origemLocal &&
        origemNormalizada !== origemAplicacao)
    ) {
      return res.status(403).json({
        erro: "Origem da requisição não permitida.",
      });
    }

    return next();
  }

  const origemFetch = req.get("sec-fetch-site");

  if (origemFetch && !ORIGENS_PERMITIDAS_DO_CABECALHO_SEC_FETCH.has(origemFetch)) {
    return res.status(403).json({
      erro: "Origem da requisição não permitida.",
    });
  }

  return next();
}

module.exports = { verificarOrigem };
