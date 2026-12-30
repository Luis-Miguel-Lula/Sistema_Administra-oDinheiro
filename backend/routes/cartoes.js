const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const {
  idPositivo,
  numeroOuTextoNumerico,
  inteiroEntre,
} = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

// LISTAR CARTÕES
router.get("/", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;

    const [cartoes] = await pool.query(
      `SELECT
          c.id_cartao,
          c.nome,
          c.banco_emissor,
          c.bandeira,
          c.ultimos_quatro_digitos,
          c.limite,
          c.dia_fechamento,
          c.dia_vencimento,
          c.status,
          COALESCE((
              SELECT SUM(
                  GREATEST(
                      COALESCE((
                          SELECT SUM(pc.valor)
                          FROM parcelas_cartao pc
                          WHERE pc.id_fatura = f.id_fatura
                            AND pc.id_usuario = c.id_usuario
                            AND pc.status = 'pendente'
                      ), 0)
                      -
                      COALESCE((
                          SELECT SUM(pf.valor_pago)
                          FROM pagamentos_fatura pf
                          WHERE pf.id_fatura = f.id_fatura
                            AND pf.id_usuario = c.id_usuario
                      ), 0),
                      0
                  )
              )
              FROM faturas f
              WHERE f.id_cartao = c.id_cartao
                AND f.id_usuario = c.id_usuario
                AND f.status <> 'cancelada'
          ), 0) AS limite_utilizado
      FROM cartoes c
      WHERE c.id_usuario = ?
      ORDER BY c.data_cadastro DESC`,
      [idUsuario],
    );

    const resultado = cartoes.map((cartao) => {
      const limite = Number(cartao.limite);
      const utilizado = Number(cartao.limite_utilizado);

      return {
        ...cartao,
        limite: limite,
        limite_utilizado: utilizado,
        limite_disponivel: Math.max(limite - utilizado, 0),
      };
    });

    return res.json(resultado);
  } catch (erro) {
    registrarErro("Erro ao listar cartões:", erro);
    return res.status(500).json({
      mensagem: "Erro ao carregar os cartões.",
    });
  }
});

function validarDadosCartao(bodyOriginal) {
  const body =
    bodyOriginal &&
    typeof bodyOriginal === "object" &&
    !Array.isArray(bodyOriginal)
      ? bodyOriginal
      : {};

  const nome = typeof body.nome === "string" ? body.nome.trim() : "";
  const bancoEmissor =
    typeof body.banco_emissor === "string" ? body.banco_emissor.trim() : "";
  const bandeira =
    typeof body.bandeira === "string" ? body.bandeira.trim() : "";

  let ultimosQuatroDigitos = "";

  if (
    body.ultimos_quatro_digitos !== undefined &&
    body.ultimos_quatro_digitos !== null
  ) {
    if (
      typeof body.ultimos_quatro_digitos !== "string" &&
      typeof body.ultimos_quatro_digitos !== "number"
    ) {
      return { erro: "Informe exatamente os quatro últimos dígitos." };
    }

    ultimosQuatroDigitos = String(body.ultimos_quatro_digitos).trim();
  }

  const limite = numeroOuTextoNumerico(body.limite)
    ? String(body.limite).trim()
    : "";
  const fechamento = Number(body.dia_fechamento);
  const vencimento = Number(body.dia_vencimento);

  if (
    !nome ||
    nome.length > 100 ||
    bancoEmissor.length > 100 ||
    bandeira.length > 30
  ) {
    return { erro: "Confira os dados informados." };
  }

  if (
    !limite ||
    !/^\d+(\.\d{1,2})?$/.test(limite) ||
    !Number.isFinite(Number(limite)) ||
    Number(limite) < 0 ||
    Number(limite) > 999999999999.99
  ) {
    return { erro: "Informe um limite válido." };
  }

  if (!inteiroEntre(body.dia_fechamento, 1, 31)) {
    return { erro: "O dia de fechamento deve estar entre 1 e 31." };
  }

  if (!inteiroEntre(body.dia_vencimento, 1, 31)) {
    return { erro: "O dia de vencimento deve estar entre 1 e 31." };
  }

  if (ultimosQuatroDigitos && !/^\d{4}$/.test(ultimosQuatroDigitos)) {
    return { erro: "Informe exatamente os quatro últimos dígitos." };
  }

  return {
    dados: {
      nome,
      banco_emissor: bancoEmissor || null,
      bandeira: bandeira || null,
      ultimos_quatro_digitos: ultimosQuatroDigitos || null,
      limite: Number(limite),
      dia_fechamento: fechamento,
      dia_vencimento: vencimento,
    },
  };
}

