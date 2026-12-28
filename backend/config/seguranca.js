// Validação da chave de assinatura dos tokens de sessão.

const PLACEHOLDERS_CONHECIDOS = [
  "coloque_uma_chave_aleatoria_grande_e_secreta",
  "coloque_uma_chave_secreta",
  "troque_esta_chave",
  "change_me",
  "replace_me",
  "sua_chave_secreta",
  "jwt_secret",
];

function validarJwtSecret(secret) {
  if (typeof secret !== "string" || secret.length < 32) {
    return false;
  }

  const normalizado = secret
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");

  return !PLACEHOLDERS_CONHECIDOS.some((placeholder) =>
    normalizado.includes(placeholder),
  );
}

function normalizarUrlAplicacao(valor) {
  if (typeof valor !== "string") {
    return null;
  }

  const texto = valor.trim();

  if (!texto) {
    return null;
  }

  try {
    const url = new URL(texto);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    return url.origin;
  } catch (erro) {
    return null;
  }
}

module.exports = { validarJwtSecret, normalizarUrlAplicacao };
