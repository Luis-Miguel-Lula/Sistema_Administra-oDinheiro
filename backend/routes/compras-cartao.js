const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");

const router = express.Router();

router.use(verificarSessao);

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
    throw new Error("Não foi possível localizar a fatura.");
  }

  if (faturas[0].status !== "aberta") {
    throw new Error(`A fatura de ${mesReferencia} já está fechada ou paga.`);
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
    console.error("Erro ao listar compras:", erro);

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
    console.error("Erro ao listar faturas:", erro);

    return res.status(500).json({
      mensagem: "Erro ao carregar as faturas.",
    });
  }
});

// CADASTRAR COMPRA À VISTA OU PARCELADA
router.post("/compras", async (req, res) => {
  const conexao = await pool.getConnection();

  try {
    const idUsuario = req.usuario.id_usuario;

    const {
      id_cartao,
      id_categoria,
      descricao,
      valor_total,
      quantidade_parcelas,
      data_compra,
    } = req.body;

    const idCartao = Number(id_cartao);
    const valor = Number(valor_total);
    const quantidade = Number(quantidade_parcelas);

    if (
      !Number.isInteger(idCartao) ||
      idCartao <= 0 ||
      !descricao ||
      !descricao.trim() ||
      !Number.isFinite(valor) ||
      valor <= 0 ||
      !Number.isInteger(quantidade) ||
      quantidade < 1 ||
      quantidade > 48 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data_compra || "")
    ) {
      return res.status(400).json({
        mensagem: "Confira os dados da compra.",
      });
    }

    const [anoCompra, mesCompra, diaCompra] = data_compra
      .split("-")
      .map(Number);

    const dataValida = new Date(anoCompra, mesCompra - 1, diaCompra);

    if (
      dataValida.getFullYear() !== anoCompra ||
      dataValida.getMonth() !== mesCompra - 1 ||
      dataValida.getDate() !== diaCompra
    ) {
      return res.status(400).json({
        mensagem: "A data da compra é inválida.",
      });
    }

    if (
      id_categoria !== null &&
      id_categoria !== undefined &&
      id_categoria !== ""
    ) {
      const [categorias] = await conexao.query(
        `SELECT id_categoria
                 FROM categorias
                 WHERE id_categoria = ?
                   AND id_usuario = ?
                   AND status = TRUE`,
        [Number(id_categoria), idUsuario],
      );

      if (categorias.length === 0) {
        return res.status(400).json({
          mensagem: "A categoria selecionada não é válida.",
        });
      }
    }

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
        id_categoria ? Number(id_categoria) : null,
        descricao.trim(),
        valorTotalCompra,
        quantidade,
        data_compra,
      ],
    );

    const mesInicial = calcularMesInicial(
      data_compra,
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
    await conexao.rollback();

    console.error("Erro ao cadastrar compra:", erro);

    return res.status(500).json({
      mensagem: erro.message || "Erro ao cadastrar a compra.",
    });
  } finally {
    conexao.release();
  }
});

module.exports = router;
