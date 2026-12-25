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
      return res.status(500).json({
        erro: "A chave da API NewsData.io não foi configurada.",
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

    const resposta = await fetch(url);
    const dados = await resposta.json();

    if (!resposta.ok || dados.status !== "success") {
      console.error("Erro NewsData.io:", dados);

      return res.status(502).json({
        erro: "Não foi possível consultar as notícias financeiras.",
      });
    }

    // A aprovação depende exclusivamente do título
    const noticiasFiltradas = (dados.results || [])
      .filter(function (noticia) {
        return tituloFinanceiro(noticia.title);
      })
      .map(function (noticia) {
        const media = noticia.media || {};
        const fonte = noticia.source || {};

        return {
          titulo: noticia.title || "Sem título",

          descricao:
            noticia.meta_description ||
            noticia.description ||
            "Descrição não disponível.",

          link: noticia.url || "",

          imagem: media.image_url || noticia.image_url || null,

          fonte: fonte.name || "Fonte não identificada",

          publicadoEm: noticia.published_at || null,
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
    console.error("Erro ao buscar notícias:", erro.message);

    return res.status(500).json({
      erro: "Erro interno ao buscar notícias do mercado.",
    });
  }
});

module.exports = router;
