const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { ErroValidacao } = require("../utils/erros");
const {
  idPositivo,
  idOpcional,
  textoOpcional,
  numeroOuTextoNumerico,
} = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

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

const tiposInvestimento = [
  "renda_fixa",
  "acao",
  "fii",
  "fundo",
  "tesouro_direto",
  "criptoativo",
  "outro",
];

const tiposMovimentacao = ["aporte", "resgate", "rendimento", "taxa"];

const modalidadesRendimento = [
  "prefixado",
  "cdi",
  "selic",
  "ipca_mais",
  "poupanca",
  "outro",
];

const periodicidades = ["mensal", "anual"];

function dataValida(data) {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return false;
  }

  const dataObj = new Date(`${data}T00:00:00Z`);

  return (
    !Number.isNaN(dataObj.getTime()) &&
    dataObj.toISOString().slice(0, 10) === data
  );
}

function valorValido(valor) {
  if (!numeroOuTextoNumerico(valor)) {
    return false;
  }

  const texto = typeof valor === "string" ? valor.trim() : String(valor);

  return (
    /^\d+(\.\d{1,2})?$/.test(texto) &&
    Number.isFinite(Number(texto)) &&
    Number(texto) > 0 &&
    Number(texto) <= 999999999999.99
  );
}

function decimalOpcionalValido(valor, casas) {
  if (valor === null || valor === undefined || valor === "") {
    return true;
  }

  if (!numeroOuTextoNumerico(valor)) {
    return false;
  }

  const texto = typeof valor === "string" ? valor.trim() : String(valor);
  const regex = new RegExp(`^\\d+(\\.\\d{1,${casas}})?$`);

  return regex.test(texto) && Number.isFinite(Number(texto));
}

function decimalOuNull(valor) {
  if (valor === null || valor === undefined || valor === "") {
    return null;
  }

  if (!numeroOuTextoNumerico(valor)) {
    return NaN;
  }

  return Number(valor);
}

function obterDadosInvestimento(bodyOriginal) {
  const body =
    bodyOriginal &&
    typeof bodyOriginal === "object" &&
    !Array.isArray(bodyOriginal)
      ? bodyOriginal
      : {};

  return {
    nome: typeof body.nome === "string" ? body.nome.trim() : "",
    tipo: body.tipo,

    instituicao:
      typeof body.instituicao === "string"
        ? body.instituicao.trim() || null
        : null,

    ticker: typeof body.ticker === "string" ? body.ticker.trim() || null : null,

    data_aplicacao:
      body.data_aplicacao === undefined || body.data_aplicacao === ""
        ? null
        : body.data_aplicacao,

    descricao:
      typeof body.descricao === "string" ? body.descricao.trim() || null : null,

    modalidade_rendimento: body.modalidade_rendimento || null,

    taxa_juros: decimalOuNull(body.taxa_juros),

    periodicidade_taxa: body.periodicidade_taxa || null,

    percentual_indice: decimalOuNull(body.percentual_indice),

    taxa_referencia_anual: decimalOuNull(body.taxa_referencia_anual),

    data_vencimento:
      body.data_vencimento === undefined || body.data_vencimento === ""
        ? null
        : body.data_vencimento,
  };
}

