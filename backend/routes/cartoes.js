const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");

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
    console.error("Erro ao listar cartões:", erro);
    return res.status(500).json({
      mensagem: "Erro ao carregar os cartões.",
    });
  }
});

// CADASTRAR CARTÃO
router.post("/", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;

    const {
      nome,
      bandeira,
      ultimos_quatro_digitos,
      limite,
      dia_fechamento,
      dia_vencimento,
    } = req.body;

    if (!nome || !nome.trim()) {
      return res.status(400).json({
        mensagem: "Informe o nome do cartão.",
      });
    }

    const valorLimite = Number(limite);
    const fechamento = Number(dia_fechamento);
    const vencimento = Number(dia_vencimento);

    if (!Number.isFinite(valorLimite) || valorLimite < 0) {
      return res.status(400).json({
        mensagem: "Informe um limite válido.",
      });
    }

    if (!Number.isInteger(fechamento) || fechamento < 1 || fechamento > 31) {
      return res.status(400).json({
        mensagem: "O dia de fechamento deve estar entre 1 e 31.",
      });
    }

    if (!Number.isInteger(vencimento) || vencimento < 1 || vencimento > 31) {
      return res.status(400).json({
        mensagem: "O dia de vencimento deve estar entre 1 e 31.",
      });
    }

    if (ultimos_quatro_digitos && !/^\d{4}$/.test(ultimos_quatro_digitos)) {
      return res.status(400).json({
        mensagem: "Informe exatamente os quatro últimos dígitos.",
      });
    }

    const [resultado] = await pool.query(
      `INSERT INTO cartoes (
                id_usuario,
                nome,
                bandeira,
                ultimos_quatro_digitos,
                limite,
                dia_fechamento,
                dia_vencimento
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        nome.trim(),
        bandeira || null,
        ultimos_quatro_digitos || null,
        valorLimite,
        fechamento,
        vencimento,
      ],
    );

    return res.status(201).json({
      mensagem: "Cartão cadastrado com sucesso!",
      id_cartao: resultado.insertId,
    });
  } catch (erro) {
    console.error("Erro ao cadastrar cartão:", erro);
    return res.status(500).json({
      mensagem: "Erro ao cadastrar o cartão.",
    });
  }
});

// EDITAR CARTÃO
router.put("/:id", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const idCartao = Number(req.params.id);

    const {
      nome,
      bandeira,
      ultimos_quatro_digitos,
      limite,
      dia_fechamento,
      dia_vencimento,
    } = req.body;

    const valorLimite = Number(limite);
    const fechamento = Number(dia_fechamento);
    const vencimento = Number(dia_vencimento);

    if (
      !Number.isInteger(idCartao) ||
      idCartao <= 0 ||
      !nome ||
      !nome.trim() ||
      !Number.isFinite(valorLimite) ||
      valorLimite < 0 ||
      !Number.isInteger(fechamento) ||
      fechamento < 1 ||
      fechamento > 31 ||
      !Number.isInteger(vencimento) ||
      vencimento < 1 ||
      vencimento > 31
    ) {
      return res.status(400).json({
        mensagem: "Confira os dados informados.",
      });
    }

    if (ultimos_quatro_digitos && !/^\d{4}$/.test(ultimos_quatro_digitos)) {
      return res.status(400).json({
        mensagem: "Informe exatamente os quatro últimos dígitos.",
      });
    }

    const [resultado] = await pool.query(
      `UPDATE cartoes
             SET nome = ?,
                 bandeira = ?,
                 ultimos_quatro_digitos = ?,
                 limite = ?,
                 dia_fechamento = ?,
                 dia_vencimento = ?
             WHERE id_cartao = ?
               AND id_usuario = ?`,
      [
        nome.trim(),
        bandeira || null,
        ultimos_quatro_digitos || null,
        valorLimite,
        fechamento,
        vencimento,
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
    console.error("Erro ao editar cartão:", erro);
    return res.status(500).json({
      mensagem: "Erro ao atualizar o cartão.",
    });
  }
});

// DESATIVAR CARTÃO
router.patch("/:id/desativar", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const idCartao = Number(req.params.id);

    if (!Number.isInteger(idCartao) || idCartao <= 0) {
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
    console.error("Erro ao desativar cartão:", erro);
    return res.status(500).json({
      mensagem: "Erro ao desativar o cartão.",
    });
  }
});

module.exports = router;
