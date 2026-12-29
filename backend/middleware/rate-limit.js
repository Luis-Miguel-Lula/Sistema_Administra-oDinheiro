// Limitador de requisições em memória (por IP e por limitador), sem
// dependências externas. Adequado para uma instância do servidor; em ambientes
// com múltiplas instâncias, substituir por um store compartilhado (ex.: Redis).

let sequenciaLimitadores = 0;
const MAXIMO_CHAVES_POR_LIMITADOR = 10000;

function criarLimitador({ max, janelaMs, mensagem, obterIdentificador }) {
  const identificador = `limitador-${++sequenciaLimitadores}`;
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

    const ip =
      req.ip || (req.socket && req.socket.remoteAddress) || "desconhecido";
    let identidade = ip;

    if (typeof obterIdentificador === "function") {
      try {
        const valor = obterIdentificador(req);
        if (typeof valor === "string" && valor.trim()) {
          identidade = valor.trim().slice(0, 200);
        }
      } catch (erro) {
        identidade = ip;
      }
    }

    const chave = `${identificador}:${identidade}`;

    if (
      !janelas.has(chave) &&
      janelas.size >= MAXIMO_CHAVES_POR_LIMITADOR
    ) {
      const maisAntiga = janelas.keys().next().value;
      if (maisAntiga !== undefined) {
        janelas.delete(maisAntiga);
      }
    }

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
