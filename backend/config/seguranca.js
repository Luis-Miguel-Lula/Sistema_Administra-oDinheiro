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

module.exports = { validarJwtSecret };
