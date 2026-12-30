const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { ErroValidacao } = require("../utils/erros");
const {
  idPositivo,
  idOpcional,
  textoOpcional,
  numeroOuTextoNumerico,
  inteiroEntre,
} = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

function dataValida(data) {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return false;
  }

  const [ano, mes, dia] = data.split("-").map(Number);
  const dataObj = new Date(Date.UTC(ano, mes - 1, dia));

  return (
    dataObj.getUTCFullYear() === ano &&
    dataObj.getUTCMonth() === mes - 1 &&
    dataObj.getUTCDate() === dia
  );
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

// Retorna o último dia de um mês
function ultimoDiaDoMes(ano, mes) {
  return new Date(ano, mes, 0).getDate();
}

// Soma meses sem perder o controle do ano
function adicionarMeses(ano, mes, quantidade) {
  const data = new Date(ano, mes - 1 + quantidade, 1);

  return {
    ano: data.getFullYear(),
    mes: data.getMonth() + 1,
  };
}

// Monta uma data no formato YYYY-MM-DD
function montarData(ano, mes, dia) {
  const diaFinal = Math.min(dia, ultimoDiaDoMes(ano, mes));

  return [
    ano,
    String(mes).padStart(2, "0"),
    String(diaFinal).padStart(2, "0"),
  ].join("-");
}

// Calcula em qual fatura a compra deve entrar
function calcularMesInicial(dataCompra, diaFechamento) {
  const [ano, mes, dia] = dataCompra.split("-").map(Number);

  if (dia <= diaFechamento) {
    return { ano, mes };
  }

  return adicionarMeses(ano, mes, 1);
}

// Cria ou localiza uma fatura
async function obterOuCriarFatura(
  conexao,
  idUsuario,
  idCartao,
  ano,
  mes,
  diaFechamento,
  diaVencimento,
) {
  const mesReferencia = `${ano}-${String(mes).padStart(2, "0")}-01`;

  let dataFechamento = montarData(ano, mes, diaFechamento);

  let dataVencimento = montarData(ano, mes, diaVencimento);

  // O vencimento precisa ocorrer depois do fechamento
  if (dataVencimento <= dataFechamento) {
    const proximoMes = adicionarMeses(ano, mes, 1);

    dataVencimento = montarData(proximoMes.ano, proximoMes.mes, diaVencimento);
  }

  await conexao.query(
    `INSERT IGNORE INTO faturas (
            id_usuario,
            id_cartao,
            mes_referencia,
            data_fechamento,
            data_vencimento,
            status
        ) VALUES (?, ?, ?, ?, ?, 'aberta')`,
    [idUsuario, idCartao, mesReferencia, dataFechamento, dataVencimento],
  );

  const [faturas] = await conexao.query(
    `SELECT id_fatura, status
         FROM faturas
         WHERE id_cartao = ?
           AND id_usuario = ?
           AND mes_referencia = ?
         FOR UPDATE`,
    [idCartao, idUsuario, mesReferencia],
  );

  if (faturas.length === 0) {
    throw new ErroValidacao("Não foi possível localizar a fatura.");
  }

  if (faturas[0].status !== "aberta") {
    throw new ErroValidacao(
      `A fatura de ${mesReferencia} já está fechada ou paga.`,
    );
  }

  return faturas[0].id_fatura;
}

// LISTAR COMPRAS
router.get("/compras", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;

    const [compras] = await pool.query(
      `SELECT
                cc.id_compra,
                cc.id_cartao,
                cc.id_categoria,
                cc.descricao,
                cc.valor_total,
                cc.quantidade_parcelas,
                cc.data_compra,
                c.nome AS nome_cartao,
                c.bandeira,
                cat.nome AS nome_categoria
             FROM compras_cartao cc
             INNER JOIN cartoes c
                ON c.id_cartao = cc.id_cartao
               AND c.id_usuario = cc.id_usuario
             LEFT JOIN categorias cat
                ON cat.id_categoria = cc.id_categoria
               AND cat.id_usuario = cc.id_usuario
             WHERE cc.id_usuario = ?
             ORDER BY cc.data_compra DESC, cc.id_compra DESC`,
      [idUsuario],
    );

    return res.json(compras);
  } catch (erro) {
    registrarErro("Erro ao listar compras:", erro);

    return res.status(500).json({
      mensagem: "Erro ao carregar as compras.",
    });
  }
});

