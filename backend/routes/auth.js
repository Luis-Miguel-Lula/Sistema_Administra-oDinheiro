const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { Resend } = require("resend");
const { pool } = require("../database");
const { criarLimitador } = require("../middleware/rate-limit");
const { normalizarUrlAplicacao } = require("../config/seguranca");
const { VERSAO_TERMOS } = require("../config/legal");
const { escaparHtml } = require("../utils/html");
const { senhaValida, senhaDentroDoLimite } = require("../utils/validacao");

const router = express.Router();

const ALGORITMO_JWT = "HS256";

// Hash fictício válido (bcrypt, custo 12) usado para manter o tempo de
// resposta do login semelhante quando o e-mail informado não existe
// (mitiga enumeração de usuários). A senha original é aleatória e desconhecida.
const HASH_SENHA_FICTICIO =
  "$2b$12$ikhWbN.xqm0RwQptQPsts.WD7j.4sNeeKulsh94MRq.LgBcf3NW9.";

const limiteLogin = criarLimitador({
  max: 10,
  janelaMs: 15 * 60 * 1000,
  mensagem: "Muitas tentativas de login. Aguarde alguns minutos.",
});

// Limite adicional por conta, para dificultar ataques distribuídos de força
// bruta contra um mesmo e-mail a partir de vários IPs.
const limiteLoginConta = criarLimitador({
  max: 20,
  janelaMs: 15 * 60 * 1000,
  mensagem:
    "Muitas tentativas de login para esta conta. Aguarde alguns minutos.",
  obterIdentificador: (req) => {
    const email =
      req.body && typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    return email ? `email:${email}` : null;
  },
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

function termosAceitos(usuario) {
  return Boolean(
    usuario &&
      usuario.termos_aceitos_em &&
      usuario.termos_versao === VERSAO_TERMOS,
  );
}

function descreverTermos(usuario) {
  return {
    versaoAtual: VERSAO_TERMOS,
    pendente: !termosAceitos(usuario),
    aceitoEm: (usuario && usuario.termos_aceitos_em) || null,
    versaoAceita: (usuario && usuario.termos_versao) || null,
  };
}

// Impressão digital do hash da senha incluída no JWT. Quando a senha muda,
// o hash muda e os tokens antigos deixam de ser aceitos.
function gerarImpressaoSenha(senhaHash) {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET || "")
    .update(String(senhaHash || ""))
    .digest("hex");
}

function impressoesIguais(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  const bufferA = Buffer.from(a, "utf8");
  const bufferB = Buffer.from(b, "utf8");

  return (
    bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB)
  );
}

function criarSessao(usuario, res) {
  const versao = Number.isInteger(usuario.sessao_versao)
    ? usuario.sessao_versao
    : 0;

  const token = jwt.sign(
    {
      id_usuario: usuario.id_usuario,
      imp: gerarImpressaoSenha(usuario.senha_hash),
      versao,
    },
    process.env.JWT_SECRET,
    {
      algorithm: ALGORITMO_JWT,
      expiresIn: "1d",
    },
  );

  res.cookie("sessao", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 24 * 60 * 60 * 1000,
  });
}

function validarEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function fazerRollbackSeguro(conexao) {
  if (!conexao) {
    return;
  }

  try {
    await conexao.rollback();
  } catch (erro) {
    // Mantém o erro original.
  }
}

