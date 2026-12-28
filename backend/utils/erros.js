// Erro de validação/negócio que pode ser exibido ao cliente com segurança.
class ErroValidacao extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.name = "ErroValidacao";
    this.status = status;
  }
}

module.exports = { ErroValidacao };