// LISTAR FATURAS
router.get("/faturas", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;

    const [faturas] = await pool.query(
      `SELECT
                f.id_fatura,
                f.id_cartao,
                f.mes_referencia,
                f.data_fechamento,
                f.data_vencimento,
                f.status,
                c.nome AS nome_cartao,
                COALESCE((
                    SELECT SUM(pc.valor)
                    FROM parcelas_cartao pc
                    WHERE pc.id_fatura = f.id_fatura
                      AND pc.id_usuario = f.id_usuario
                ), 0) AS valor_total,
                COALESCE((
                    SELECT SUM(pf.valor_pago)
                    FROM pagamentos_fatura pf
                    WHERE pf.id_fatura = f.id_fatura
                      AND pf.id_usuario = f.id_usuario
                ), 0) AS valor_pago
             FROM faturas f
             INNER JOIN cartoes c
                ON c.id_cartao = f.id_cartao
               AND c.id_usuario = f.id_usuario
             WHERE f.id_usuario = ?
             ORDER BY f.mes_referencia DESC`,
      [idUsuario],
    );

    const resultado = faturas.map((fatura) => {
      const total = Number(fatura.valor_total);
      const pago = Number(fatura.valor_pago);

      return {
        ...fatura,
        valor_total: total,
        valor_pago: pago,
        valor_pendente: Math.max(total - pago, 0),
      };
    });

    return res.json(resultado);
  } catch (erro) {
    registrarErro("Erro ao listar faturas:", erro);

    return res.status(500).json({
      mensagem: "Erro ao carregar as faturas.",
    });
  }
});

