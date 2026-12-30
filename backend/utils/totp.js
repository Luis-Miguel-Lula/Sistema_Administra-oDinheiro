// Implementacao propria e sem dependencias de TOTP (RFC 6238 / HOTP RFC 4226)
// e de criptografia do segredo compartilhado (AES-256-GCM).

const crypto = require("crypto");

const ALFABETO_BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TAMANHO_CODIGO = 6;
const PERIODO_SEGUNDOS = 30;
const JANELA_TOLERANCIA = 1;
const EMISSOR = "Leon$";

function base32Codificar(buffer) {
  let bits = 0;
  let valor = 0;
  let saida = "";

  for (const byte of buffer) {
    valor = (valor << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      saida += ALFABETO_BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    saida += ALFABETO_BASE32[(valor << (5 - bits)) & 31];
  }

  return saida;
}

function base32Decodificar(texto) {
  const limpo = String(texto || "")
    .toUpperCase()
    .replace(/=+$/g, "")
    .replace(/\s+/g, "");

  let bits = 0;
  let valor = 0;
  const bytes = [];

  for (const caractere of limpo) {
    const indice = ALFABETO_BASE32.indexOf(caractere);

    if (indice < 0) {
      throw new Error("Segredo TOTP invalido.");
    }

    valor = (valor << 5) | indice;
    bits += 5;

    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

function gerarSegredoTotp() {
  return base32Codificar(crypto.randomBytes(20));
}

function gerarCodigoHotp(segredoBase32, contador) {
  const chave = base32Decodificar(segredoBase32);
  const mensagem = Buffer.alloc(8);
  mensagem.writeBigUInt64BE(BigInt(contador));

  const hmac = crypto
    .createHmac("sha1", chave)
    .update(mensagem)
    .digest();

  const deslocamento = hmac[hmac.length - 1] & 0x0f;
  const codigoBinario =
    ((hmac[deslocamento] & 0x7f) << 24) |
    ((hmac[deslocamento + 1] & 0xff) << 16) |
    ((hmac[deslocamento + 2] & 0xff) << 8) |
    (hmac[deslocamento + 3] & 0xff);

  return String(codigoBinario % 10 ** TAMANHO_CODIGO).padStart(
    TAMANHO_CODIGO,
    "0",
  );
}

function passoAtual(agoraMs = Date.now()) {
  return Math.floor(agoraMs / 1000 / PERIODO_SEGUNDOS);
}

function compararSeguro(a, b) {
  const bufferA = Buffer.from(String(a), "utf8");
  const bufferB = Buffer.from(String(b), "utf8");

  return (
    bufferA.length === bufferB.length &&
    crypto.timingSafeEqual(bufferA, bufferB) &&
    /^\d{6}$/.test(String(a))
  );
}

// Retorna o passo TOTP aceito (para impedir reutilizacao do mesmo codigo) ou
// null quando o codigo nao confere.
function verificarCodigoTotp(segredoBase32, codigo, opcoes = {}) {
  const texto = String(codigo || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(texto)) {
    return null;
  }

  const agoraMs =
    typeof opcoes.agoraMs === "number" ? opcoes.agoraMs : Date.now();
  const passo = passoAtual(agoraMs);
  const ultimoPasso =
    Number.isSafeInteger(opcoes.ultimoPasso) ? opcoes.ultimoPasso : null;

  for (let delta = -JANELA_TOLERANCIA; delta <= JANELA_TOLERANCIA; delta += 1) {
    const candidato = passo + delta;

    if (ultimoPasso !== null && candidato <= ultimoPasso) {
      continue;
    }

    if (compararSeguro(gerarCodigoHotp(segredoBase32, candidato), texto)) {
      return candidato;
    }
  }

  return null;
}

function montarUriTotp({ segredo, email }) {
  const rotulo = encodeURIComponent(`${EMISSOR}:${email || "conta"}`);
  const parametros = new URLSearchParams({
    secret: segredo,
    issuer: EMISSOR,
    algorithm: "SHA1",
    digits: String(TAMANHO_CODIGO),
    period: String(PERIODO_SEGUNDOS),
  });

  return `otpauth://totp/${rotulo}?${parametros.toString()}`;
}

function derivarChaveTotp(env = process.env) {
  const material =
    (env.TOTP_ENCRYPTION_KEY && env.TOTP_ENCRYPTION_KEY.trim()) ||
    (env.JWT_SECRET && env.JWT_SECRET.trim()) ||
    "";

  if (!material) {
    throw new Error("Chave de criptografia do 2FA nao configurada.");
  }

  return crypto.createHash("sha256").update(material, "utf8").digest();
}

function criptografarSegredoTotp(segredo, env = process.env) {
  const iv = crypto.randomBytes(12);
  const cifra = crypto.createCipheriv("aes-256-gcm", derivarChaveTotp(env), iv);
  const conteudo = Buffer.concat([
    cifra.update(String(segredo), "utf8"),
    cifra.final(),
  ]);
  const tag = cifra.getAuthTag();

  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    conteudo.toString("base64url"),
  ].join(":");
}

function descriptografarSegredoTotp(valor, env = process.env) {
  const partes = String(valor || "").split(":");

  if (partes.length !== 4 || partes[0] !== "v1") {
    throw new Error("Segredo TOTP armazenado em formato invalido.");
  }

  const iv = Buffer.from(partes[1], "base64url");
  const tag = Buffer.from(partes[2], "base64url");
  const conteudo = Buffer.from(partes[3], "base64url");

  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Segredo TOTP armazenado em formato invalido.");
  }

  const decifra = crypto.createDecipheriv(
    "aes-256-gcm",
    derivarChaveTotp(env),
    iv,
  );
  decifra.setAuthTag(tag);

  return Buffer.concat([decifra.update(conteudo), decifra.final()]).toString(
    "utf8",
  );
}

function gerarCodigosRecuperacao(quantidade = 10) {
  const codigos = [];

  for (let i = 0; i < quantidade; i += 1) {
    const bruto = crypto.randomBytes(10).toString("hex").toUpperCase();
    codigos.push(bruto.match(/.{1,5}/g).join("-"));
  }

  return codigos;
}

function normalizarCodigoRecuperacao(codigo) {
  return String(codigo || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function hashCodigoRecuperacao(codigo) {
  const normalizado = normalizarCodigoRecuperacao(codigo);
  return crypto
    .createHash("sha256")
    .update(`recuperacao-2fa:${normalizado}`)
    .digest("hex");
}

function hashCodigosRecuperacao(codigos) {
  return JSON.stringify(codigos.map(hashCodigoRecuperacao));
}

// Consome um codigo de recuperacao. Retorna a nova lista serializada (ou null)
// e um booleano indicando se o codigo era valido.
function consumirCodigoRecuperacao(listaSerializada, codigo) {
  let hashes;

  try {
    hashes = JSON.parse(listaSerializada || "[]");
  } catch (erro) {
    return { valido: false, restantes: null };
  }

  if (!Array.isArray(hashes)) {
    return { valido: false, restantes: null };
  }

  const alvo = hashCodigoRecuperacao(codigo);
  const indice = hashes.findIndex((hash) => {
    if (typeof hash !== "string") {
      return false;
    }

    const a = Buffer.from(hash, "utf8");
    const b = Buffer.from(alvo, "utf8");

    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });

  if (indice < 0) {
    return { valido: false, restantes: null };
  }

  hashes.splice(indice, 1);

  return { valido: true, restantes: JSON.stringify(hashes) };
}

module.exports = {
  base32Codificar,
  base32Decodificar,
  gerarSegredoTotp,
  gerarCodigoHotp,
  passoAtual,
  verificarCodigoTotp,
  montarUriTotp,
  criptografarSegredoTotp,
  descriptografarSegredoTotp,
  gerarCodigosRecuperacao,
  hashCodigosRecuperacao,
  consumirCodigoRecuperacao,
  normalizarCodigoRecuperacao,
};
