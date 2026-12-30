const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { idPositivo } = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

// Valida datas no formato AAAA-MM-DD
function dataValida(data) {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return false;
  }

  const partes = data.split("-").map(Number);
  const dataTeste = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2]));

  return (
    dataTeste.getUTCFullYear() === partes[0] &&
    dataTeste.getUTCMonth() === partes[1] - 1 &&
    dataTeste.getUTCDate() === partes[2]
  );
}

// RELATÓRIOS GERAIS
router.get("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  const dataInicio = req.query.data_inicio;
  const dataFim = req.query.data_fim;
  const idConta = req.query.id_conta;

  if (dataInicio && !dataValida(dataInicio)) {
    return res.status(400).json({
      erro: "Data inicial inválida. Utilize o formato AAAA-MM-DD.",
    });
  }

  if (dataFim && !dataValida(dataFim)) {
    return res.status(400).json({
      erro: "Data final inválida. Utilize o formato AAAA-MM-DD.",
    });
  }

  if (dataInicio && dataFim && dataInicio > dataFim) {
    return res.status(400).json({
      erro: "A data inicial não pode ser posterior à data final.",
    });
  }

  let conta = null;

  if (idConta !== undefined) {
    if (typeof idConta !== "string" || /[,\[\]]/.test(idConta)) {
      return res.status(400).json({
        erro: "Conta inválida.",
      });
    }

    conta = idPositivo(idConta);

    if (conta === null) {
      return res.status(400).json({
        erro: "Conta inválida.",
      });
    }
  }

  try {
    // Filtros utilizados nos lançamentos
    let filtroLancamentos = "";
    const parametrosLancamentos = [idUsuario];

    if (dataInicio) {
      filtroLancamentos +=
        " AND COALESCE(l.data_pagamento, l.data_lancamento) >= ?";
      parametrosLancamentos.push(dataInicio);
    }

    if (dataFim) {
      filtroLancamentos +=
        " AND COALESCE(l.data_pagamento, l.data_lancamento) <= ?";
      parametrosLancamentos.push(dataFim);
    }

    if (conta !== null) {
      filtroLancamentos += " AND l.id_conta = ?";
      parametrosLancamentos.push(conta);
    }

    // 1. RESUMO DE RECEITAS E DESPESAS
    const [resumo] = await pool.execute(
      `
        SELECT
          COALESCE(
            SUM(CASE WHEN l.tipo = 'receita' THEN l.valor ELSE 0 END),
            0
          ) AS total_receitas,

          COALESCE(
            SUM(CASE WHEN l.tipo = 'despesa' THEN l.valor ELSE 0 END),
            0
          ) AS total_despesas

        FROM lancamentos l

        WHERE l.id_usuario = ?
          AND l.status = 'pago'
          ${filtroLancamentos}
      `,
      parametrosLancamentos,
    );

    const totalReceitas = Number(resumo[0].total_receitas);
    const totalDespesas = Number(resumo[0].total_despesas);

    const saldoPeriodo = totalReceitas - totalDespesas;

    // 2. EVOLUÇÃO MENSAL
    const [evolucaoMensal] = await pool.execute(
      `
        SELECT
          DATE_FORMAT(
            COALESCE(l.data_pagamento, l.data_lancamento),
            '%Y-%m'
          ) AS mes,

          COALESCE(
            SUM(CASE WHEN l.tipo = 'receita' THEN l.valor ELSE 0 END),
            0
          ) AS receitas,

          COALESCE(
            SUM(CASE WHEN l.tipo = 'despesa' THEN l.valor ELSE 0 END),
            0
          ) AS despesas

        FROM lancamentos l

        WHERE l.id_usuario = ?
          AND l.status = 'pago'
          ${filtroLancamentos}

        GROUP BY DATE_FORMAT(
          COALESCE(l.data_pagamento, l.data_lancamento),
          '%Y-%m'
        )

        ORDER BY mes ASC
      `,
      parametrosLancamentos,
    );

    // 3. DESPESAS POR CATEGORIA
    const [despesasPorCategoria] = await pool.execute(
      `
        SELECT
          COALESCE(c.nome, 'Sem categoria') AS categoria,
          SUM(l.valor) AS total

        FROM lancamentos l

        LEFT JOIN categorias c
          ON c.id_categoria = l.id_categoria
          AND c.id_usuario = l.id_usuario

        WHERE l.id_usuario = ?
          AND l.tipo = 'despesa'
          AND l.status = 'pago'
          ${filtroLancamentos}

        GROUP BY c.id_categoria, c.nome

        ORDER BY total DESC
      `,
      parametrosLancamentos,
    );

    // Filtros de período para as movimentações de investimento
    let filtroInvestimentos = "";
    const parametrosInvestimentos = [idUsuario];

    if (dataInicio) {
      filtroInvestimentos += " AND m.data_movimentacao >= ?";
      parametrosInvestimentos.push(dataInicio);
    }

    if (dataFim) {
      filtroInvestimentos += " AND m.data_movimentacao <= ?";
      parametrosInvestimentos.push(dataFim);
    }

    // 4. RESUMO DOS INVESTIMENTOS
    const [resumoInvestimentos] = await pool.execute(
      `
        SELECT
          COALESCE(
            SUM(CASE WHEN m.tipo = 'aporte' THEN m.valor ELSE 0 END),
            0
          ) AS total_aportado,

          COALESCE(
            SUM(CASE WHEN m.tipo = 'resgate' THEN m.valor ELSE 0 END),
            0
          ) AS total_resgatado,

          COALESCE(
            SUM(CASE WHEN m.tipo = 'rendimento' THEN m.valor ELSE 0 END),
            0
          ) AS total_rendimentos,

          COALESCE(
            SUM(CASE WHEN m.tipo = 'taxa' THEN m.valor ELSE 0 END),
            0
          ) AS total_taxas

        FROM movimentacoes_investimento m

        WHERE m.id_usuario = ?
          ${filtroInvestimentos}
      `,
      parametrosInvestimentos,
    );

    const investimentos = {
      total_aportado: Number(resumoInvestimentos[0].total_aportado),
      total_resgatado: Number(resumoInvestimentos[0].total_resgatado),
      total_rendimentos: Number(resumoInvestimentos[0].total_rendimentos),
      total_taxas: Number(resumoInvestimentos[0].total_taxas),
    };

    investimentos.resultado_movimentacoes =
      investimentos.total_aportado +
      investimentos.total_rendimentos -
      investimentos.total_resgatado -
      investimentos.total_taxas;

    // 5. COMPRAS NO CARTÃO
    // Mantidas separadas das despesas pagas para evitar duplicidade.
    let filtroCartoes = "";
    const parametrosCartoes = [idUsuario];

    if (dataInicio) {
      filtroCartoes += " AND cc.data_compra >= ?";
      parametrosCartoes.push(dataInicio);
    }

    if (dataFim) {
      filtroCartoes += " AND cc.data_compra <= ?";
      parametrosCartoes.push(dataFim);
    }

    const [resumoCartoes] = await pool.execute(
      `
        SELECT
          COUNT(*) AS quantidade_compras,
          COALESCE(SUM(cc.valor_total), 0) AS total_compras

        FROM compras_cartao cc

        WHERE cc.id_usuario = ?
          ${filtroCartoes}
      `,
      parametrosCartoes,
    );

    // 6. PARCELAS DAS COMPRAS DO PERÍODO
    const [parcelasCartao] = await pool.execute(
      `
        SELECT
          pc.status,
          COUNT(*) AS quantidade,
          COALESCE(SUM(pc.valor), 0) AS total

        FROM parcelas_cartao pc

        INNER JOIN compras_cartao cc
          ON cc.id_compra = pc.id_compra
          AND cc.id_usuario = pc.id_usuario

        WHERE pc.id_usuario = ?
          ${filtroCartoes}

        GROUP BY pc.status
      `,
      parametrosCartoes,
    );

    return res.json({
      filtros: {
        data_inicio: dataInicio || null,
        data_fim: dataFim || null,
        id_conta: conta,
      },

      resumo: {
        total_receitas: totalReceitas,
        total_despesas: totalDespesas,
        saldo_periodo: saldoPeriodo,
      },

      evolucao_mensal: evolucaoMensal,

      despesas_por_categoria: despesasPorCategoria,

      investimentos,

      cartoes: {
        quantidade_compras: Number(resumoCartoes[0].quantidade_compras),
        total_compras: Number(resumoCartoes[0].total_compras),
        parcelas: parcelasCartao,
      },
    });
  } catch (erro) {
    registrarErro("Erro ao gerar relatórios:", erro);

    return res.status(500).json({
      erro: "Não foi possível gerar os relatórios.",
    });
  }
});

module.exports = router;
