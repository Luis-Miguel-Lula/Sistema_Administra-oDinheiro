const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { Resend } = require("resend");
const { pool } = require("../database");
const { criarLimitador } = require("../middleware/rate-limit");

const router = express.Router();

const limiteLogin = criarLimitador({
  max: 10,
  janelaMs: 15 * 60 * 1000,
  mensagem: "Muitas tentativas de login. Aguarde alguns minutos.",
});

const limiteCadastro = criarLimitador({
  max: 5,
  janelaMs: 60 * 60 * 1000,
  mensagem: "Muitas tentativas de cadastro. Tente novamente mais tarde.",
});

const limiteRecuperacao = criarLimitador({
  max: 5,
  janelaMs: 60 * 60 * 1000,
  mensagem: "Muitas solicitações de recuperação. Tente novamente mais tarde.",
});

const limiteRedefinicao = criarLimitador({
  max: 10,
  janelaMs: 15 * 60 * 1000,
  mensagem: "Muitas tentativas de redefinição. Aguarde alguns minutos.",
});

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

function validarEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// CADASTRO
router.post("/cadastro", limiteCadastro, async (req, res) => {
  const { nome, email, senha } = req.body;

  if (!nome || !email || !senha) {
    return res.status(400).json({
      erro: "Preencha todos os campos.",
    });
  }

  if (
    nome.trim().length > 100 ||
    email.trim().length > 150 ||
    !validarEmail(email.trim())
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
router.post("/login", limiteLogin, async (req, res) => {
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

// ESQUECI MINHA SENHA
router.post("/esqueci-senha", limiteRecuperacao, async (req, res) => {
  const { email } = req.body;

  if (!email || !validarEmail(email.trim())) {
    return res.status(400).json({
      erro: "Informe um e-mail válido.",
    });
  }

  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM) {
    console.error("Configuração do Resend não encontrada.");

    return res.status(500).json({
      erro: "Serviço de e-mail não configurado.",
    });
  }

  const emailNormalizado = email.trim().toLowerCase();

  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email
       FROM usuarios
       WHERE email = ? AND status = 'ativo'`,
      [emailNormalizado],
    );

    // A resposta é igual para e-mails cadastrados e não cadastrados.
    if (usuarios.length === 0) {
      return res.json({
        mensagem:
          "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
      });
    }

    const usuario = usuarios[0];

    // Gera um token aleatório.
    const token = crypto.randomBytes(32).toString("hex");

    // Guarda somente o hash do token no banco.
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    // O token expira em 30 minutos.
    await pool.execute(
      `DELETE FROM tokens_recuperacao_senha
       WHERE id_usuario = ?
       AND data_utilizacao IS NULL`,
      [usuario.id_usuario],
    );

    await pool.execute(
      `INSERT INTO tokens_recuperacao_senha
       (id_usuario, token_hash, data_expiracao)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))`,
      [usuario.id_usuario, tokenHash],
    );

    const enderecoAplicacao = process.env.APP_URL.replace(/\/+$/, "");

    const linkRecuperacao = `${enderecoAplicacao}/redefinir-senha.html?token=${token}`;

    const resend = new Resend(process.env.RESEND_API_KEY);

    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM,
      to: [usuario.email],
      subject: "Recuperação de senha - Minha Gestão Financeira",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 25px; color: #26332b;">
          <h2 style="color: #166534;">Minha Gestão Financeira</h2>

          <p>Olá, ${usuario.nome.replace(/[&<>"']/g, "")}!</p>

          <p>Recebemos uma solicitação para redefinir a senha da sua conta.</p>

          <p>Para criar uma nova senha, clique no botão abaixo:</p>

          <p style="margin: 30px 0;">
            <a
              href="${linkRecuperacao}"
              style="background: #166534; color: white; padding: 14px 22px; text-decoration: none; border-radius: 8px;"
            >
              Redefinir minha senha
            </a>
          </p>

          <p>Este link expira em 30 minutos e só pode ser utilizado uma vez.</p>

          <p>Se você não solicitou essa alteração, ignore este e-mail.</p>

          <hr style="border: none; border-top: 1px solid #ddd; margin-top: 30px;">

          <p style="font-size: 12px; color: #78847b;">
            Minha Gestão Financeira
          </p>
        </div>
      `,
    });

    if (error) {
      await pool.execute(
        `DELETE FROM tokens_recuperacao_senha
         WHERE token_hash = ?`,
        [tokenHash],
      );

      console.error("Erro do Resend:", error);

      return res.status(500).json({
        erro: "Não foi possível enviar o e-mail de recuperação.",
      });
    }

    res.json({
      mensagem:
        "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
    });
  } catch (erro) {
    console.error("Erro na recuperação de senha:", erro);

    res.status(500).json({
      erro: "Não foi possível processar a solicitação.",
    });
  }
});

// REDEFINIR SENHA
router.post("/redefinir-senha", limiteRedefinicao, async (req, res) => {
  const { token, senha } = req.body;

  if (!token || !senha) {
    return res.status(400).json({
      erro: "Informe o token e a nova senha.",
    });
  }

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({
      erro: "Link de recuperação inválido ou expirado.",
    });
  }

  if (senha.length < 8 || senha.length > 72) {
    return res.status(400).json({
      erro: "A senha deve ter entre 8 e 72 caracteres.",
    });
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  const conexao = await pool.getConnection();

  try {
    await conexao.beginTransaction();

    const [tokens] = await conexao.execute(
      `SELECT t.id_token, t.id_usuario
       FROM tokens_recuperacao_senha t
       INNER JOIN usuarios u
         ON u.id_usuario = t.id_usuario
       WHERE t.token_hash = ?
         AND t.data_expiracao > NOW()
         AND t.data_utilizacao IS NULL
         AND u.status = 'ativo'
       FOR UPDATE`,
      [tokenHash],
    );

    if (tokens.length === 0) {
      await conexao.rollback();

      return res.status(400).json({
        erro: "Link de recuperação inválido ou expirado.",
      });
    }

    const registro = tokens[0];

    const senhaHash = await bcrypt.hash(senha, 12);

    await conexao.execute(
      `UPDATE usuarios
       SET senha_hash = ?
       WHERE id_usuario = ?`,
      [senhaHash, registro.id_usuario],
    );

    await conexao.execute(
      `UPDATE tokens_recuperacao_senha
       SET data_utilizacao = NOW()
       WHERE id_token = ?`,
      [registro.id_token],
    );

    // Invalida também os outros tokens de recuperação do usuário.
    await conexao.execute(
      `DELETE FROM tokens_recuperacao_senha
       WHERE id_usuario = ?
       AND id_token <> ?`,
      [registro.id_usuario, registro.id_token],
    );

    await conexao.commit();

    res.json({
      mensagem:
        "Senha redefinida com sucesso! Você já pode entrar com sua nova senha.",
    });
  } catch (erro) {
    await conexao.rollback();

    console.error("Erro ao redefinir senha:", erro);

    res.status(500).json({
      erro: "Não foi possível redefinir sua senha.",
    });
  } finally {
    conexao.release();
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

// VERIFICAR SESSAO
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
