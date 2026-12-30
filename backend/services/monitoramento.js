// Monitoramento leve sem dependencias externas.
// - Conta respostas 5xx, 403 e 429 em janela deslizante.
// - Envia alerta para ALERT_WEBHOOK_URL (Slack, Discord ou webhook generico)
//   quando os limiares sao ultrapassados, com cooldown para evitar spam.
// - Tambem pode ser chamado no startup para avisar falha de inicializacao.

const { registrarAviso, descreverErroSeguro } = require("../utils/logger");

const JANELA_MS = 5 * 60 * 1000;

function numeroPositivo(valor, padrao) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero > 0 ? numero : padrao;
}

function configuracaoMonitoramento(env = process.env) {
  return {
    webhook: String(env.ALERT_WEBHOOK_URL || "").trim(),
    limiar5xx: numeroPositivo(env.ALERT_5XX_THRESHOLD, 5),
    limiarBloqueios: numeroPositivo(env.ALERT_BLOCK_THRESHOLD, 50),
    cooldownMs: numeroPositivo(env.ALERT_COOLDOWN_MS, 10 * 60 * 1000),
  };
}

const ultimosAlertas = new Map();

function webhookSeguro(valor) {
  if (!valor) {
    return null;
  }

  try {
    const url = new URL(valor);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null;
    }
    if (url.username || url.password) {
      return null;
    }
    return url.href;
  } catch (erro) {
    return null;
  }
}

async function enviarWebhook(url, mensagem) {
  const resposta = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: mensagem,
      content: mensagem,
      mensagem,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!resposta.ok) {
    throw new Error(`Webhook respondeu HTTP ${resposta.status}`);
  }
}

async function notificarAlerta(evento, detalhe, opcoes = {}) {
  const config = configuracaoMonitoramento(opcoes.env);
  const url = webhookSeguro(config.webhook);

  if (!url) {
    return false;
  }

  const agora = Date.now();
  const chave = String(evento || "alerta");
  const ultimo = ultimosAlertas.get(chave) || 0;

  if (!opcoes.forcar && agora - ultimo < config.cooldownMs) {
    return false;
  }

  ultimosAlertas.set(chave, agora);

  const mensagem = `[Leon$] ${chave}${detalhe ? `: ${String(detalhe).slice(0, 300)}` : ""}`;

  try {
    await enviarWebhook(url, mensagem);
    return true;
  } catch (erro) {
    registrarAviso("monitoramento", `Falha ao enviar alerta: ${erro && erro.message ? erro.message : "erro"}`);
    return false;
  }
}

function criarMonitoramentoHttp(opcoes = {}) {
  const config = configuracaoMonitoramento(opcoes.env);
  const eventos = [];

  return function monitorarRequisicao(req, res, next) {
    res.on("finish", () => {
      const status = Number(res.statusCode) || 0;
      const agora = Date.now();

      eventos.push({ em: agora, status });

      while (eventos.length > 0 && agora - eventos[0].em > JANELA_MS) {
        eventos.shift();
      }

      if (status >= 500) {
        const total = eventos.filter((item) => item.status >= 500).length;

        if (total >= config.limiar5xx) {
          notificarAlerta(
            "erros-5xx",
            `${total} respostas 5xx nos ultimos 5 minutos (ultima em ${String(req.path || "/").slice(0, 120)}).`,
            { env: opcoes.env },
          ).catch(() => {});
        }
      } else if (status === 403 || status === 429) {
        const total = eventos.filter(
          (item) => item.status === 403 || item.status === 429,
        ).length;

        if (total >= config.limiarBloqueios) {
          notificarAlerta(
            "bloqueios-e-rate-limit",
            `${total} respostas 403/429 nos ultimos 5 minutos.`,
            { env: opcoes.env },
          ).catch(() => {});
        }
      }
    });

    next();
  };
}

async function alertarFalhaInicializacao(erro, opcoes = {}) {
  return notificarAlerta(
    "falha-de-inicializacao",
    descreverErroSeguro(erro),
    { ...opcoes, forcar: true },
  );
}

module.exports = {
  configuracaoMonitoramento,
  notificarAlerta,
  criarMonitoramentoHttp,
  alertarFalhaInicializacao,
  webhookSeguro,
};