// CADASTRO
router.post("/cadastro", limiteCadastro, async (req, res) => {
  const { nome, email, senha, aceiteTermos } = req.body || {};

  if (
    typeof nome !== "string" ||
    typeof email !== "string" ||
    typeof senha !== "string" ||
    !nome.trim() ||
    !email.trim() ||
    !senha
  ) {
    return res.status(400).json({
      erro: "Preencha todos os campos.",
    });
  }

  const nomeLimpo = nome.trim();
  const emailLimpo = email.trim().toLowerCase();

  if (
    nomeLimpo.length > 100 ||
    emailLimpo.length > 150 ||
    !validarEmail(emailLimpo)
  ) {
    return res.status(400).json({
      erro: "Informe um nome e um e-mail válidos.",
    });
  }

  if (!senhaValida(senha)) {
    return res.status(400).json({
      erro: "A senha deve ter entre 8 e 72 caracteres.",
    });
  }

  if (aceiteTermos !== true) {
    return res.status(400).json({
      erro: "É necessário ler e aceitar os Termos de Uso e a Política de Privacidade.",
    });
  }

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    const [existente] = await conexao.execute(
      "SELECT id_usuario FROM usuarios WHERE email = ?",
      [emailLimpo],
    );

    if (existente.length > 0) {
      await fazerRollbackSeguro(conexao);

      return res.status(409).json({
        erro: "Este e-mail já está cadastrado.",
      });
    }

    const senhaHash = await bcrypt.hash(senha, 12);

    const [resultado] = await conexao.execute(
      `INSERT INTO usuarios
         (nome, email, senha_hash, termos_aceitos_em, termos_versao)
       VALUES (?, ?, ?, NOW(), ?)`,
      [nomeLimpo, emailLimpo, senhaHash, VERSAO_TERMOS],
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
        senha_hash: senhaHash,
        sessao_versao: 0,
      },
      res,
    );

    res.status(201).json({
      mensagem: "Cadastro realizado com sucesso!",
      usuario: {
        id_usuario: idUsuario,
        nome: nomeLimpo,
        email: emailLimpo,
      },
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro && erro.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        erro: "Este e-mail já está cadastrado.",
      });
    }

    console.error(erro);

    return res.status(500).json({
      erro: "Não foi possível realizar o cadastro.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// LOGIN
router.post("/login", limiteLogin, limiteLoginConta, async (req, res) => {
  const { email, senha } = req.body || {};

  if (
    typeof email !== "string" ||
    typeof senha !== "string" ||
    !email.trim() ||
    !senha
  ) {
    return res.status(400).json({
      erro: "Informe e-mail e senha.",
    });
  }

  const emailNormalizado = email.trim().toLowerCase();

  if (emailNormalizado.length > 150 || !senhaDentroDoLimite(senha)) {
    return res.status(400).json({
      erro: "E-mail ou senha inválidos.",
    });
  }

  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email, senha_hash, sessao_versao,
              termos_aceitos_em, termos_versao
       FROM usuarios
       WHERE email = ? AND status = 'ativo'`,
      [emailNormalizado],
    );

    const usuario = usuarios[0];
    const hashComparado = usuario ? usuario.senha_hash : HASH_SENHA_FICTICIO;
    const senhaCorreta = await bcrypt.compare(senha, hashComparado);

    if (!usuario || !senhaCorreta) {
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
      termos: descreverTermos(usuario),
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
  const { email } = req.body || {};

  if (
    typeof email !== "string" ||
    !email.trim() ||
    email.trim().length > 150 ||
    !validarEmail(email.trim())
  ) {
    return res.status(400).json({
      erro: "Informe um e-mail válido.",
    });
  }

  const enderecoAplicacao = normalizarUrlAplicacao(process.env.APP_URL);

  if (
    !process.env.RESEND_API_KEY ||
    !process.env.RESEND_FROM ||
    !enderecoAplicacao
  ) {
    console.error("Configuração do Resend ou APP_URL não encontrada.");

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

    const linkRecuperacao = `${enderecoAplicacao}/redefinir-senha.html?token=${token}`;

    const resend = new Resend(process.env.RESEND_API_KEY);

    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM,
      to: [usuario.email],
      subject: "Recuperação de senha - Leon$",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 25px; color: #26332b;">
          <h2 style="color: #166534;">Leon$</h2>

          <p>Olá, ${escaparHtml(usuario.nome)}!</p>

          <p>Recebemos uma solicitação para redefinir a senha da sua conta.</p>

          <p>Para criar uma nova senha, clique no botão abaixo:</p>

          <p style="margin: 30px 0;">
            <a
              href="${escaparHtml(linkRecuperacao)}"
              style="background: #166534; color: white; padding: 14px 22px; text-decoration: none; border-radius: 8px;"
            >
              Redefinir minha senha
            </a>
          </p>

          <p>Este link expira em 30 minutos e só pode ser utilizado uma vez.</p>

          <p>Se você não solicitou essa alteração, ignore este e-mail.</p>

          <hr style="border: none; border-top: 1px solid #ddd; margin-top: 30px;">

          <p style="font-size: 12px; color: #78847b;">
            Leon$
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
  const { token, senha } = req.body || {};

  if (typeof token !== "string" || typeof senha !== "string" || !token || !senha) {
    return res.status(400).json({
      erro: "Informe o token e a nova senha.",
    });
  }

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({
      erro: "Link de recuperação inválido ou expirado.",
    });
  }

  if (!senhaValida(senha)) {
    return res.status(400).json({
      erro: "A senha deve ter entre 8 e 72 caracteres.",
    });
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  let conexao;

  try {
    conexao = await pool.getConnection();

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
      await fazerRollbackSeguro(conexao);

      return res.status(400).json({
        erro: "Link de recuperação inválido ou expirado.",
      });
    }

    const registro = tokens[0];

    const senhaHash = await bcrypt.hash(senha, 12);

    // Atualizar o hash também invalida as sessões antigas, porque a
    // impressão digital em cada JWT deixa de corresponder.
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
    await fazerRollbackSeguro(conexao);

    console.error("Erro ao redefinir senha:", erro);

    res.status(500).json({
      erro: "Não foi possível redefinir sua senha.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// SESSAO DO USUARIO (dados basicos + estado dos termos)
router.get("/me", verificarSessaoBasica, async (req, res) => {
  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email, termos_aceitos_em, termos_versao
       FROM usuarios
       WHERE id_usuario = ? AND status = 'ativo'`,
      [req.usuario.id_usuario],
    );

    if (usuarios.length === 0) {
      return res.status(401).json({
        erro: "Usuário não encontrado.",
      });
    }

    const usuario = usuarios[0];

    res.json({
      usuario: {
        id_usuario: usuario.id_usuario,
        nome: usuario.nome,
        email: usuario.email,
      },
      termos: descreverTermos(usuario),
    });
  } catch (erro) {
    console.error("Erro ao consultar usuário:", erro);

    res.status(500).json({
      erro: "Erro ao consultar usuário.",
    });
  }
});

