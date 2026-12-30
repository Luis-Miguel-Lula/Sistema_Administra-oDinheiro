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
const {
  validarForcaSenha,
  senhaDentroDoLimite,
} = require("../utils/validacao");
const totp = require("../utils/totp");
const { registrarErro, registrarAviso } = require("../utils/logger");

const router = express.Router();

const ALGORITMO_JWT = "HS256";
const VALIDADE_DESAFIO_2FA = "5m";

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

const limiteVerificacaoEmail = criarLimitador({
  max: 20,
  janelaMs: 60 * 60 * 1000,
  mensagem: "Muitas tentativas de verificação. Tente novamente mais tarde.",
});

const limiteReenvioEmail = criarLimitador({
  max: 3,
  janelaMs: 60 * 60 * 1000,
  mensagem: "Muitos reenvios de e-mail. Aguarde antes de tentar novamente.",
});

const limiteDoisFatores = criarLimitador({
  max: 15,
  janelaMs: 15 * 60 * 1000,
  mensagem: "Muitas tentativas de código. Aguarde alguns minutos.",
});

const limiteConfigurar2fa = criarLimitador({
  max: 10,
  janelaMs: 60 * 60 * 1000,
  mensagem: "Muitas alterações de segurança. Aguarde antes de tentar novamente.",
});

const limiteExportacao = criarLimitador({
  max: 5,
  janelaMs: 60 * 60 * 1000,
  mensagem: "Muitas exportações seguidas. Aguarde alguns minutos.",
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

// Contas anteriores à migração (ou objetos simulados em testes que não
// trazem a coluna) são consideradas verificadas. Novos cadastros recebem
// explicitamente NULL e precisam confirmar o e-mail.
function emailVerificado(usuario) {
  if (!usuario) {
    return false;
  }

  if (usuario.email_verificado_em === undefined) {
    return true;
  }

  return Boolean(usuario.email_verificado_em);
}

function descreverVerificacaoEmail(usuario) {
  return {
    pendente: !emailVerificado(usuario),
    verificadoEm: (usuario && usuario.email_verificado_em) || null,
  };
}

function descreverSeguranca(usuario) {
  return {
    doisFatoresAtivo: Boolean(usuario && usuario.totp_ativo),
    emailVerificado: emailVerificado(usuario),
  };
}

function criarDesafioDoisFatores(usuario) {
  return jwt.sign(
    {
      id_usuario: usuario.id_usuario,
      imp: gerarImpressaoSenha(usuario.senha_hash),
      versao: Number.isInteger(usuario.sessao_versao)
        ? usuario.sessao_versao
        : 0,
      finalidade: "2fa",
    },
    process.env.JWT_SECRET,
    {
      algorithm: ALGORITMO_JWT,
      expiresIn: VALIDADE_DESAFIO_2FA,
    },
  );
}

function validarDesafioDoisFatores(token) {
  if (typeof token !== "string" || !token) {
    return null;
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [ALGORITMO_JWT],
    });

    const base = validarPayloadSessao(payload);

    if (!base || payload.finalidade !== "2fa") {
      return null;
    }

    return base;
  } catch (erro) {
    return null;
  }
}

function emailConfigurado() {
  return Boolean(
    process.env.RESEND_API_KEY &&
      process.env.RESEND_FROM &&
      normalizarUrlAplicacao(process.env.APP_URL) &&
      process.env.NODE_ENV !== "test",
  );
}

async function enviarEmail({ para, assunto, html }) {
  if (!emailConfigurado()) {
    return false;
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.RESEND_FROM,
    to: [para],
    subject: assunto,
    html,
  });

  if (error) {
    const falha = new Error(
      typeof error === "object" && error.message
        ? error.message
        : "Falha ao enviar e-mail.",
    );
    falha.code = error && error.name ? String(error.name) : "EMAIL_FALHOU";
    throw falha;
  }

  return true;
}

function gerarTokenEmail() {
  const token = crypto.randomBytes(32).toString("hex");
  return {
    token,
    hash: crypto.createHash("sha256").update(token).digest("hex"),
  };
}