function validarDadosInvestimento(dados) {
  if (
    !dados.nome ||
    dados.nome.length > 150 ||
    !tiposInvestimento.includes(dados.tipo) ||
    (dados.instituicao && dados.instituicao.length > 100) ||
    (dados.ticker && dados.ticker.length > 20) ||
    (dados.descricao && dados.descricao.length > 1000) ||
    (dados.data_aplicacao && !dataValida(dados.data_aplicacao)) ||
    (dados.data_vencimento && !dataValida(dados.data_vencimento))
  ) {
    return "Confira os dados básicos do investimento.";
  }

  if (
    dados.data_aplicacao &&
    dados.data_vencimento &&
    dados.data_vencimento < dados.data_aplicacao
  ) {
    return "O vencimento não pode ser anterior à aplicação.";
  }

  if (
    !decimalOpcionalValido(dados.taxa_juros, 6) ||
    !decimalOpcionalValido(dados.percentual_indice, 6) ||
    !decimalOpcionalValido(dados.taxa_referencia_anual, 6)
  ) {
    return "Confira os valores das taxas informadas.";
  }

  const valores = [
    dados.taxa_juros,
    dados.percentual_indice,
    dados.taxa_referencia_anual,
  ];

  for (const valor of valores) {
    if (valor !== null && (valor < 0 || valor > 100000)) {
      return "As taxas informadas estão fora do limite permitido.";
    }
  }

  if (
    dados.modalidade_rendimento !== null &&
    !modalidadesRendimento.includes(dados.modalidade_rendimento)
  ) {
    return "Modalidade de rendimento inválida.";
  }

  if (
    dados.periodicidade_taxa !== null &&
    !periodicidades.includes(dados.periodicidade_taxa)
  ) {
    return "Periodicidade da taxa inválida.";
  }

  if (dados.tipo === "renda_fixa") {
    if (!dados.modalidade_rendimento) {
      return "Selecione a modalidade de rendimento da renda fixa.";
    }

    if (
      dados.modalidade_rendimento === "prefixado" ||
      dados.modalidade_rendimento === "outro"
    ) {
      if (dados.taxa_juros === null || !dados.periodicidade_taxa) {
        return "Informe a taxa de juros e sua periodicidade.";
      }
    }

    if (
      dados.modalidade_rendimento === "cdi" ||
      dados.modalidade_rendimento === "selic"
    ) {
      if (
        dados.percentual_indice === null ||
        dados.taxa_referencia_anual === null
      ) {
        return "Informe o percentual do índice e sua taxa anual de referência.";
      }
    }

    if (dados.modalidade_rendimento === "ipca_mais") {
      if (dados.taxa_juros === null || dados.taxa_referencia_anual === null) {
        return "Informe o adicional de juros e a taxa anual do IPCA.";
      }
    }

    if (
      dados.modalidade_rendimento === "poupanca" &&
      dados.taxa_referencia_anual === null
    ) {
      return "Informe a taxa anual estimada da poupança.";
    }
  }

  return null;
}

// CALCULAR TAXA ANUAL EFETIVA
function calcularTaxaAnual(dados) {
  const modalidade = dados.modalidade_rendimento;

  if (!modalidade) {
    return null;
  }

  if (modalidade === "prefixado" || modalidade === "outro") {
    const taxa = Number(dados.taxa_juros) / 100;

    if (dados.periodicidade_taxa === "mensal") {
      return Math.pow(1 + taxa, 12) - 1;
    }

    return taxa;
  }

  if (modalidade === "cdi" || modalidade === "selic") {
    const referencia = Number(dados.taxa_referencia_anual) / 100;
    const percentual = Number(dados.percentual_indice) / 100;

    return referencia * percentual;
  }

  if (modalidade === "ipca_mais") {
    const ipca = Number(dados.taxa_referencia_anual) / 100;
    const adicional = Number(dados.taxa_juros) / 100;

    return (1 + ipca) * (1 + adicional) - 1;
  }

  if (modalidade === "poupanca") {
    return Number(dados.taxa_referencia_anual) / 100;
  }

  return null;
}

// CALCULAR MESES ATÉ O VENCIMENTO
function calcularMesesAteVencimento(dataVencimento) {
  if (!dataVencimento) {
    return null;
  }

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const vencimento = new Date(`${dataVencimento}T00:00:00`);

  if (vencimento <= hoje) {
    return 0;
  }

  let meses =
    (vencimento.getFullYear() - hoje.getFullYear()) * 12 +
    vencimento.getMonth() -
    hoje.getMonth();

  if (vencimento.getDate() > hoje.getDate()) {
    meses += 1;
  }

  return Math.max(meses, 0);
}

// CALCULAR PROJEÇÃO DO INVESTIMENTO
function calcularProjecao(investimento) {
  const saldo = Number(investimento.saldo_investido || 0);

  const taxaAnual = calcularTaxaAnual(investimento);

  if (
    taxaAnual === null ||
    !Number.isFinite(taxaAnual) ||
    taxaAnual < 0 ||
    taxaAnual > 1000 ||
    saldo <= 0
  ) {
    return {
      taxa_mensal_efetiva: null,
      rendimento_estimado_mes: null,
      rendimento_estimado_ano: null,
      valor_projetado_vencimento: null,
      rendimento_projetado_vencimento: null,
      meses_ate_vencimento: null,
    };
  }

  const taxaMensal = Math.pow(1 + taxaAnual, 1 / 12) - 1;

  const rendimentoMensal = saldo * taxaMensal;

  const rendimentoAnual = saldo * taxaAnual;

  const meses = calcularMesesAteVencimento(investimento.data_vencimento);

  let valorVencimento = null;
  let rendimentoVencimento = null;

  if (meses !== null) {
    valorVencimento = saldo * Math.pow(1 + taxaMensal, meses);
    rendimentoVencimento = valorVencimento - saldo;
  }

  return {
    taxa_mensal_efetiva: Number((taxaMensal * 100).toFixed(6)),
    rendimento_estimado_mes: Number(rendimentoMensal.toFixed(2)),
    rendimento_estimado_ano: Number(rendimentoAnual.toFixed(2)),
    valor_projetado_vencimento:
      valorVencimento === null ? null : Number(valorVencimento.toFixed(2)),
    rendimento_projetado_vencimento:
      rendimentoVencimento === null
        ? null
        : Number(rendimentoVencimento.toFixed(2)),
    meses_ate_vencimento: meses,
  };
}

