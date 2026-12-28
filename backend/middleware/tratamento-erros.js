// Tratamento global de erros da API (inclui JSON inválido, payload grande e
// erros assíncronos).

const { ErroValidacao } = require("../utils/erros");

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

  console.error("Erro não tratado:", erro);

  return res.status(500).json({
    erro: "Erro interno do servidor.",
  });
}

module.exports = { tratarErros };
