// Tratamento global de erros da API (inclui JSON inválido, payload grande e
// erros assíncronos).

const { ErroValidacao } = require("../utils/erros");
const { redigirSegredos } = require("./agente-seguranca");

function descreverErroSeguro(erro) {
  if (!erro || typeof erro !== "object") {
    return redigirSegredos(String(erro || "erro desconhecido")).slice(0, 300);
  }

  const partes = [erro.name || "Error"];

  if (erro.code) {
    partes.push(`code=${String(erro.code).slice(0, 60)}`);
  }

  if (erro.message) {
    partes.push(redigirSegredos(String(erro.message)).slice(0, 300));
  }

  return partes.join(": ");
}

function tratarErros(erro, req, res, next) {
  if (res.headersSent) {
    return next(erro);
  }

  if (
    erro &&
    (erro.type === "entity.too.large" ||
      erro.status === 413 ||
      erro.statusCode === 413)
  ) {
    return res.status(413).json({
      erro: "Requisição muito grande.",
    });
  }

  if (
    (erro instanceof SyntaxError && erro.status === 400 && "body" in erro) ||
    (erro && erro.type === "entity.parse.failed")
  ) {
    return res.status(400).json({
      erro: "JSON inválido na requisição.",
    });
  }

  if (erro instanceof ErroValidacao) {
    return res.status(erro.status || 400).json({
      erro: erro.message,
    });
  }

  console.error("Erro não tratado:", descreverErroSeguro(erro));

  return res.status(500).json({
    erro: "Erro interno do servidor.",
  });
}

module.exports = { tratarErros };