// LISTAR INVESTIMENTOS
router.get("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  try {
    const [investimentos] = await pool.execute(
      `
        SELECT
          i.id_investimento,
          i.nome,
          i.tipo,
          i.instituicao,
          i.ticker,
          i.data_aplicacao,
          i.descricao,
          i.status,
          i.data_cadastro,

          i.modalidade_rendimento,
          i.taxa_juros,
          i.periodicidade_taxa,
          i.percentual_indice,
          i.taxa_referencia_anual,
          i.data_vencimento,

          COALESCE(SUM(
            CASE
              WHEN m.tipo = 'aporte' THEN m.valor
              WHEN m.tipo = 'rendimento' THEN m.valor
              WHEN m.tipo = 'resgate' THEN -m.valor
              WHEN m.tipo = 'taxa' THEN -m.valor
              ELSE 0
            END
          ), 0) AS saldo_investido,

          COALESCE(SUM(
            CASE WHEN m.tipo = 'aporte' THEN m.valor ELSE 0 END
          ), 0) AS total_aportado,

          COALESCE(SUM(
            CASE WHEN m.tipo = 'resgate' THEN m.valor ELSE 0 END
          ), 0) AS total_resgatado,

          COALESCE(SUM(
            CASE WHEN m.tipo = 'rendimento' THEN m.valor ELSE 0 END
          ), 0) AS total_rendimentos,

          COALESCE(SUM(
            CASE WHEN m.tipo = 'taxa' THEN m.valor ELSE 0 END
          ), 0) AS total_taxas

        FROM investimentos i

        LEFT JOIN movimentacoes_investimento m
          ON m.id_investimento = i.id_investimento
          AND m.id_usuario = i.id_usuario

        WHERE i.id_usuario = ?

        GROUP BY i.id_investimento

        ORDER BY i.data_cadastro DESC
      `,
      [idUsuario],
    );

    const resultado = investimentos.map(function (investimento) {
      return {
        ...investimento,
        ...calcularProjecao(investimento),
      };
    });

    res.json(resultado);
  } catch (erro) {
    registrarErro("investimentos", erro);

    res.status(500).json({
      erro: "Não foi possível carregar os investimentos.",
    });
  }
});

// CADASTRAR INVESTIMENTO
router.post("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const dados = obterDadosInvestimento(req.body);

  const erroValidacao = validarDadosInvestimento(dados);

  if (erroValidacao) {
    return res.status(400).json({
      erro: erroValidacao,
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
        INSERT INTO investimentos (
          id_usuario,
          nome,
          tipo,
          instituicao,
          ticker,
          data_aplicacao,
          descricao,
          modalidade_rendimento,
          taxa_juros,
          periodicidade_taxa,
          percentual_indice,
          taxa_referencia_anual,
          data_vencimento
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        idUsuario,
        dados.nome,
        dados.tipo,
        dados.instituicao,
        dados.ticker,
        dados.data_aplicacao,
        dados.descricao,
        dados.modalidade_rendimento,
        dados.taxa_juros,
        dados.periodicidade_taxa,
        dados.percentual_indice,
        dados.taxa_referencia_anual,
        dados.data_vencimento,
      ],
    );

    res.status(201).json({
      mensagem: "Investimento cadastrado com sucesso!",
      id_investimento: resultado.insertId,
    });
  } catch (erro) {
    registrarErro("investimentos", erro);

    res.status(500).json({
      erro: "Erro ao cadastrar investimento.",
    });
  }
});

