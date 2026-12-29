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

// Interpreta a variável TRUST_PROXY para configurar o Express atrás de um
// proxy reverso confiável (necessário para req.ip e req.protocol corretos).
// Valores aceitos: vazio/false/0/off (desligado), true/on (confia em todos,
// usar somente em rede controlada), número de saltos (ex.: 1), loopback,
// linklocal, uniquelocal ou lista de IPs/sub-redes separada por vírgula.
function interpretarTrustProxy(valor) {
  if (valor === undefined || valor === null) {
    return false;
  }

  const texto = String(valor).trim();

  if (!texto || /^(false|0|off|nao|não)$/i.test(texto)) {
    return false;
  }

  if (/^(true|on|sim)$/i.test(texto)) {
    return true;
  }

  if (/^\d+$/.test(texto)) {
    const saltos = Number(texto);
    return Number.isSafeInteger(saltos) && saltos > 0 ? saltos : false;
  }

  return texto;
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

module.exports = {
  validarJwtSecret,
  normalizarUrlAplicacao,
  interpretarTrustProxy,
};
