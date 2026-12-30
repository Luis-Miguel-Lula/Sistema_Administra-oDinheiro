// Limitador de requisicoes por IP e/ou identificador.
// - Em memoria por padrao (testes e desenvolvimento local).
// - Persistente no MySQL quando RATE_LIMIT_STORE=mysql ou em producao
//   (variavel RATE_LIMIT_STORE=memoria forca o modo local).
// - Se o banco falhar, usa o limitador em memoria como fallback para nao
//   deixar a aplicacao indisponivel.

const crypto = require("crypto");

let sequenciaLimitadores = 0;
const MAXIMO_CHAVES_POR_LIMITADOR = 10000;

function modoBancoAtivo(explicito, poolInformado) {
  if (typeof explicito === "boolean") {
    return explicito;
  }

  if (poolInformado) {
    return true;
  }

  const configurado = String(process.env.RATE_LIMIT_STORE || "")
    .trim()
    .toLowerCase();

  if (configurado === "memoria" || configurado === "memory") {
    return false;
  }

  if (configurado === "mysql" || configurado === "banco" || configurado === "db") {
    return true;
  }

  return process.env.NODE_ENV === "production";
}

function criarArmazenamentoMemoria() {
  const janelas = new Map();
  let ultimaLimpeza = Date.now();

  function limpar(agora) {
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

  return function consumir(chave, max, janelaMs, agora) {
    limpar(agora);

    if (!janelas.has(chave) && janelas.size >= MAXIMO_CHAVES_POR_LIMITADOR) {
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

    registro.contagem += 1;

    return {
      contagem: registro.contagem,
      restanteMs: Math.max(registro.resetEm - agora, 0),
    };
  };
}

function definirHeaders(res, max, contagem, restanteMs) {
  res.setHeader("RateLimit-Limit", String(max));
  res.setHeader("RateLimit-Remaining", String(Math.max(max - contagem, 0)));
  res.setHeader("RateLimit-Reset", String(Math.ceil(restanteMs / 1000)));
}

function responderBloqueado(res, mensagem, restanteMs) {
  res.setHeader("Retry-After", String(Math.max(Math.ceil(restanteMs / 1000), 1)));

  return res.status(429).json({
    erro: mensagem || "Muitas requisições. Tente novamente mais tarde.",
  });
}

function hashChave(chave) {
  return crypto.createHash("sha256").update(chave).digest("hex");
}

function criarLimitador({
  max,
  janelaMs,
  mensagem,
  obterIdentificador,
  nome,
  pool: poolInformado,
  usarBanco,
}) {
  const identificador = nome || `limitador-${++sequenciaLimitadores}`;
  const memoria = criarArmazenamentoMemoria();
  const persistente = modoBancoAtivo(usarBanco, poolInformado);
  let avisouFalhaBanco = false;
  let ultimaLimpezaBanco = 0;

  function aplicarMemoria(req, res, next, identidade) {
    const agora = Date.now();
    const chave = `${identificador}:${identidade}`;
    const resultado = memoria(chave, max, janelaMs, agora);

    definirHeaders(res, max, resultado.contagem, resultado.restanteMs);

    if (resultado.contagem > max) {
      return responderBloqueado(res, mensagem, resultado.restanteMs);
    }

    return next();
  }

  function obterPool() {
    if (poolInformado) {
      return poolInformado;
    }

    return require("../database").pool;
  }

  async function aplicarNoBanco(req, res, next, identidade) {
    const { registrarAviso } = require("../utils/logger");
    const agora = Date.now();
    const resetEm = new Date(agora + janelaMs);
    const chaveHash = hashChave(`${identificador}:${identidade}`);
    const poolBanco = obterPool();

    await poolBanco.execute(
      `INSERT INTO rate_limits (chave_hash, contador, reset_em, atualizado_em)
       VALUES (?, 1, ?, NOW(3))
       ON DUPLICATE KEY UPDATE
         \`contador\` = IF(reset_em <= NOW(3), 1, contador + 1),
         reset_em = IF(reset_em <= NOW(3), VALUES(reset_em), reset_em),
         atualizado_em = NOW(3)`,
      [chaveHash, resetEm],
    );

    const [linhas] = await poolBanco.execute(
      `SELECT contador,
              TIMESTAMPDIFF(MICROSECOND, NOW(3), reset_em) AS restante_us
       FROM rate_limits
       WHERE chave_hash = ?`,
      [chaveHash],
    );

    if (!linhas || linhas.length === 0) {
      throw new Error("Registro de rate limit nao encontrado apos upsert.");
    }

    const contagem = Number(linhas[0].contador);
    const restanteMs = Math.max(Number(linhas[0].restante_us) / 1000, 0);

    definirHeaders(res, max, contagem, restanteMs);

    if (contagem > max) {
      return responderBloqueado(res, mensagem, restanteMs);
    }

    if (Date.now() - ultimaLimpezaBanco > 60 * 1000) {
      ultimaLimpezaBanco = Date.now();
      poolBanco
        .execute(
          `DELETE FROM rate_limits
           WHERE reset_em < DATE_SUB(NOW(3), INTERVAL 1 HOUR)
           LIMIT 200`,
        )
        .catch(() => {});
    }

    return next();
  }

  return function limitar(req, res, next) {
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

    if (!persistente) {
      return aplicarMemoria(req, res, next, identidade);
    }

    return aplicarNoBanco(req, res, next, identidade).catch((erro) => {
      const { registrarAviso } = require("../utils/logger");

      if (!avisouFalhaBanco) {
        avisouFalhaBanco = true;
        registrarAviso(
          "rate-limit",
          `Banco indisponivel; usando fallback em memoria (${erro && erro.code ? erro.code : "erro"}).`,
        );
      }

      return aplicarMemoria(req, res, next, identidade);
    });
  };
}

module.exports = { criarLimitador, hashChave };
