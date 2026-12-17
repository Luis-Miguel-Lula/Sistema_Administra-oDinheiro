const mysql = require("mysql2/promise");
require("dotenv").config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),

  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

async function testarConexao() {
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
};