// EDITAR INVESTIMENTO
router.put("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const id = idPositivo(req.params.id);

  const dados = obterDadosInvestimento(req.body);

  const erroValidacao = validarDadosInvestimento(dados);

  if (id === null || erroValidacao) {
    return res.status(400).json({
      erro: erroValidacao || "Confira os dados informados.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
        UPDATE investimentos
        SET
          nome = ?,
          tipo = ?,
          instituicao = ?,
          ticker = ?,
          data_aplicacao = ?,
          descricao = ?,
          modalidade_rendimento = ?,
          taxa_juros = ?,
          periodicidade_taxa = ?,
          percentual_indice = ?,
          taxa_referencia_anual = ?,
          data_vencimento = ?
        WHERE id_investimento = ?
          AND id_usuario = ?
          AND status = 'ativo'
      `,
      [
        dados.nome,
        dados.tipo,
        dados.instituicao,
        dados.ticker,
        dados.data_aplicacao,
        dados.descricao,
        dados.modalidade_rendimento,
        dados.taxa_juros,
        dados.periodicidade_taxa,
        dados.percentual_indice,
        dados.taxa_referencia_anual,
        dados.data_vencimento,
        id,
        idUsuario,
      ],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Investimento não encontrado ou encerrado.",
      });
    }

    res.json({
      mensagem: "Investimento atualizado com sucesso!",
    });
  } catch (erro) {
    registrarErro("investimentos", erro);

    res.status(500).json({
      erro: "Erro ao atualizar investimento.",
    });
  }
});

// ENCERRAR INVESTIMENTO
router.patch("/:id/encerrar", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const id = idPositivo(req.params.id);

  if (id === null) {
    return res.status(400).json({
      erro: "Identificador inválido.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
        UPDATE investimentos
        SET status = 'encerrado'
        WHERE id_investimento = ?
          AND id_usuario = ?
          AND status = 'ativo'
      `,
      [id, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Investimento não encontrado ou já encerrado.",
      });
    }

    res.json({
      mensagem: "Investimento encerrado com sucesso!",
    });
  } catch (erro) {
    registrarErro("investimentos", erro);

    res.status(500).json({
      erro: "Erro ao encerrar investimento.",
    });
  }
});

// LISTAR MOVIMENTACOES
router.get("/:id/movimentacoes", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const id = idPositivo(req.params.id);

  if (id === null) {
    return res.status(400).json({
      erro: "Identificador inválido.",
    });
  }

  try {
    const [movimentacoes] = await pool.execute(
      `
        SELECT
          m.id_movimentacao,
          m.id_investimento,
          m.id_conta,
          m.tipo,
          m.valor,
          m.quantidade,
          m.preco_unitario,
          m.data_movimentacao,
          m.descricao,
          c.nome AS conta

        FROM movimentacoes_investimento m

        LEFT JOIN contas c
          ON c.id_conta = m.id_conta
          AND c.id_usuario = m.id_usuario

        WHERE m.id_investimento = ?
          AND m.id_usuario = ?

        ORDER BY m.data_movimentacao DESC, m.id_movimentacao DESC
      `,
      [id, idUsuario],
    );

    res.json(movimentacoes);
  } catch (erro) {
    registrarErro("investimentos", erro);

    res.status(500).json({
      erro: "Erro ao carregar movimentações do investimento.",
    });
  }
});