// CADASTRAR COMPRA À VISTA OU PARCELADA
router.post("/compras", async (req, res) => {
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};

  const idCartao = idPositivo(corpo.id_cartao);
  const categoria = idOpcional(corpo.id_categoria);
  const descricaoLimpa = textoOpcional(corpo.descricao, 255);
  const valorTotal = numeroOuTextoNumerico(corpo.valor_total)
    ? String(corpo.valor_total).trim()
    : "";
  const valor = Number(valorTotal);
  const quantidade = Number(corpo.quantidade_parcelas);

  if (
    idCartao === null ||
    !categoria.ok ||
    !descricaoLimpa.ok ||
    !descricaoLimpa.valor ||
    !valorTotal ||
    !/^\d+(\.\d{1,2})?$/.test(valorTotal) ||
    !Number.isFinite(valor) ||
    valor <= 0 ||
    valor > 999999999999.99 ||
    !inteiroEntre(corpo.quantidade_parcelas, 1, 48) ||
    !dataValida(corpo.data_compra)
  ) {
    return res.status(400).json({
      mensagem: "Confira os dados da compra.",
    });
  }

  const idCategoria = categoria.valor;
  let conexao;

  try {
    conexao = await pool.getConnection();

    if (idCategoria !== null) {
      const [categorias] = await conexao.query(
        `SELECT id_categoria
                 FROM categorias
                 WHERE id_categoria = ?
                   AND id_usuario = ?
                   AND status = TRUE`,
        [idCategoria, req.usuario.id_usuario],
      );

      if (categorias.length === 0) {
        return res.status(400).json({
          mensagem: "A categoria selecionada não é válida.",
        });
      }
    }

    const idUsuario = req.usuario.id_usuario;

    await conexao.beginTransaction();

    // Bloqueia o cartão durante a operação
    const [cartoes] = await conexao.query(
      `SELECT
                id_cartao,
                limite,
                dia_fechamento,
                dia_vencimento
             FROM cartoes
             WHERE id_cartao = ?
               AND id_usuario = ?
               AND status = 'ativo'
             FOR UPDATE`,
      [idCartao, idUsuario],
    );

    if (cartoes.length === 0) {
      await conexao.rollback();

      return res.status(404).json({
        mensagem: "Cartão não encontrado ou inativo.",
      });
    }

    const cartao = cartoes[0];

    // Calcula o limite já comprometido em parcelas não pagas
    const [usoAtual] = await conexao.query(
      `SELECT COALESCE(SUM(
                GREATEST(
                    COALESCE((
                        SELECT SUM(pc.valor)
                        FROM parcelas_cartao pc
                        WHERE pc.id_fatura = f.id_fatura
                          AND pc.id_usuario = f.id_usuario
                          AND pc.status = 'pendente'
                    ), 0)
                    -
                    COALESCE((
                        SELECT SUM(pf.valor_pago)
                        FROM pagamentos_fatura pf
                        WHERE pf.id_fatura = f.id_fatura
                          AND pf.id_usuario = f.id_usuario
                    ), 0),
                    0
                )
            ), 0) AS utilizado
             FROM faturas f
             WHERE f.id_cartao = ?
               AND f.id_usuario = ?
               AND f.status <> 'cancelada'`,
      [idCartao, idUsuario],
    );

    const limite = Number(cartao.limite);
    const utilizado = Number(usoAtual[0].utilizado);

    // Usa centavos para evitar erros de arredondamento
    const valorCentavos = Math.round(valor * 100);
    const parcelaBase = Math.floor(valorCentavos / quantidade);
    const resto = valorCentavos % quantidade;

    const valorTotalCompra = valorCentavos / 100;

    if (valorTotalCompra > limite - utilizado + 0.001) {
      await conexao.rollback();

      return res.status(400).json({
        mensagem: "Essa compra ultrapassa o limite disponível do cartão.",
        limite_disponivel: Math.max(limite - utilizado, 0),
      });
    }

    const [novaCompra] = await conexao.query(
      `INSERT INTO compras_cartao (
                id_usuario,
                id_cartao,
                id_categoria,
                descricao,
                valor_total,
                quantidade_parcelas,
                data_compra
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        idCartao,
        idCategoria,
        descricaoLimpa.valor,
        valorTotalCompra,
        quantidade,
        corpo.data_compra,
      ],
    );

    const mesInicial = calcularMesInicial(
      corpo.data_compra,
      Number(cartao.dia_fechamento),
    );

    for (let i = 0; i < quantidade; i++) {
      const mesFatura = adicionarMeses(mesInicial.ano, mesInicial.mes, i);

      const idFatura = await obterOuCriarFatura(
        conexao,
        idUsuario,
        idCartao,
        mesFatura.ano,
        mesFatura.mes,
        Number(cartao.dia_fechamento),
        Number(cartao.dia_vencimento),
      );

      const parcelaCentavos = parcelaBase + (i < resto ? 1 : 0);
      const valorParcela = parcelaCentavos / 100;

      await conexao.query(
        `INSERT INTO parcelas_cartao (
                    id_usuario,
                    id_compra,
                    id_fatura,
                    numero_parcela,
                    valor,
                    status
                ) VALUES (?, ?, ?, ?, ?, 'pendente')`,
        [idUsuario, novaCompra.insertId, idFatura, i + 1, valorParcela],
      );
    }

    await conexao.commit();

    return res.status(201).json({
      mensagem: "Compra cadastrada e parcelas distribuídas nas faturas!",
      id_compra: novaCompra.insertId,
      quantidade_parcelas: quantidade,
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        mensagem: erro.message,
      });
    }

    registrarErro("Erro ao cadastrar compra:", erro);

    return res.status(500).json({
      mensagem: "Erro ao cadastrar a compra.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// =====================================================
// PAGAR FATURA (PARCIAL OU INTEGRAL)
// =====================================================

router.post("/faturas/:id/pagamentos", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const idFatura = idPositivo(req.params.id);
  const idConta = idPositivo(corpo.id_conta);
  const valor = numeroOuTextoNumerico(corpo.valor_pago)
    ? String(corpo.valor_pago).trim().replace(",", ".")
    : "";
  const dataPagamento =
    corpo.data_pagamento === undefined ||
    corpo.data_pagamento === null ||
    corpo.data_pagamento === ""
      ? new Date().toISOString().slice(0, 10)
      : corpo.data_pagamento;
  const descricaoRecebida = textoOpcional(corpo.descricao, 255);

  if (
    idFatura === null ||
    idConta === null ||
    !valor ||
    !/^\d+(\.\d{1,2})?$/.test(valor) ||
    !Number.isFinite(Number(valor)) ||
    Number(valor) <= 0 ||
    Number(valor) > 999999999999.99 ||
    !dataValida(dataPagamento) ||
    !descricaoRecebida.ok
  ) {
    return res.status(400).json({
      erro: "Confira os dados do pagamento.",
    });
  }

  const valorCentavos = Math.round(Number(valor) * 100);
  const descricao =
    descricaoRecebida.valor || `Pagamento da fatura ${idFatura}`;

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    // 1. Localizar e bloquear a fatura
    const [faturas] = await conexao.execute(
      `
        SELECT id_fatura, status
        FROM faturas
        WHERE id_fatura = ?
          AND id_usuario = ?
        FOR UPDATE
      `,
      [idFatura, idUsuario],
    );

    if (faturas.length === 0) {
      throw new ErroValidacao("Fatura não encontrada.");
    }

    if (faturas[0].status === "paga") {
      throw new ErroValidacao("Esta fatura já está paga.");
    }

    if (faturas[0].status === "cancelada") {
      throw new ErroValidacao("Não é possível pagar uma fatura cancelada.");
    }

    // 2. Verificar a conta bancária
    const [contas] = await conexao.execute(
      `
        SELECT id_conta, saldo_inicial
        FROM contas
        WHERE id_conta = ?
          AND id_usuario = ?
          AND status = 'ativa'
        FOR UPDATE
      `,
      [idConta, idUsuario],
    );

    if (contas.length === 0) {
      throw new ErroValidacao("Selecione uma conta ativa válida.");
    }

    // 3. Calcular o saldo atual da conta
    const [saldos] = await conexao.execute(
      `
        SELECT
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
      `,
      [idConta, idUsuario],
    );

    const saldoCentavos = Math.round(Number(saldos[0].saldo_atual) * 100);

    if (valorCentavos > saldoCentavos) {
      throw new ErroValidacao("Saldo insuficiente na conta selecionada.");
    }

    // 4. Calcular o valor total da fatura
    const [totais] = await conexao.execute(
      `
        SELECT COALESCE(SUM(valor), 0) AS valor_total
        FROM parcelas_cartao
        WHERE id_fatura = ?
          AND id_usuario = ?
      `,
      [idFatura, idUsuario],
    );

    const [pagamentosAnteriores] = await conexao.execute(
      `
        SELECT COALESCE(SUM(valor_pago), 0) AS total_pago
        FROM pagamentos_fatura
        WHERE id_fatura = ?
          AND id_usuario = ?
      `,
      [idFatura, idUsuario],
    );

    const totalCentavos = Math.round(Number(totais[0].valor_total) * 100);

    const jaPagoCentavos = Math.round(
      Number(pagamentosAnteriores[0].total_pago) * 100,
    );

    const pendenteCentavos = totalCentavos - jaPagoCentavos;

    if (pendenteCentavos <= 0) {
      throw new ErroValidacao("Esta fatura não possui valor pendente.");
    }

    if (valorCentavos > pendenteCentavos) {
      throw new ErroValidacao(
        "O pagamento não pode ser maior que o valor pendente da fatura.",
      );
    }

    // 5. Registrar o pagamento da fatura
    await conexao.execute(
      `
        INSERT INTO pagamentos_fatura (
          id_usuario,
          id_fatura,
          id_conta,
          valor_pago,
          data_pagamento,
          descricao
        )
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [
        idUsuario,
        idFatura,
        idConta,
        (valorCentavos / 100).toFixed(2),
        dataPagamento,
        descricao,
      ],
    );

    // 6. Registrar a saída na conta bancária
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
        VALUES (?, ?, NULL, NULL, 'despesa', ?, ?, ?, NULL, ?, 'pago', ?)
      `,
      [
        idUsuario,
        idConta,
        descricao,
        (valorCentavos / 100).toFixed(2),
        dataPagamento,
        dataPagamento,
        `Pagamento registrado na fatura ${idFatura}.`,
      ],
    );

    // 7. Verificar se a fatura foi totalmente paga
    const totalPagoAtual = jaPagoCentavos + valorCentavos;

    if (totalPagoAtual >= totalCentavos) {
      await conexao.execute(
        `
          UPDATE faturas
          SET status = 'paga'
          WHERE id_fatura = ?
            AND id_usuario = ?
        `,
        [idFatura, idUsuario],
      );

      await conexao.execute(
        `
          UPDATE parcelas_cartao
          SET status = 'paga'
          WHERE id_fatura = ?
            AND id_usuario = ?
        `,
        [idFatura, idUsuario],
      );
    }

    await conexao.commit();

    return res.json({
      mensagem: "Pagamento registrado com sucesso!",
      valor_pago: valorCentavos / 100,
      valor_pendente: Math.max(totalCentavos - totalPagoAtual, 0) / 100,
      fatura_paga: totalPagoAtual >= totalCentavos,
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        erro: erro.message,
      });
    }

    registrarErro("Erro ao pagar fatura:", erro);

    return res.status(500).json({
      erro: "Não foi possível registrar o pagamento.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

module.exports = router;