// CADASTRAR CARTÃO
router.post("/", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const validacao = validarDadosCartao(req.body);

    if (validacao.erro) {
      return res.status(400).json({ mensagem: validacao.erro });
    }

    const dados = validacao.dados;

    const [resultado] = await pool.query(
      `INSERT INTO cartoes (
          id_usuario,
          nome,
          banco_emissor,
          bandeira,
          ultimos_quatro_digitos,
          limite,
          dia_fechamento,
          dia_vencimento
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        dados.nome,
        dados.banco_emissor,
        dados.bandeira,
        dados.ultimos_quatro_digitos,
        dados.limite,
        dados.dia_fechamento,
        dados.dia_vencimento,
      ],
    );

    return res.status(201).json({
      mensagem: "Cartão cadastrado com sucesso!",
      id_cartao: resultado.insertId,
    });
  } catch (erro) {
    registrarErro("Erro ao cadastrar cartão:", erro);
    return res.status(500).json({
      mensagem: "Erro ao cadastrar o cartão.",
    });
  }
});

// EDITAR CARTÃO
router.put("/:id", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const idCartao = idPositivo(req.params.id);
    const validacao = validarDadosCartao(req.body);

    if (idCartao === null || validacao.erro) {
      return res.status(400).json({
        mensagem: validacao.erro || "Identificador de cartão inválido.",
      });
    }

    const dados = validacao.dados;

    const [resultado] = await pool.query(
      `UPDATE cartoes
       SET nome = ?,
           banco_emissor = ?,
           bandeira = ?,
           ultimos_quatro_digitos = ?,
           limite = ?,
           dia_fechamento = ?,
           dia_vencimento = ?
       WHERE id_cartao = ?
         AND id_usuario = ?`,
      [
        dados.nome,
        dados.banco_emissor,
        dados.bandeira,
        dados.ultimos_quatro_digitos,
        dados.limite,
        dados.dia_fechamento,
        dados.dia_vencimento,
        idCartao,
        idUsuario,
      ],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        mensagem: "Cartão não encontrado.",
      });
    }

    return res.json({
      mensagem: "Cartão atualizado com sucesso!",
    });
  } catch (erro) {
    registrarErro("Erro ao editar cartão:", erro);
    return res.status(500).json({
      mensagem: "Erro ao atualizar o cartão.",
    });
  }
});

// DESATIVAR CARTÃO
router.patch("/:id/desativar", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const idCartao = idPositivo(req.params.id);

    if (idCartao === null) {
      return res.status(400).json({
        mensagem: "Identificador de cartão inválido.",
      });
    }

    const [resultado] = await pool.query(
      `UPDATE cartoes
       SET status = 'inativo'
       WHERE id_cartao = ?
         AND id_usuario = ?`,
      [idCartao, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        mensagem: "Cartão não encontrado.",
      });
    }

    return res.json({
      mensagem: "Cartão desativado com sucesso!",
    });
  } catch (erro) {
    registrarErro("Erro ao desativar cartão:", erro);
    return res.status(500).json({
      mensagem: "Erro ao desativar o cartão.",
    });
  }
});

module.exports = router;
