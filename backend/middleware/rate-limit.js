// Limitador de requisições em memória (por IP), sem dependências externas.
// Cada limitador criado tem sua própria janela e contagem: rotas diferentes
// (login, cadastro, Pluggy etc.) não consomem o orçamento umas das outras.
// Adequado para uma instância do servidor; em ambientes com múltiplas
// instâncias, substituir por um store compartilhado (ex.: Redis).

function criarLimitador({ max, janelaMs, mensagem }) {
  const janelas = new Map();
  let ultimaLimpeza = Date.now();

  function limparJanelasExpiradas(agora) {
    if (agora - ultimaLimpeza < 60 * 1000) {
      return;
    }

    for (const [chave, janela] of janelas) {
      if (janela.resetEm <= agora) {
        janelas.delete(chave);
      }
    }

    ultimaLimpeza = agora;
  }

  return function limitar(req, res, next) {
    const agora = Date.now();

    limparJanelasExpiradas(agora);

    const chave = req.ip || req.socket.remoteAddress || "desconhecido";
    let registro = janelas.get(chave);

    if (!registro || registro.resetEm <= agora) {
      registro = { contagem: 0, resetEm: agora + janelaMs };
      janelas.set(chave, registro);
    }

    const restante = Math.max(max - registro.contagem - 1, 0);

    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(restante));
    res.setHeader(
      "RateLimit-Reset",
      String(Math.ceil((registro.resetEm - agora) / 1000)),
    );

    if (registro.contagem >= max) {
      const segundosRestantes = Math.ceil((registro.resetEm - agora) / 1000);

      res.setHeader("Retry-After", String(segundosRestantes));

      return res.status(429).json({
        erro: mensagem || "Muitas requisições. Tente novamente mais tarde.",
      });
    }

    registro.contagem += 1;

    return next();
  };
}

module.exports = { criarLimitador };