// ACEITE DOS TERMOS DE USO E POLITICA DE PRIVACIDADE (usuario ja logado)
router.post("/aceitar-termos", verificarSessaoBasica, async (req, res) => {
  const { aceiteTermos } = req.body || {};

  if (aceiteTermos !== true) {
    return res.status(400).json({
      erro: "Confirme o aceite dos Termos de Uso e da Política de Privacidade.",
    });
  }

  try {
    await pool.execute(
      `UPDATE usuarios
       SET termos_aceitos_em = NOW(), termos_versao = ?
       WHERE id_usuario = ? AND status = 'ativo'`,
      [VERSAO_TERMOS, req.usuario.id_usuario],
    );

    const [usuarios] = await pool.execute(
      `SELECT termos_aceitos_em, termos_versao
       FROM usuarios
       WHERE id_usuario = ? AND status = 'ativo'`,
      [req.usuario.id_usuario],
    );

    if (!usuarios || usuarios.length === 0) {
      return res.status(401).json({
        erro: "Usuário não encontrado.",
      });
    }

    res.json({
      mensagem: "Termos aceitos com sucesso.",
      termos: descreverTermos(usuarios[0]),
    });
  } catch (erro) {
    console.error("Erro ao registrar aceite dos termos:", erro);

    res.status(500).json({
      erro: "Não foi possível registrar o aceite agora.",
    });
  }
});

// LOGOUT (revoga o token no servidor incrementando a versao da sessao)
router.post("/logout", async (req, res) => {
  const token = req.cookies && req.cookies.sessao;
  const payloadSessao = token ? validarTokenSessao(token) : null;

  if (payloadSessao) {
    try {
      await pool.execute(
        `UPDATE usuarios
         SET sessao_versao = sessao_versao + 1
         WHERE id_usuario = ? AND sessao_versao = ?`,
        [payloadSessao.id_usuario, payloadSessao.versao],
      );
    } catch (erro) {
      console.error("Erro ao revogar sessão:", erro);
    }
  }

  res.clearCookie("sessao", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });

  res.json({
    mensagem: "Sessão encerrada.",
  });
});

function validarPayloadSessao(payload) {
  if (
    !payload ||
    !Number.isInteger(payload.id_usuario) ||
    payload.id_usuario <= 0 ||
    typeof payload.imp !== "string" ||
    payload.imp.length !== 64
  ) {
    return null;
  }

  const versao = payload.versao === undefined ? 0 : payload.versao;

  if (!Number.isInteger(versao) || versao < 0) {
    return null;
  }

  return {
    id_usuario: payload.id_usuario,
    imp: payload.imp,
    versao,
  };
}

function validarTokenSessao(token) {
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [ALGORITMO_JWT],
    });

    return validarPayloadSessao(payload);
  } catch (erro) {
    return null;
  }
}

// VERIFICAR SESSAO BASICA (nao exige aceite dos termos)
async function verificarSessaoBasica(req, res, next) {
  const token = req.cookies && req.cookies.sessao;

  if (!token) {
    return res.status(401).json({
      erro: "Faça login para continuar.",
    });
  }

  const payloadSessao = validarTokenSessao(token);

  if (!payloadSessao) {
    return res.status(401).json({
      erro: "Sessão inválida ou expirada.",
    });
  }

  try {
    const [usuarios] = await pool.execute(
      `SELECT status, senha_hash, sessao_versao, termos_aceitos_em, termos_versao
       FROM usuarios
       WHERE id_usuario = ?`,
      [payloadSessao.id_usuario],
    );

    const usuario = usuarios && usuarios[0];
    const versaoBanco =
      usuario && Number.isInteger(usuario.sessao_versao)
        ? usuario.sessao_versao
        : 0;

    if (
      !usuario ||
      usuario.status !== "ativo" ||
      !impressoesIguais(
        payloadSessao.imp,
        gerarImpressaoSenha(usuario.senha_hash),
      ) ||
      versaoBanco !== payloadSessao.versao
    ) {
      return res.status(401).json({
        erro: "Sessão inválida ou expirada.",
      });
    }

    req.usuario = { id_usuario: payloadSessao.id_usuario };
    req.sessao = {
      versao: payloadSessao.versao,
      termosAceitos: termosAceitos(usuario),
    };
  } catch (erro) {
    return next(erro);
  }

  return next();
}

// VERIFICAR SESSAO (exige aceite da versao vigente dos termos)
function verificarSessao(req, res, next) {
  return verificarSessaoBasica(req, res, (erro) => {
    if (erro) {
      return next(erro);
    }

    if (!req.sessao || !req.sessao.termosAceitos) {
      return res.status(403).json({
        erro: "É necessário aceitar os Termos de Uso e a Política de Privacidade para continuar.",
        codigo: "TERMOS_PENDENTES",
      });
    }

    return next();
  });
}

module.exports = {
  router,
  verificarSessao,
  verificarSessaoBasica,
};
