const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.get("/", verificarSessao, async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  try {
    // Saldo total das contas ativas (mesma regra de /api/contas)
    const [saldo] = await pool.execute(
      `
            SELECT
                COALESCE(SUM(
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
                                WHEN t.id_conta_destino = c.id_conta THEN t.valor
                                WHEN t.id_conta_origem = c.id_conta THEN -t.valor
                                ELSE 0
                            END
                        )
                        FROM transferencias t
                        WHERE t.id_usuario = c.id_usuario
                        AND (
                            t.id_conta_destino = c.id_conta
                            OR t.id_conta_origem = c.id_conta
                        )
                        AND t.status = 'realizada'
                    ), 0)
                ), 0) AS saldo_total

            FROM contas c
            WHERE c.id_usuario = ?
            AND c.status = 'ativa'
        `,
      [idUsuario],
    );

    // Receitas e despesas do mês
    const [movimentacoes] = await pool.execute(
      `
            SELECT
                COALESCE(SUM(
                    CASE WHEN tipo = 'receita'
                    THEN valor ELSE 0 END
                ), 0) AS receitas,

                COALESCE(SUM(
                    CASE WHEN tipo = 'despesa'
                    THEN valor ELSE 0 END
                ), 0) AS despesas

            FROM lancamentos

            WHERE id_usuario = ?
            AND status = 'pago'
            AND data_lancamento >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
            AND data_lancamento < DATE_ADD(
                DATE_FORMAT(CURDATE(), '%Y-%m-01'),
                INTERVAL 1 MONTH
            )
        `,
      [idUsuario],
    );

    // Quantidade de contas
    const [contas] = await pool.execute(
      `
            SELECT COUNT(*) AS total_contas
            FROM contas
            WHERE id_usuario = ?
            AND status = 'ativa'
        `,
      [idUsuario],
    );

    // Últimas movimentações
    const [ultimas] = await pool.execute(
      `
            SELECT
                l.id_lancamento,
                l.descricao,
                l.tipo,
                l.valor,
                l.data_lancamento,
                l.status,
                c.nome AS conta,
                cat.nome AS categoria

            FROM lancamentos l

            INNER JOIN contas c
                ON c.id_conta = l.id_conta
                AND c.id_usuario = l.id_usuario

            LEFT JOIN categorias cat
                ON cat.id_categoria = l.id_categoria
                AND cat.id_usuario = l.id_usuario

            WHERE l.id_usuario = ?

            ORDER BY l.data_lancamento DESC,
                     l.id_lancamento DESC

            LIMIT 5
        `,
      [idUsuario],
    );

    const receita = Number(movimentacoes[0].receitas);
    const despesa = Number(movimentacoes[0].despesas);

    res.json({
      saldo_total: Number(saldo[0].saldo_total),
      receitas_mes: receita,
      despesas_mes: despesa,
      resultado_mes: receita - despesa,
      total_contas: contas[0].total_contas,
      ultimas_movimentacoes: ultimas,
    });
  } catch (erro) {
    registrarErro("Erro no dashboard:", erro);

    res.status(500).json({
      erro: "Não foi possível carregar o dashboard.",
    });
  }
});

module.exports = router;
