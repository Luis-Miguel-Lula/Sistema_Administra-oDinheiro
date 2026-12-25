// Tratamento global de erros da API (inclui JSON inválido e erros assíncronos).

function tratarErros(erro, req, res, next) {
  if (erro instanceof SyntaxError && erro.status === 400 && "body" in erro) {
    return res.status(400).json({
      erro: "JSON inválido na requisição.",
    });
  }

  console.error("Erro não tratado:", erro);

  return res.status(500).json({
    erro: "Erro interno do servidor.",
  });
}

module.exports = { tratarErros };
