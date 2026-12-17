const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { pool } = require("../database");

const router = express.Router();

const categoriasPadrao = [
  ["Salário", "receita"],
  ["Freelance", "receita"],
  ["Negócios", "receita"],
  ["Rendimentos", "receita"],
  ["Outras receitas", "receita"],
  ["Alimentação", "despesa"],
  ["Moradia", "despesa"],
  ["Transporte", "despesa"],
  ["Saúde", "despesa"],
  ["Educação", "despesa"],
  ["Lazer", "despesa"],
  ["Assinaturas", "despesa"],
  ["Compras", "despesa"],
  ["Outras despesas", "despesa"],
];

function criarSessao(usuario, res) {
  const token = jwt.sign(
    {
      id_usuario: usuario.id_usuario,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: "1d",
    },
  );

  res.cookie("sessao", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 24 * 60 * 60 * 1000,
  });
}

// CADASTRO
router.post("/cadastro", async (req, res) => {
  const { nome, email, senha } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({
      erro: "Preencha todos os campos.",
    });
  }

  if (
    nome.trim().length > 100 ||
    email.trim().length > 150 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return res.status(400).json({
      erro: "Informe um nome e um e-mail válidos.",
    });
  }

  if (senha.length < 8 || senha.length > 72) {
    return res.status(400).json({
      erro: "A senha deve ter entre 8 e 72 caracteres.",
    });
  }

  const conexao = await pool.getConnection();

  try {
    await conexao.beginTransaction();

    const [existente] = await conexao.execute(
      "SELECT id_usuario FROM usuarios WHERE email = ?",
      [email.trim().toLowerCase()],
    );

    if (existente.length > 0) {
      await conexao.rollback();

      return res.status(409).json({
        erro: "Este e-mail já está cadastrado.",
      });
    }

    const senhaHash = await bcrypt.hash(senha, 12);

    const [resultado] = await conexao.execute(
      `INSERT INTO usuarios (nome, email, senha_hash)
             VALUES (?, ?, ?)`,
      [nome.trim(), email.trim().toLowerCase(), senhaHash],
    );

    const idUsuario = resultado.insertId;

    for (const [nomeCategoria, tipo] of categoriasPadrao) {
      await conexao.execute(
        `INSERT INTO categorias
                 (id_usuario, nome, tipo, padrao)
                 VALUES (?, ?, ?, TRUE)`,
        [idUsuario, nomeCategoria, tipo],
      );
    }

    await conexao.commit();

    criarSessao(
      {
        id_usuario: idUsuario,
      },
      res,
    );

    res.status(201).json({
      mensagem: "Cadastro realizado com sucesso!",
      usuario: {
        id_usuario: idUsuario,
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
      },
    });
  } catch (erro) {
    await conexao.rollback();

    console.error(erro);

    res.status(500).json({
      erro: "Não foi possível realizar o cadastro.",
    });
  } finally {
    conexao.release();
  }
});

// LOGIN
router.post("/login", async (req, res) => {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res.status(400).json({
      erro: "Informe e-mail e senha.",
    });
  }

  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email, senha_hash
             FROM usuarios
             WHERE email = ? AND status = 'ativo'`,
      [email.trim().toLowerCase()],
    );

    if (usuarios.length === 0) {
      return res.status(401).json({
        erro: "E-mail ou senha incorretos.",
      });
    }

    const usuario = usuarios[0];

    const senhaCorreta = await bcrypt.compare(senha, usuario.senha_hash);

    if (!senhaCorreta) {
      return res.status(401).json({
        erro: "E-mail ou senha incorretos.",
      });
    }

    criarSessao(usuario, res);

    res.json({
      mensagem: "Login realizado com sucesso!",
      usuario: {
        id_usuario: usuario.id_usuario,
        nome: usuario.nome,
        email: usuario.email,
      },
    });
  } catch (erro) {
    console.error(erro);

    res.status(500).json({
      erro: "Erro ao realizar login.",
    });
  }
});

// VERIFICAR SESSAO
router.get("/me", verificarSessao, async (req, res) => {
  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email
             FROM usuarios
             WHERE id_usuario = ? AND status = 'ativo'`,
      [req.usuario.id_usuario],
    );

    if (usuarios.length === 0) {
      return res.status(401).json({
        erro: "Usuário não encontrado.",
      });
    }

    res.json({
      usuario: usuarios[0],
    });
  } catch (erro) {
    res.status(500).json({
      erro: "Erro ao consultar usuário.",
    });
  }
});

// LOGOUT
router.post("/logout", (req, res) => {
  res.clearCookie("sessao", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  });

  res.json({
    mensagem: "Sessão encerrada.",
  });
});

function verificarSessao(req, res, next) {
  const token = req.cookies.sessao;

  if (!token) {
    return res.status(401).json({
      erro: "Faça login para continuar.",
    });
  }

  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET);

    next();
  } catch (erro) {
    return res.status(401).json({
      erro: "Sessão inválida ou expirada.",
    });
  }
}

module.exports = {
  router,
  verificarSessao,
};
