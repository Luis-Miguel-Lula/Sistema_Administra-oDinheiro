const express = require("express");
const { verificarSessao } = require("./auth");
const { criarLimitador } = require("../middleware/rate-limit");

const router = express.Router();

const limiteNoticias = criarLimitador({
  max: 20,
  janelaMs: 5 * 60 * 1000,
  mensagem: "Muitas consultas de notícias. Aguarde alguns minutos.",
});

// Palavras e expressões que identificam notícias financeiras
const termosFinanceiros = [
  "economia",
  "economico",
  "economica",
  "mercado financeiro",
  "mercado de capitais",
  "mercado de ações",
  "mercado de investimentos",
  "bolsa de valores",
  "bolsa de valores",
  "bolsa de sao paulo",
  "ibovespa",
  "ibov",
  "selic",
  "copom",
  "inflacao",
  "deflacao",
  "taxa de juros",
  "juros",
  "taxa selic",
  "banco central",
  "politica monetaria",
  "politica fiscal",
  "dolar",
  "cambio",
  "pib",
  "acoes",
  "acionario",
  "investimento",
  "investimentos",
  "renda fixa",
  "tesouro direto",
  "tesouro nacional",
  "fundos imobiliarios",
  "fundos de investimento",
  "dividendos",
  "credito",
  "emprestimo",
  "financiamento",
  "mercado de trabalho",
  "reforma tributaria",
  "imposto de renda",
  "inflacao brasileira",
  "balanco financeiro",
  "resultado financeiro",
  "lucro liquido",
  "receita liquida",
  "ipo",
  "oferta publica",
  "criptomoeda",
  "bitcoin",
];

function urlHttpSegura(valor) {
  if (typeof valor !== "string" || !valor.trim()) {
    return null;
  }

  try {
    const url = new URL(valor.trim());

    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.href;
    }
  } catch (erro) {
    return null;
  }

  return null;
}

function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// Verifica se o título contém um termo financeiro completo
function tituloFinanceiro(titulo) {
  const texto = normalizarTexto(titulo);

  return termosFinanceiros.some(function (termo) {
    const termoNormalizado = normalizarTexto(termo);

    const palavras = termoNormalizado.split(" ").map(function (palavra) {
      return palavra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    });

    const expressao = new RegExp(
      "(^|[^a-z0-9])" + palavras.join("\\s+") + "([^a-z0-9]|$)",
    );

    return expressao.test(texto);
  });
}

router.get("/", verificarSessao, limiteNoticias, async (req, res) => {
  try {
    const apiKey = process.env.NEWSDATA_API_KEY;

    if (!apiKey) {
      console.error("NEWSDATA_API_KEY não configurada.");

      return res.status(503).json({
        erro: "As notícias financeiras estão indisponíveis no momento.",
      });
    }

    const parametros = new URLSearchParams({
      apikey: apiKey,
      language: "pt",
      country: "br",
      q_in_title:
        "economia OR bolsa OR inflação OR Selic OR juros OR investimentos",
      sort: "relevancy",
      size: "10",
      image: "1",
    });

    const url = "https://newsdata.io/api/2/market?" + parametros.toString();

    const resposta = await fetch(url, {
      signal: AbortSignal.timeout(8000),
    });

    let dados;

    try {
      dados = await resposta.json();
    } catch (erro) {
      console.error("Resposta inválida da NewsData.io.");

      return res.status(502).json({
        erro: "Não foi possível consultar as notícias financeiras.",
      });
    }

    if (
      !resposta.ok ||
      !dados ||
      typeof dados !== "object" ||
      dados.status !== "success"
    ) {
      console.error(
        "Erro NewsData.io:",
        dados && typeof dados === "object" ? dados.status : "resposta inválida",
      );

      return res.status(502).json({
        erro: "Não foi possível consultar as notícias financeiras.",
      });
    }

    // A aprovação depende exclusivamente do título
    const noticiasFiltradas = (
      Array.isArray(dados.results) ? dados.results : []
    )
      .filter(function (noticia) {
        return (
          noticia &&
          typeof noticia === "object" &&
          tituloFinanceiro(noticia.title)
        );
      })
      .map(function (noticia) {
        const media =
          noticia.media &&
          typeof noticia.media === "object" &&
          !Array.isArray(noticia.media)
            ? noticia.media
            : {};
        const fonte =
          noticia.source &&
          typeof noticia.source === "object" &&
          !Array.isArray(noticia.source)
            ? noticia.source
            : {};

        return {
          titulo: String(noticia.title || "Sem título").slice(0, 200),

          descricao: String(
            noticia.meta_description ||
              noticia.description ||
              "Descrição não disponível.",
          ).slice(0, 600),

          link: urlHttpSegura(noticia.url) || "",

          imagem:
            urlHttpSegura(media.image_url) || urlHttpSegura(noticia.image_url),

          fonte: String(fonte.name || "Fonte não identificada").slice(0, 100),

          publicadoEm:
            typeof noticia.published_at === "string"
              ? noticia.published_at
              : null,
        };
      });

    return res.json({
      versaoFiltro: "FINANCEIRO-V3-IMAGENS",
      total: noticiasFiltradas.length,
      noticias: noticiasFiltradas,
      aviso:
        "Conteúdo informativo. Não constitui recomendação de investimento.",
    });
  } catch (erro) {
    console.error("Erro ao buscar notícias:", erro && erro.message);

    return res.status(502).json({
      erro: "Não foi possível consultar as notícias financeiras.",
    });
  }
});

module.exports = router;
