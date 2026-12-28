// Funções auxiliares de validação de entrada (tipos, limites e IDs).

function idPositivo(valor) {
  if (typeof valor === "number") {
    return Number.isSafeInteger(valor) && valor > 0 ? valor : null;
  }

  if (typeof valor === "string") {
    const texto = valor.trim();

    if (!/^[1-9]\d{0,9}$/.test(texto)) {
      return null;
    }

    const numero = Number(texto);

    return Number.isSafeInteger(numero) ? numero : null;
  }

  return null;
}

function idOpcional(valor) {
  if (valor === undefined || valor === null || valor === "") {
    return { ok: true, valor: null };
  }

  const id = idPositivo(valor);

  if (id === null) {
    return { ok: false, valor: null };
  }

  return { ok: true, valor: id };
}

function textoObrigatorio(valor, maximo) {
  if (typeof valor !== "string") {
    return null;
  }

  const texto = valor.trim();

  if (!texto || texto.length > maximo) {
    return null;
  }

  return texto;
}

function textoOpcional(valor, maximo) {
  if (valor === undefined || valor === null) {
    return { ok: true, valor: null };
  }

  if (typeof valor !== "string") {
    return { ok: false, valor: null };
  }

  const texto = valor.trim();

  if (texto.length > maximo) {
    return { ok: false, valor: null };
  }

  return { ok: true, valor: texto || null };
}

function numeroOuTextoNumerico(valor) {
  return (
    (typeof valor === "number" && Number.isFinite(valor)) ||
    typeof valor === "string"
  );
}

function inteiroEntre(valor, minimo, maximo) {
  if (typeof valor === "number") {
    return Number.isInteger(valor) && valor >= minimo && valor <= maximo;
  }

  if (typeof valor === "string") {
    const texto = valor.trim();

    if (!/^\d+$/.test(texto)) {
      return false;
    }

    const numero = Number(texto);

    return Number.isInteger(numero) && numero >= minimo && numero <= maximo;
  }

  return false;
}

module.exports = {
  idPositivo,
  idOpcional,
  textoObrigatorio,
  textoOpcional,
  numeroOuTextoNumerico,
  inteiroEntre,
};
