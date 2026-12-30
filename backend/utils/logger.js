// Logger centralizado do backend. Nunca imprime objetos de erro brutos:
// registra apenas nome, codigo e mensagem redigida/truncada. Valores de
// variaveis de ambiente sensiveis sao removidos antes de qualquer saida.

const { redigirSegredos } = require("../middleware/agente-seguranca");

function descreverErroSeguro(erro) {
  if (!erro || typeof erro !== "object") {
    return redigirSegredos(String(erro || "erro desconhecido")).slice(0, 400);
  }

  const partes = [erro.name || "Error"];

  if (erro.code) {
    partes.push(`code=${String(erro.code).slice(0, 60)}`);
  }

  if (erro.message) {
    partes.push(
      redigirSegredos(String(erro.message).replace(/[\r\n\t]+/g, " ")).slice(
        0,
        400,
      ),
    );
  }

  return partes.join(": ");
}

function limparTexto(texto) {
  return redigirSegredos(String(texto || "").replace(/[\r\n\t]+/g, " "))
    .slice(0, 500);
}

function registrarErro(contexto, erro) {
  console.error(`[${limparTexto(contexto)}] ${descreverErroSeguro(erro)}`);
}

function registrarAviso(contexto, detalhe) {
  console.warn(
    detalhe === undefined
      ? `[${limparTexto(contexto)}]`
      : `[${limparTexto(contexto)}] ${limparTexto(detalhe)}`,
  );
}

function registrarInfo(mensagem) {
  console.log(limparTexto(mensagem));
}

module.exports = {
  descreverErroSeguro,
  registrarErro,
  registrarAviso,
  registrarInfo,
};