async function enviarEmailVerificacao(usuario, token) {
  const endereco = normalizarUrlAplicacao(process.env.APP_URL);

  if (!endereco) {
    return false;
  }

  const link = `${endereco}/verificar-email.html?token=${token}`;

  return enviarEmail({
    para: usuario.email,
    assunto: "Confirme seu e-mail - Leon$",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 25px; color: #26332b;">
        <h2 style="color: #166534;">Leon$</h2>
        <p>Olá, ${escaparHtml(usuario.nome)}!</p>
        <p>Confirme seu e-mail para ativar a verificação da sua conta no Leon$.</p>
        <p style="margin: 30px 0;">
          <a href="${escaparHtml(link)}" style="background: #166534; color: white; padding: 14px 22px; text-decoration: none; border-radius: 8px;">
            Confirmar meu e-mail
          </a>
        </p>
        <p>Este link expira em 24 horas e só pode ser utilizado uma vez.</p>
        <p>Se você não criou esta conta, ignore este e-mail.</p>
        <hr style="border: none; border-top: 1px solid #ddd; margin-top: 30px;">
        <p style="font-size: 12px; color: #78847b;">Leon$</p>
      </div>
    `,
  });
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
      finalidade: "sessao",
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

  const forcaSenha = validarForcaSenha(senha);

  if (!forcaSenha.valida) {
    return res.status(400).json({
      erro: forcaSenha.mensagem,
    });
  }

  if (aceiteTermos !== true) {
    return res.status(400).json({
      erro: "É necessário ler e aceitar os Termos de Uso e a Política de Privacidade.",
    });
  }

  const tokenEmail = gerarTokenEmail();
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

    await conexao.execute(
      `INSERT INTO tokens_verificacao_email
       (id_usuario, token_hash, data_expiracao)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
      [idUsuario, tokenEmail.hash],
    );

    await conexao.commit();

    let emailEnviado = false;

    try {
      emailEnviado = await enviarEmailVerificacao(
        { nome: nomeLimpo, email: emailLimpo },
        tokenEmail.token,
      );
    } catch (erroEmail) {
      registrarErro("envio-verificacao-email", erroEmail);
    }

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
      verificacaoEmail: {
        pendente: true,
        enviado: emailEnviado,
      },
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro && erro.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        erro: "Este e-mail já está cadastrado.",
      });
    }

    registrarErro("cadastro", erro);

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
              termos_aceitos_em, termos_versao, email_verificado_em, totp_ativo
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

    if (usuario.totp_ativo) {
      return res.json({
        mensagem: "Informe o código do seu aplicativo autenticador.",
        doisFatores: {
          necessario: true,
          desafio: criarDesafioDoisFatores(usuario),
        },
        verificacaoEmail: descreverVerificacaoEmail(usuario),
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
      verificacaoEmail: descreverVerificacaoEmail(usuario),
      seguranca: descreverSeguranca(usuario),
    });
  } catch (erro) {
    registrarErro("login", erro);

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
    registrarAviso("recuperacao-senha", "Configuracao do Resend ou APP_URL ausente.");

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

      registrarErro("envio-recuperacao-senha", error);

      return res.status(500).json({
        erro: "Não foi possível enviar o e-mail de recuperação.",
      });
    }

    res.json({
      mensagem:
        "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
    });
  } catch (erro) {
    registrarErro("recuperacao-senha", erro);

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

  const forcaSenha = validarForcaSenha(senha);

  if (!forcaSenha.valida) {
    return res.status(400).json({
      erro: forcaSenha.mensagem,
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

    registrarErro("redefinir-senha", erro);

    res.status(500).json({
      erro: "Não foi possível redefinir sua senha.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// SESSAO DO USUARIO (dados basicos + estado dos termos/verificacao/2FA)
router.get("/me", verificarSessaoBasica, async (req, res) => {
  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email, termos_aceitos_em, termos_versao,
              email_verificado_em, totp_ativo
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
      verificacaoEmail: descreverVerificacaoEmail(usuario),
      seguranca: descreverSeguranca(usuario),
    });
  } catch (erro) {
    registrarErro("consultar-usuario", erro);

    res.status(500).json({
      erro: "Erro ao consultar usuário.",
    });
  }
});

// VERIFICAR E-MAIL (link enviado no cadastro)
router.post("/verificar-email", limiteVerificacaoEmail, async (req, res) => {
  const { token } = req.body || {};

  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({
      erro: "Link de verificação inválido ou expirado.",
    });
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  let conexao;

  try {
    conexao = await pool.getConnection();
    await conexao.beginTransaction();

    const [registros] = await conexao.execute(
      `SELECT t.id_token, t.id_usuario
       FROM tokens_verificacao_email t
       INNER JOIN usuarios u ON u.id_usuario = t.id_usuario
       WHERE t.token_hash = ?
         AND t.data_expiracao > NOW()
         AND t.data_utilizacao IS NULL
         AND u.status = 'ativo'
       FOR UPDATE`,
      [tokenHash],
    );

    if (registros.length === 0) {
      await fazerRollbackSeguro(conexao);
      return res.status(400).json({
        erro: "Link de verificação inválido ou expirado.",
      });
    }

    const registro = registros[0];

    await conexao.execute(
      `UPDATE usuarios
       SET email_verificado_em = COALESCE(email_verificado_em, NOW())
       WHERE id_usuario = ? AND status = 'ativo'`,
      [registro.id_usuario],
    );

    await conexao.execute(
      `UPDATE tokens_verificacao_email
       SET data_utilizacao = NOW()
       WHERE id_token = ?`,
      [registro.id_token],
    );

    await conexao.execute(
      `DELETE FROM tokens_verificacao_email
       WHERE id_usuario = ? AND id_token <> ?`,
      [registro.id_usuario, registro.id_token],
    );

    await conexao.commit();

    res.json({
      mensagem: "E-mail verificado com sucesso!",
      verificacaoEmail: {
        pendente: false,
      },
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);
    registrarErro("verificar-email", erro);
    res.status(500).json({
      erro: "Não foi possível verificar o e-mail agora.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// REENVIAR E-MAIL DE VERIFICACAO (usuario autenticado)
router.post(
  "/reenviar-verificacao",
  verificarSessaoBasica,
  limiteReenvioEmail,
  async (req, res) => {
    try {
      const [usuarios] = await pool.execute(
        `SELECT id_usuario, nome, email, email_verificado_em
         FROM usuarios
         WHERE id_usuario = ? AND status = 'ativo'`,
        [req.usuario.id_usuario],
      );

      if (usuarios.length === 0) {
        return res.status(401).json({ erro: "Usuário não encontrado." });
      }

      const usuario = usuarios[0];

      if (usuario.email_verificado_em) {
        return res.json({
          mensagem: "Seu e-mail já está verificado.",
          verificacaoEmail: descreverVerificacaoEmail(usuario),
        });
      }

      const tokenEmail = gerarTokenEmail();

      await pool.execute(
        `DELETE FROM tokens_verificacao_email
         WHERE id_usuario = ? AND data_utilizacao IS NULL`,
        [usuario.id_usuario],
      );
      await pool.execute(
        `INSERT INTO tokens_verificacao_email
         (id_usuario, token_hash, data_expiracao)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
        [usuario.id_usuario, tokenEmail.hash],
      );

      let enviado = false;
      try {
        enviado = await enviarEmailVerificacao(usuario, tokenEmail.token);
      } catch (erroEmail) {
        registrarErro("reenvio-verificacao-email", erroEmail);
      }

      return res.json({
        mensagem: enviado
          ? "Enviamos um novo link de verificação para o seu e-mail."
          : "Não foi possível enviar o e-mail agora. Tente novamente mais tarde.",
        verificacaoEmail: {
          pendente: true,
          enviado,
        },
      });
    } catch (erro) {
      registrarErro("reenviar-verificacao", erro);
      return res.status(500).json({
        erro: "Não foi possível reenviar a verificação agora.",
      });
    }
  },
);

// EXPORTAR DADOS DA CONTA (LGPD - portabilidade)
// Lista explícita de colunas por tabela: evita que colunas sensíveis
// adicionadas no futuro sejam exportadas automaticamente.
const COLUNAS_EXPORTACAO = {
  contas: [
    "id_conta",
    "id_usuario",
    "nome",
    "tipo",
    "instituicao",
    "saldo_inicial",
    "data_criacao",
    "status",
  ],
  categorias: [
    "id_categoria",
    "id_usuario",
    "nome",
    "tipo",
    "descricao",
    "padrao",
    "status",
  ],
  fontes_renda: [
    "id_fonte_renda",
    "id_usuario",
    "nome",
    "tipo",
    "descricao",
    "status",
  ],
  lancamentos: [
    "id_lancamento",
    "id_usuario",
    "id_conta",
    "id_categoria",
    "id_fonte_renda",
    "tipo",
    "descricao",
    "valor",
    "data_lancamento",
    "data_vencimento",
    "data_pagamento",
    "status",
    "observacao",
    "hash_importacao",
    "data_registro",
  ],
  transferencias: [
    "id_transferencia",
    "id_usuario",
    "id_conta_origem",
    "id_conta_destino",
    "valor",
    "data_transferencia",
    "descricao",
    "status",
    "data_registro",
  ],
  cartoes: [
    "id_cartao",
    "id_usuario",
    "nome",
    "banco_emissor",
    "bandeira",
    "ultimos_quatro_digitos",
    "limite",
    "dia_fechamento",
    "dia_vencimento",
    "status",
    "data_cadastro",
  ],
  faturas: [
    "id_fatura",
    "id_usuario",
    "id_cartao",
    "mes_referencia",
    "data_fechamento",
    "data_vencimento",
    "status",
  ],
  compras_cartao: [
    "id_compra",
    "id_usuario",
    "id_cartao",
    "id_categoria",
    "descricao",
    "valor_total",
    "quantidade_parcelas",
    "data_compra",
    "data_registro",
  ],
  parcelas_cartao: [
    "id_parcela",
    "id_usuario",
    "id_compra",
    "id_fatura",
    "numero_parcela",
    "valor",
    "status",
  ],
  pagamentos_fatura: [
    "id_pagamento",
    "id_usuario",
    "id_fatura",
    "id_conta",
    "valor_pago",
    "data_pagamento",
    "descricao",
  ],
  investimentos: [
    "id_investimento",
    "id_usuario",
    "nome",
    "tipo",
    "instituicao",
    "ticker",
    "data_aplicacao",
    "descricao",
    "modalidade_rendimento",
    "taxa_juros",
    "periodicidade_taxa",
    "percentual_indice",
    "taxa_referencia_anual",
    "data_vencimento",
    "status",
    "data_cadastro",
  ],
  movimentacoes_investimento: [
    "id_movimentacao",
    "id_usuario",
    "id_investimento",
    "id_conta",
    "tipo",
    "valor",
    "quantidade",
    "preco_unitario",
    "data_movimentacao",
    "descricao",
    "data_registro",
  ],
  assinaturas: [
    "id_assinatura",
    "id_usuario",
    "id_cartao",
    "id_categoria",
    "nome",
    "descricao",
    "valor",
    "periodicidade",
    "data_primeira_cobranca",
    "proxima_cobranca",
    "dia_cobranca",
    "status",
    "tentativas_falha",
    "ultimo_erro",
    "data_cadastro",
  ],
  cobrancas_assinaturas: [
    "id_cobranca",
    "id_usuario",
    "id_assinatura",
    "id_compra",
    "data_cobranca",
    "valor",
    "data_registro",
  ],
  metas_financeiras: [
    "id_meta",
    "id_usuario",
    "nome",
    "descricao",
    "valor_objetivo",
    "valor_atual",
    "data_inicio",
    "data_limite",
    "status",
    "data_cadastro",
    "data_atualizacao",
  ],
};

router.post(
  "/exportar",
  verificarSessao,
  limiteExportacao,
  async (req, res, next) => {
    const { senha, codigo } = req.body || {};

    if (typeof senha !== "string" || !senha || senha.length > 200) {
      return res.status(400).json({
        erro: "Informe sua senha para exportar seus dados.",
      });
    }

    const idUsuario = req.usuario.id_usuario;

    try {
      const [usuarios] = await pool.execute(
        `SELECT id_usuario, nome, email, data_cadastro, status,
                termos_aceitos_em, termos_versao, email_verificado_em,
                totp_ativo, senha_hash, totp_segredo,
                totp_codigos_recuperacao, totp_ultimo_passo
         FROM usuarios
         WHERE id_usuario = ? AND status = 'ativo'`,
        [idUsuario],
      );

      const usuario = usuarios && usuarios[0];
      const senhaCorreta = await bcrypt.compare(
        senhaDentroDoLimite(senha) ? senha : "",
        usuario ? usuario.senha_hash : HASH_SENHA_FICTICIO,
      );

      if (!usuario || !senhaCorreta) {
        return res.status(401).json({ erro: "Senha incorreta." });
      }

      if (usuario.totp_ativo) {
        if (typeof codigo !== "string" || !codigo.trim()) {
          return res.status(400).json({
            erro: "Informe o código do autenticador para exportar seus dados.",
          });
        }

        const verificado = await validarSegundoFatorUsuario(usuario, codigo);

        if (!verificado.ok) {
          return res.status(401).json({
            erro: "Código de verificação inválido.",
          });
        }
      }

      const dados = {};

      for (const [tabela, colunas] of Object.entries(COLUNAS_EXPORTACAO)) {
        const selecao = colunas.map((coluna) => `\`${coluna}\``).join(", ");
        const [linhas] = await pool.execute(
          `SELECT ${selecao} FROM \`${tabela}\` WHERE id_usuario = ?`,
          [idUsuario],
        );
        dados[tabela] = linhas;
      }

      const [historico] = await pool.execute(
        `SELECT h.id_historico, h.id_meta, h.valor_adicionado,
                h.data_contribuicao
         FROM historico_metas h
         INNER JOIN metas_financeiras m ON m.id_meta = h.id_meta
         WHERE m.id_usuario = ?`,
        [idUsuario],
      );
      dados.historico_metas = historico;

      // Defesa em profundidade: mesmo com a lista explícita, remove campos
      // sensíveis que porventura existam.
      for (const linha of Object.values(dados)) {
        if (!Array.isArray(linha)) continue;
        for (const registro of linha) {
          if (registro && typeof registro === "object") {
            delete registro.senha_hash;
            delete registro.totp_segredo;
            delete registro.totp_codigos_recuperacao;
          }
        }
      }

      const exportacao = {
        exportadoEm: new Date().toISOString(),
        versaoFormato: "1.0",
        usuario: {
          id_usuario: usuario.id_usuario,
          nome: usuario.nome,
          email: usuario.email,
          data_cadastro: usuario.data_cadastro,
          status: usuario.status,
          termos_aceitos_em: usuario.termos_aceitos_em,
          termos_versao: usuario.termos_versao,
          email_verificado_em: usuario.email_verificado_em,
          totp_ativo: usuario.totp_ativo,
        },
        dados,
      };

      res.setHeader(
        "Content-Disposition",
        `attachment; filename="leon-dados-${idUsuario}.json"`,
      );
      res.setHeader("Cache-Control", "no-store");
      return res.json(exportacao);
    } catch (erro) {
      return next(erro);
    }
  },
);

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
    registrarErro("aceitar-termos", erro);

    res.status(500).json({
      erro: "Não foi possível registrar o aceite agora.",
    });
  }
});

// =========================================================
// AUTENTICACAO EM DOIS FATORES (TOTP + codigos de recuperacao)
// =========================================================

async function validarSegundoFatorUsuario(usuario, codigo, opcoes = {}) {
  if (!usuario || !usuario.totp_ativo || !usuario.totp_segredo) {
    return { ok: false };
  }

  const texto = String(codigo || "").trim().replace(/\s+/g, "");

  try {
    if (/^\d{6}$/.test(texto)) {
      const segredo = totp.descriptografarSegredoTotp(usuario.totp_segredo);
      const ultimoPasso =
        usuario.totp_ultimo_passo === null ||
        usuario.totp_ultimo_passo === undefined
          ? null
          : Number(usuario.totp_ultimo_passo);
      const passo = totp.verificarCodigoTotp(segredo, texto, {
        ultimoPasso: Number.isSafeInteger(ultimoPasso) ? ultimoPasso : null,
      });

      if (passo === null) {
        return { ok: false };
      }

      const [resultado] = await pool.execute(
        `UPDATE usuarios
         SET totp_ultimo_passo = ?
         WHERE id_usuario = ?
           AND totp_ativo = 1
           AND (totp_ultimo_passo IS NULL OR totp_ultimo_passo < ?)`,
        [passo, usuario.id_usuario, passo],
      );

      if (!resultado || resultado.affectedRows < 1) {
        return { ok: false };
      }

      return { ok: true, tipo: "totp" };
    }

    if (opcoes.permitirRecuperacao === false) {
      return { ok: false };
    }

    const consumo = totp.consumirCodigoRecuperacao(
      usuario.totp_codigos_recuperacao,
      texto,
    );

    if (!consumo.valido) {
      return { ok: false };
    }

    const [resultado] = await pool.execute(
      `UPDATE usuarios
       SET totp_codigos_recuperacao = ?
       WHERE id_usuario = ? AND totp_ativo = 1`,
      [consumo.restantes, usuario.id_usuario],
    );

    if (!resultado || resultado.affectedRows < 1) {
      return { ok: false };
    }

    let restantes = 0;
    try {
      restantes = JSON.parse(consumo.restantes || "[]").length;
    } catch (erro) {
      restantes = 0;
    }

    return { ok: true, tipo: "recuperacao", codigosRestantes: restantes };
  } catch (erro) {
    registrarErro("validar-segundo-fator", erro);
    return { ok: false };
  }
}

router.post("/2fa/verificar", limiteDoisFatores, async (req, res) => {
  const { desafio, codigo } = req.body || {};

  if (typeof desafio !== "string" || typeof codigo !== "string" || !desafio || !codigo) {
    return res.status(400).json({
      erro: "Informe o código de verificação.",
    });
  }

  const payload = validarDesafioDoisFatores(desafio);

  if (!payload) {
    return res.status(401).json({
      erro: "Desafio expirado ou inválido. Entre novamente.",
      codigo: "DOIS_FATORES_EXPIRADO",
    });
  }

  try {
    const [usuarios] = await pool.execute(
      `SELECT id_usuario, nome, email, senha_hash, sessao_versao, status,
              termos_aceitos_em, termos_versao, email_verificado_em,
              totp_ativo, totp_segredo, totp_codigos_recuperacao,
              totp_ultimo_passo
       FROM usuarios
       WHERE id_usuario = ?`,
      [payload.id_usuario],
    );

    const usuario = usuarios && usuarios[0];
    const versaoBanco =
      usuario && Number.isInteger(usuario.sessao_versao)
        ? usuario.sessao_versao
        : 0;

    if (
      !usuario ||
      usuario.status !== "ativo" ||
      !usuario.totp_ativo ||
      !impressoesIguais(
        payload.imp,
        gerarImpressaoSenha(usuario.senha_hash),
      ) ||
      versaoBanco !== payload.versao
    ) {
      return res.status(401).json({
        erro: "Desafio expirado ou inválido. Entre novamente.",
        codigo: "DOIS_FATORES_EXPIRADO",
      });
    }

    const verificado = await validarSegundoFatorUsuario(usuario, codigo);

    if (!verificado.ok) {
      return res.status(401).json({
        erro: "Código de verificação inválido.",
        codigo: "DOIS_FATORES_INVALIDO",
      });
    }

    criarSessao(usuario, res);

    const resposta = {
      mensagem: "Login realizado com sucesso!",
      usuario: {
        id_usuario: usuario.id_usuario,
        nome: usuario.nome,
        email: usuario.email,
      },
      termos: descreverTermos(usuario),
      verificacaoEmail: descreverVerificacaoEmail(usuario),
      seguranca: descreverSeguranca(usuario),
    };

    if (verificado.tipo === "recuperacao") {
      resposta.codigosRecuperacaoRestantes = verificado.codigosRestantes;
    }

    return res.json(resposta);
  } catch (erro) {
    registrarErro("verificar-2fa", erro);
    return res.status(500).json({
      erro: "Não foi possível verificar o código agora.",
    });
  }
});

router.post(
  "/2fa/configurar",
  verificarSessao,
  limiteConfigurar2fa,
  async (req, res) => {
    try {
      const [usuarios] = await pool.execute(
        `SELECT id_usuario, email, totp_ativo
         FROM usuarios
         WHERE id_usuario = ? AND status = 'ativo'`,
        [req.usuario.id_usuario],
      );

      if (usuarios.length === 0) {
        return res.status(401).json({ erro: "Usuário não encontrado." });
      }

      const usuario = usuarios[0];

      if (usuario.totp_ativo) {
        return res.status(409).json({
          erro: "A autenticação em dois fatores já está ativa.",
        });
      }

      const segredo = totp.gerarSegredoTotp();
      const segredoProtegido = totp.criptografarSegredoTotp(segredo);

      await pool.execute(
        `UPDATE usuarios
         SET totp_segredo = ?, totp_ativo = 0,
             totp_codigos_recuperacao = NULL, totp_ultimo_passo = NULL
         WHERE id_usuario = ? AND status = 'ativo'`,
        [segredoProtegido, req.usuario.id_usuario],
      );

      return res.json({
        mensagem: "Configure o aplicativo autenticador e confirme o código.",
        chaveManual: segredo,
        uri: totp.montarUriTotp({ segredo, email: usuario.email }),
        conta: usuario.email,
        emissor: "Leon$",
      });
    } catch (erro) {
      registrarErro("configurar-2fa", erro);
      return res.status(500).json({
        erro: "Não foi possível iniciar a configuração do 2FA.",
      });
    }
  },
);

router.post(
  "/2fa/ativar",
  verificarSessao,
  limiteConfigurar2fa,
  async (req, res) => {
    const { codigo } = req.body || {};

    if (typeof codigo !== "string" || !/^\d{6}$/.test(codigo.trim())) {
      return res.status(400).json({
        erro: "Informe o código de 6 dígitos do aplicativo autenticador.",
      });
    }

    try {
      const [usuarios] = await pool.execute(
        `SELECT id_usuario, nome, email, senha_hash, sessao_versao, status,
                termos_aceitos_em, termos_versao, email_verificado_em,
                totp_segredo, totp_ativo
         FROM usuarios
         WHERE id_usuario = ? AND status = 'ativo'`,
        [req.usuario.id_usuario],
      );

      if (usuarios.length === 0) {
        return res.status(401).json({ erro: "Usuário não encontrado." });
      }

      const usuario = usuarios[0];

      if (usuario.totp_ativo) {
        return res.status(409).json({
          erro: "A autenticação em dois fatores já está ativa.",
        });
      }

      if (!usuario.totp_segredo) {
        return res.status(400).json({
          erro: "Inicie a configuração do 2FA novamente.",
        });
      }

      const segredo = totp.descriptografarSegredoTotp(usuario.totp_segredo);
      const passo = totp.verificarCodigoTotp(segredo, codigo.trim(), {
        ultimoPasso: null,
      });

      if (passo === null) {
        return res.status(400).json({
          erro: "Código inválido. Confira o horário do dispositivo e tente novamente.",
        });
      }

      const codigos = totp.gerarCodigosRecuperacao(10);
      const codigosHash = totp.hashCodigosRecuperacao(codigos);
      const novaVersao =
        (Number.isInteger(usuario.sessao_versao) ? usuario.sessao_versao : 0) +
        1;

      await pool.execute(
        `UPDATE usuarios
         SET totp_ativo = 1,
             totp_codigos_recuperacao = ?,
             totp_ultimo_passo = ?,
             sessao_versao = sessao_versao + 1
         WHERE id_usuario = ? AND status = 'ativo'`,
        [codigosHash, passo, usuario.id_usuario],
      );

      criarSessao({ ...usuario, sessao_versao: novaVersao }, res);

      return res.json({
        mensagem: "Autenticação em dois fatores ativada.",
        codigosRecuperacao: codigos,
        seguranca: { doisFatoresAtivo: true },
      });
    } catch (erro) {
      registrarErro("ativar-2fa", erro);
      return res.status(500).json({
        erro: "Não foi possível ativar o 2FA agora.",
      });
    }
  },
);

router.post(
  "/2fa/desativar",
  verificarSessaoBasica,
  limiteConfigurar2fa,
  async (req, res) => {
    const { senha, codigo } = req.body || {};

    if (typeof senha !== "string" || !senha || typeof codigo !== "string" || !codigo) {
      return res.status(400).json({
        erro: "Informe sua senha e um código de verificação.",
      });
    }

    try {
      const [usuarios] = await pool.execute(
        `SELECT id_usuario, senha_hash, totp_ativo, totp_segredo,
                totp_codigos_recuperacao, totp_ultimo_passo
         FROM usuarios
         WHERE id_usuario = ? AND status = 'ativo'`,
        [req.usuario.id_usuario],
      );

      const usuario = usuarios && usuarios[0];
      const senhaCorreta = await bcrypt.compare(
        senhaDentroDoLimite(senha) ? senha : "",
        usuario ? usuario.senha_hash : HASH_SENHA_FICTICIO,
      );

      if (!usuario || !senhaCorreta) {
        return res.status(401).json({ erro: "Senha incorreta." });
      }

      if (!usuario.totp_ativo) {
        return res.status(400).json({
          erro: "A autenticação em dois fatores não está ativa.",
        });
      }

      const verificado = await validarSegundoFatorUsuario(usuario, codigo);

      if (!verificado.ok) {
        return res.status(401).json({
          erro: "Código de verificação inválido.",
        });
      }

      await pool.execute(
        `UPDATE usuarios
         SET totp_segredo = NULL,
             totp_ativo = 0,
             totp_codigos_recuperacao = NULL,
             totp_ultimo_passo = NULL,
             sessao_versao = sessao_versao + 1
         WHERE id_usuario = ? AND status = 'ativo'`,
        [req.usuario.id_usuario],
      );

      res.clearCookie("sessao", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
      });

      return res.json({
        mensagem: "Autenticação em dois fatores desativada. Entre novamente.",
        seguranca: { doisFatoresAtivo: false },
      });
    } catch (erro) {
      registrarErro("desativar-2fa", erro);
      return res.status(500).json({
        erro: "Não foi possível desativar o 2FA agora.",
      });
    }
  },
);

// EXCLUIR CONTA E DADOS (LGPD) - exige senha e, se ativo, codigo 2FA
router.delete(
  "/conta",
  verificarSessaoBasica,
  limiteConfigurar2fa,
  async (req, res) => {
    const { senha, codigo, confirmacao } = req.body || {};

    if (confirmacao !== "EXCLUIR") {
      return res.status(400).json({
        erro: "Digite EXCLUIR para confirmar a exclusão da conta.",
      });
    }

    if (typeof senha !== "string" || !senha || senha.length > 200) {
      return res.status(400).json({
        erro: "Informe sua senha para excluir a conta.",
      });
    }

    let conexao;

    try {
      const [usuarios] = await pool.execute(
        `SELECT id_usuario, senha_hash, totp_ativo, totp_segredo,
                totp_codigos_recuperacao, totp_ultimo_passo
         FROM usuarios
         WHERE id_usuario = ? AND status = 'ativo'`,
        [req.usuario.id_usuario],
      );

      const usuario = usuarios && usuarios[0];
      const senhaCorreta = await bcrypt.compare(
        senhaDentroDoLimite(senha) ? senha : "",
        usuario ? usuario.senha_hash : HASH_SENHA_FICTICIO,
      );

      if (!usuario || !senhaCorreta) {
        return res.status(401).json({ erro: "Senha incorreta." });
      }

      if (usuario.totp_ativo) {
        if (typeof codigo !== "string" || !codigo.trim()) {
          return res.status(400).json({
            erro: "Informe o código do autenticador para excluir a conta.",
          });
        }

        const verificado = await validarSegundoFatorUsuario(usuario, codigo);

        if (!verificado.ok) {
          return res.status(401).json({
            erro: "Código de verificação inválido.",
          });
        }
      }

      conexao = await pool.getConnection();
      await conexao.beginTransaction();

      const exclusoes = [
        ["historico_metas", `DELETE h FROM historico_metas h INNER JOIN metas_financeiras m ON m.id_meta = h.id_meta WHERE m.id_usuario = ?`],
        ["metas_financeiras", "DELETE FROM metas_financeiras WHERE id_usuario = ?"],
        ["cobrancas_assinaturas", "DELETE FROM cobrancas_assinaturas WHERE id_usuario = ?"],
        ["assinaturas", "DELETE FROM assinaturas WHERE id_usuario = ?"],
        ["movimentacoes_investimento", "DELETE FROM movimentacoes_investimento WHERE id_usuario = ?"],
        ["investimentos", "DELETE FROM investimentos WHERE id_usuario = ?"],
        ["pagamentos_fatura", "DELETE FROM pagamentos_fatura WHERE id_usuario = ?"],
        ["parcelas_cartao", "DELETE FROM parcelas_cartao WHERE id_usuario = ?"],
        ["compras_cartao", "DELETE FROM compras_cartao WHERE id_usuario = ?"],
        ["faturas", "DELETE FROM faturas WHERE id_usuario = ?"],
        ["cartoes", "DELETE FROM cartoes WHERE id_usuario = ?"],
        ["transferencias", "DELETE FROM transferencias WHERE id_usuario = ?"],
        ["lancamentos", "DELETE FROM lancamentos WHERE id_usuario = ?"],
        ["fontes_renda", "DELETE FROM fontes_renda WHERE id_usuario = ?"],
        ["categorias", "DELETE FROM categorias WHERE id_usuario = ?"],
        ["contas", "DELETE FROM contas WHERE id_usuario = ?"],
        ["tokens_recuperacao_senha", "DELETE FROM tokens_recuperacao_senha WHERE id_usuario = ?"],
        ["tokens_verificacao_email", "DELETE FROM tokens_verificacao_email WHERE id_usuario = ?"],
        ["usuarios", "DELETE FROM usuarios WHERE id_usuario = ?"],
      ];

      for (const [, sql] of exclusoes) {
        await conexao.execute(sql, [req.usuario.id_usuario]);
      }

      await conexao.commit();

      res.clearCookie("sessao", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
      });

      return res.json({
        mensagem: "Conta e dados excluídos permanentemente.",
      });
    } catch (erro) {
      await fazerRollbackSeguro(conexao);
      registrarErro("excluir-conta", erro);
      return res.status(500).json({
        erro: "Não foi possível excluir a conta agora.",
      });
    } finally {
      if (conexao) {
        conexao.release();
      }
    }
  },
);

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
      registrarErro("Erro ao revogar sessão:", erro);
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

    // O desafio de 2FA usa o mesmo segredo e os mesmos campos de sessão;
    // exigir a finalidade explícita impede que ele seja aceito como cookie
    // de sessão e burle o segundo fator.
    if (!payload || payload.finalidade !== "sessao") {
      return null;
    }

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
      `SELECT status, senha_hash, sessao_versao, termos_aceitos_em, termos_versao,
              email_verificado_em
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
      emailVerificado: emailVerificado(usuario),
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

    if (!req.sessao.emailVerificado) {
      return res.status(403).json({
        erro: "Confirme seu e-mail para acessar seus dados financeiros.",
        codigo: "EMAIL_NAO_VERIFICADO",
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
