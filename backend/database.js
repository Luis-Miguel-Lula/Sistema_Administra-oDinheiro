const fs = require("fs");
const mysql = require("mysql2/promise");
require("dotenv").config();

const VALORES_FALSOS = new Set(["", "0", "false", "off", "no", "nao", "não", "disabled", "disable"]);

// Monta a configuração de TLS do MySQL a partir das variáveis de ambiente.
// DB_SSL=true/required habilita TLS validando o certificado do servidor;
// DB_SSL_CA aponta para o certificado CA (PEM); DB_SSL_REJECT_UNAUTHORIZED=false
// só deve ser usado como último recurso em ambientes controlados.
function obterSslBanco(env = process.env) {
  const valor = String(env.DB_SSL || "").trim().toLowerCase();

  if (VALORES_FALSOS.has(valor)) {
    return undefined;
  }

  const rejeitarTexto = String(
    env.DB_SSL_REJECT_UNAUTHORIZED === undefined
      ? "true"
      : env.DB_SSL_REJECT_UNAUTHORIZED,
  )
    .trim()
    .toLowerCase();

  const ssl = {
    rejectUnauthorized: !["0", "false", "no", "off", "nao", "não"].includes(
      rejeitarTexto,
    ),
  };

  const caminhoCa = String(env.DB_SSL_CA || "").trim();

  if (caminhoCa) {
    ssl.ca = fs.readFileSync(caminhoCa, "utf8");
  }

  return ssl;
}

function obterConfiguracaoBanco(env = process.env) {
  const porta = Number(env.DB_PORT || 3306);
  const configuracao = {
    host: env.DB_HOST,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    port: Number.isInteger(porta) ? porta : 3306,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  };

  const ssl = obterSslBanco(env);

  if (ssl) {
    configuracao.ssl = ssl;
  }

  return configuracao;
}

// Valida as variáveis obrigatórias antes de abrir conexões.
function validarConfiguracaoBanco(env = process.env) {
  const problemas = [];

  for (const nome of ["DB_HOST", "DB_USER", "DB_NAME"]) {
    if (typeof env[nome] !== "string" || !env[nome].trim()) {
      problemas.push(`${nome} não configurada.`);
    }
  }

  const porta = Number(env.DB_PORT || 3306);

  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    problemas.push("DB_PORT deve ser um número entre 1 e 65535.");
  }

  if (
    env.NODE_ENV === "production" &&
    (typeof env.DB_PASSWORD !== "string" || !env.DB_PASSWORD)
  ) {
    problemas.push("DB_PASSWORD é obrigatória em produção.");
  }

  return problemas;
}

const pool = mysql.createPool(obterConfiguracaoBanco(process.env));

async function testarConexao() {
  const problemas = validarConfiguracaoBanco(process.env);

  if (problemas.length > 0) {
    throw new Error(`Configuração do banco inválida: ${problemas.join(" ")}`);
  }

  try {
    const conexao = await pool.getConnection();

    console.log("MySQL conectado com sucesso!");

    conexao.release();
  } catch (erro) {
    console.error("Erro ao conectar ao MySQL:", erro.message);
    throw erro;
  }
}

module.exports = {
  pool,
  testarConexao,
  validarConfiguracaoBanco,
  obterConfiguracaoBanco,
  obterSslBanco,
};