// REGISTRAR MOVIMENTACAO
router.post("/:id/movimentacoes", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idInvestimento = idPositivo(req.params.id);
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const conta = idOpcional(corpo.id_conta);
  const descricao = textoOpcional(corpo.descricao, 255);

  const dados = {
    tipo: corpo.tipo,
    valor:
      typeof corpo.valor === "string" ? corpo.valor.trim() : corpo.valor,
    id_conta: conta.valor,
    quantidade: corpo.quantidade !== undefined ? corpo.quantidade : null,
    preco_unitario:
      corpo.preco_unitario !== undefined ? corpo.preco_unitario : null,
    data_movimentacao: corpo.data_movimentacao,
    descricao: descricao.valor,
  };

  if (
    idInvestimento === null ||
    !tiposMovimentacao.includes(dados.tipo) ||
    !valorValido(dados.valor) ||
    !conta.ok ||
    !descricao.ok ||
    !decimalOpcionalValido(dados.quantidade, 8) ||
    !decimalOpcionalValido(dados.preco_unitario, 8) ||
    !dataValida(dados.data_movimentacao)
  ) {
    return res.status(400).json({
      erro: "Confira os dados da movimentação.",
    });
  }

  if (
    (dados.quantidade !== null && Number(dados.quantidade) <= 0) ||
    (dados.preco_unitario !== null && Number(dados.preco_unitario) <= 0)
  ) {
    return res.status(400).json({
      erro: "Quantidade e preço unitário devem ser maiores que zero.",
    });
  }

  if (
    (dados.quantidade !== null && Number(dados.quantidade) > 9999999999.99999999) ||
    (dados.preco_unitario !== null && Number(dados.preco_unitario) > 99999.99999999)
  ) {
    return res.status(400).json({
      erro: "Quantidade ou preço unitário fora do limite permitido.",
    });
  }

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    // BLOQUEAR O INVESTIMENTO DURANTE A MOVIMENTAÇÃO
    const [investimentos] = await conexao.execute(
      `
        SELECT id_investimento, nome
        FROM investimentos
        WHERE id_investimento = ?
          AND id_usuario = ?
          AND status = 'ativo'
        FOR UPDATE
      `,
      [idInvestimento, idUsuario],
    );

    if (investimentos.length === 0) {
      throw new ErroValidacao("Investimento não encontrado ou encerrado.");
    }

    const investimento = investimentos[0];

    // CONFERIR SALDO DO INVESTIMENTO ANTES DE RESGATE OU TAXA
    if (dados.tipo === "resgate" || dados.tipo === "taxa") {
      const [saldosInvestimento] = await conexao.execute(
        `
          SELECT
            COALESCE(SUM(
              CASE
                WHEN tipo = 'aporte' THEN valor
                WHEN tipo = 'rendimento' THEN valor
                WHEN tipo = 'resgate' THEN -valor
                WHEN tipo = 'taxa' THEN -valor
                ELSE 0
              END
            ), 0) AS saldo_investido
          FROM movimentacoes_investimento
          WHERE id_investimento = ?
            AND id_usuario = ?
        `,
        [idInvestimento, idUsuario],
      );

      const saldoInvestido = Number(saldosInvestimento[0].saldo_investido);
      const valorMovimentacao = Number(dados.valor);

      if (saldoInvestido <= 0 || valorMovimentacao > saldoInvestido) {
        throw new ErroValidacao(
          `Saldo insuficiente no investimento. Disponível: R$ ${saldoInvestido.toFixed(2)}.`,
        );
      }
    }

    // VALIDAR A CONTA VINCULADA
    if (dados.id_conta !== null) {
      const [contas] = await conexao.execute(
        `
          SELECT
            c.id_conta,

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
            ), 0) AS saldo_atual

          FROM contas c

          WHERE c.id_conta = ?
            AND c.id_usuario = ?
            AND c.status = 'ativa'

          FOR UPDATE
        `,
        [dados.id_conta, idUsuario],
      );

      if (contas.length === 0) {
        throw new ErroValidacao("Selecione uma conta ativa válida.");
      }

      const saldoConta = Number(contas[0].saldo_atual);

      // APORTE E TAXA SÃO SAÍDAS DA CONTA
      if (dados.tipo === "aporte" || dados.tipo === "taxa") {
        if (Number(dados.valor) > saldoConta) {
          throw new ErroValidacao(
            `Saldo insuficiente na conta. Disponível: R$ ${saldoConta.toFixed(2)}.`,
          );
        }
      }
    }

    // REGISTRAR MOVIMENTAÇÃO DO INVESTIMENTO
    const [resultado] = await conexao.execute(
      `
        INSERT INTO movimentacoes_investimento (
          id_usuario,
          id_investimento,
          id_conta,
          tipo,
          valor,
          quantidade,
          preco_unitario,
          data_movimentacao,
          descricao
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        idUsuario,
        idInvestimento,
        dados.id_conta,
        dados.tipo,
        dados.valor,
        dados.quantidade,
        dados.preco_unitario,
        dados.data_movimentacao,
        dados.descricao,
      ],
    );

    // REGISTRAR O REFLEXO DA MOVIMENTAÇÃO NA CONTA
    if (dados.id_conta !== null) {
      const tipoLancamento =
        dados.tipo === "aporte" || dados.tipo === "taxa"
          ? "despesa"
          : "receita";

      const descricaoLancamento =
        `Investimento: ${investimento.nome} - ${dados.tipo}`.slice(0, 150);

      await conexao.execute(
        `
          INSERT INTO lancamentos (
            id_usuario,
            id_conta,
            id_categoria,
            id_fonte_renda,
            tipo,
            descricao,
            valor,
            data_lancamento,
            data_vencimento,
            data_pagamento,
            status,
            observacao
          )
          VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, NULL, ?, 'pago', ?)
        `,
        [
          idUsuario,
          dados.id_conta,
          tipoLancamento,
          descricaoLancamento,
          dados.valor,
          dados.data_movimentacao,
          dados.data_movimentacao,
          `Movimentação vinculada ao investimento #${idInvestimento}.`,
        ],
      );
    }

    await conexao.commit();

    res.status(201).json({
      mensagem: "Movimentação registrada com sucesso!",
      id_movimentacao: resultado.insertId,
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        erro: erro.message,
      });
    }

    registrarErro("Erro ao registrar movimentação:", erro);

    return res.status(500).json({
      erro: "Erro ao registrar movimentação.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

module.exports = router;
