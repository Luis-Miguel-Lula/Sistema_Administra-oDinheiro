const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const {
  idPositivo,
  textoObrigatorio,
  textoOpcional,
  numeroOuTextoNumerico,
} = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

// LISTAR CONTAS
router.get("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  try {
    const [contas] = await pool.execute(
      `
            SELECT
                c.id_conta,
                c.nome,
                c.tipo,
                c.instituicao,
                c.saldo_inicial,
                c.data_criacao,
                c.status,

                c.saldo_inicial

                + COALESCE((
                    SELECT SUM(
                        CASE
                            WHEN l.tipo = 'receita' THEN l.valor
                            WHEN l.tipo = 'despesa' THEN -l.valor
                            ELSE 0
                        END
                    )
                    FROM lancamentos l
                    WHERE l.id_conta = c.id_conta
                    AND l.id_usuario = c.id_usuario
                    AND l.status = 'pago'
                ), 0)

                + COALESCE((
                    SELECT SUM(
                        CASE
                            WHEN t.id_conta_destino = c.id_conta
                                THEN t.valor
                            WHEN t.id_conta_origem = c.id_conta
                                THEN -t.valor
                        END
                    )
                    FROM transferencias t
                    WHERE t.id_usuario = c.id_usuario
                    AND (
                        t.id_conta_destino = c.id_conta
                        OR t.id_conta_origem = c.id_conta
                    )
                    AND t.status = 'realizada'
                ), 0) AS saldo_atual

            FROM contas c

            WHERE c.id_usuario = ?

            ORDER BY c.data_criacao DESC
        `,
      [idUsuario],
    );

    res.json(contas);
  } catch (erro) {
    registrarErro("contas", erro);

    res.status(500).json({
      erro: "Não foi possível carregar as contas.",
    });
  }
});

// CADASTRAR CONTA
router.post("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};

  const { tipo, saldo_inicial } = corpo;

  const tiposPermitidos = [
    "corrente",
    "poupanca",
    "dinheiro",
    "investimento",
    "outro",
  ];

  const nome = textoObrigatorio(corpo.nome, 100);
  const instituicao = textoOpcional(corpo.instituicao, 100);
  const saldo = Number(saldo_inicial);

  if (typeof corpo.nome === "string" && corpo.nome.trim().length > 100) {
    return res.status(400).json({
      erro: "O nome deve ter até 100 caracteres.",
    });
  }

  if (
    !nome ||
    !instituicao.ok ||
    !tiposPermitidos.includes(tipo) ||
    !numeroOuTextoNumerico(saldo_inicial) ||
    !Number.isFinite(saldo) ||
    saldo < 0 ||
    saldo > 999999999999.99 ||
    !/^\d+(\.\d{1,2})?$/.test(String(saldo_inicial).trim())
  ) {
    return res.status(400).json({
      erro: "Confira os dados informados.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
            INSERT INTO contas (
                id_usuario,
                nome,
                tipo,
                instituicao,
                saldo_inicial
            )
            VALUES (?, ?, ?, ?, ?)
        `,
      [
        idUsuario,
        nome,
        tipo,
        instituicao.valor,
        saldo.toFixed(2),
      ],
    );

    res.status(201).json({
      mensagem: "Conta cadastrada com sucesso!",
      id_conta: resultado.insertId,
    });
  } catch (erro) {
    registrarErro("contas", erro);

    res.status(500).json({
      erro: "Erro ao cadastrar conta.",
    });
  }
});

// EDITAR CONTA
router.put("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idConta = idPositivo(req.params.id);

  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};

  const { tipo } = corpo;

  const tiposPermitidos = [
    "corrente",
    "poupanca",
    "dinheiro",
    "investimento",
    "outro",
  ];

  const nome = textoObrigatorio(corpo.nome, 100);
  const instituicao = textoOpcional(corpo.instituicao, 100);

  if (
    idConta === null ||
    !nome ||
    !instituicao.ok ||
    !tiposPermitidos.includes(tipo)
  ) {
    return res.status(400).json({
      erro: "Dados inválidos.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
            UPDATE contas
            SET nome = ?, tipo = ?, instituicao = ?
            WHERE id_conta = ?
            AND id_usuario = ?
        `,
      [
        nome,
        tipo,
        instituicao.valor,
        idConta,
        idUsuario,
      ],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Conta não encontrada.",
      });
    }

    res.json({
      mensagem: "Conta atualizada com sucesso!",
    });
  } catch (erro) {
    registrarErro("contas", erro);

    res.status(500).json({
      erro: "Erro ao atualizar conta.",
    });
  }
});

// DESATIVAR CONTA
router.patch("/:id/desativar", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idConta = idPositivo(req.params.id);

  if (idConta === null) {
    return res.status(400).json({
      erro: "Identificador inválido.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
            UPDATE contas
            SET status = 'inativa'
            WHERE id_conta = ?
            AND id_usuario = ?
            AND status = 'ativa'
        `,
      [idConta, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Conta não encontrada ou já desativada.",
      });
    }

    res.json({
      mensagem: "Conta desativada com sucesso!",
    });
  } catch (erro) {
    registrarErro("contas", erro);

    res.status(500).json({
      erro: "Erro ao desativar conta.",
    });
  }
});

module.exports = router;
