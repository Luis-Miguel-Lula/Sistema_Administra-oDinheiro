const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { ErroValidacao } = require("../utils/erros");
const {
  idPositivo,
  idOpcional,
  textoObrigatorio,
  textoOpcional,
  numeroOuTextoNumerico,
} = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

const tipos = ["receita", "despesa"];
const statusPermitidos = ["pendente", "pago"];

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

function normalizarDadosLancamento(corpoOriginal) {
  const corpo =
    corpoOriginal &&
    typeof corpoOriginal === "object" &&
    !Array.isArray(corpoOriginal)
      ? corpoOriginal
      : {};

  const idCategoria = idOpcional(corpo.id_categoria);
  const idFonteRenda = idOpcional(corpo.id_fonte_renda);
  const observacao = textoOpcional(corpo.observacao, 1000);
  const dataVencimento =
    corpo.data_vencimento === undefined || corpo.data_vencimento === ""
      ? null
      : corpo.data_vencimento;
  const dataPagamento =
    corpo.data_pagamento === undefined || corpo.data_pagamento === ""
      ? null
      : corpo.data_pagamento;

  const dados = {
    tipo: corpo.tipo,
    status: corpo.status,
    id_conta: idPositivo(corpo.id_conta),
    id_categoria: idCategoria.valor,
    id_fonte_renda: idFonteRenda.valor,
    descricao: textoObrigatorio(corpo.descricao, 150),
    valor:
      typeof corpo.valor === "string" ? corpo.valor.trim() : corpo.valor,
    data_lancamento: corpo.data_lancamento,
    data_vencimento: dataVencimento,
    data_pagamento: dataPagamento,
    observacao: observacao.valor,
  };

  const valido = Boolean(
    dados.id_conta !== null &&
      idCategoria.ok &&
      idFonteRenda.ok &&
      observacao.ok &&
      tipos.includes(dados.tipo) &&
      statusPermitidos.includes(dados.status) &&
      dados.descricao &&
      valorValido(dados.valor) &&
      dataValida(dados.data_lancamento) &&
      (dados.data_vencimento === null ||
        dataValida(dados.data_vencimento)) &&
      (dados.data_pagamento === null || dataValida(dados.data_pagamento)),
  );

  return { dados, valido };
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

// LISTAR CATEGORIAS
router.get("/categorias", async (req, res) => {
  try {
    const [categorias] = await pool.execute(
      `
            SELECT id_categoria, nome, tipo
            FROM categorias
            WHERE id_usuario = ?
            AND status = TRUE
            ORDER BY nome
        `,
      [req.usuario.id_usuario],
    );

    res.json(categorias);
  } catch (erro) {
    registrarErro("lancamentos", erro);
    res.status(500).json({
      erro: "Erro ao carregar categorias.",
    });
  }
});

// LISTAR FONTES DE RENDA
router.get("/fontes-renda", async (req, res) => {
  try {
    const [fontes] = await pool.execute(
      `
            SELECT id_fonte_renda, nome, tipo
            FROM fontes_renda
            WHERE id_usuario = ?
            AND status = TRUE
            ORDER BY nome
        `,
      [req.usuario.id_usuario],
    );

    res.json(fontes);
  } catch (erro) {
    registrarErro("lancamentos", erro);
    res.status(500).json({
      erro: "Erro ao carregar fontes de renda.",
    });
  }
});

// LISTAR MOVIMENTACOES
router.get("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const { tipo, status } = req.query;

  if (tipo && !tipos.includes(tipo)) {
    return res.status(400).json({ erro: "Tipo inválido." });
  }

  if (status && !["pendente", "pago", "cancelado"].includes(status)) {
    return res.status(400).json({ erro: "Status inválido." });
  }

  try {
    let sql = `
            SELECT
                l.id_lancamento,
                l.id_conta,
                l.id_categoria,
                l.id_fonte_renda,
                l.tipo,
                l.descricao,
                l.valor,
                l.data_lancamento,
                l.data_vencimento,
                l.data_pagamento,
                l.status,
                l.observacao,
                c.nome AS conta,
                cat.nome AS categoria,
                f.nome AS fonte_renda

            FROM lancamentos l

            INNER JOIN contas c
                ON c.id_conta = l.id_conta
                AND c.id_usuario = l.id_usuario

            LEFT JOIN categorias cat
                ON cat.id_categoria = l.id_categoria
                AND cat.id_usuario = l.id_usuario

            LEFT JOIN fontes_renda f
                ON f.id_fonte_renda = l.id_fonte_renda
                AND f.id_usuario = l.id_usuario

            WHERE l.id_usuario = ?
        `;

    const parametros = [idUsuario];

    if (tipo) {
      sql += " AND l.tipo = ?";
      parametros.push(tipo);
    }

    if (status) {
      sql += " AND l.status = ?";
      parametros.push(status);
    }

    sql += " ORDER BY l.data_lancamento DESC, l.id_lancamento DESC";

    const [lancamentos] = await pool.execute(sql, parametros);

    res.json(lancamentos);
  } catch (erro) {
    registrarErro("lancamentos", erro);
    res.status(500).json({
      erro: "Erro ao carregar movimentações.",
    });
  }
});

// VALIDAR CONTA, CATEGORIA E FONTE
async function validarRelacionamentos(conexao, idUsuario, dados) {
  const [contas] = await conexao.execute(
    `
        SELECT id_conta
        FROM contas
        WHERE id_conta = ?
        AND id_usuario = ?
        AND status = 'ativa'
    `,
    [dados.id_conta, idUsuario],
  );

  if (contas.length === 0) {
    throw new ErroValidacao("Selecione uma conta ativa válida.");
  }

  if (dados.id_categoria) {
    const [categorias] = await conexao.execute(
      `
            SELECT id_categoria
            FROM categorias
            WHERE id_categoria = ?
            AND id_usuario = ?
            AND tipo = ?
            AND status = TRUE
        `,
      [dados.id_categoria, idUsuario, dados.tipo],
    );

    if (categorias.length === 0) {
      throw new ErroValidacao("Categoria inválida para esta movimentação.");
    }
  }

  if (dados.id_fonte_renda) {
    if (dados.tipo !== "receita") {
      throw new ErroValidacao("Despesas não podem possuir fonte de renda.");
    }

    const [fontes] = await conexao.execute(
      `
            SELECT id_fonte_renda
            FROM fontes_renda
            WHERE id_fonte_renda = ?
            AND id_usuario = ?
            AND status = TRUE
        `,
      [dados.id_fonte_renda, idUsuario],
    );

    if (fontes.length === 0) {
      throw new ErroValidacao("Fonte de renda inválida.");
    }
  }
}

// CADASTRAR MOVIMENTACAO
router.post("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const { dados, valido } = normalizarDadosLancamento(req.body);

  if (!valido) {
    return res.status(400).json({
      erro: "Confira os dados da movimentação.",
    });
  }

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    await validarRelacionamentos(conexao, idUsuario, dados);

    const dataPagamento =
      dados.status === "pago"
        ? dados.data_pagamento || dados.data_lancamento
        : null;

    if (dataPagamento && !dataValida(dataPagamento)) {
      throw new ErroValidacao("Data de pagamento inválida.");
    }

    const [resultado] = await conexao.execute(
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
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
      [
        idUsuario,
        dados.id_conta,
        dados.id_categoria,
        dados.id_fonte_renda,
        dados.tipo,
        dados.descricao,
        dados.valor,
        dados.data_lancamento,
        dados.data_vencimento,
        dataPagamento,
        dados.status,
        dados.observacao,
      ],
    );

    await conexao.commit();

    return res.status(201).json({
      mensagem: "Movimentação cadastrada com sucesso!",
      id_lancamento: resultado.insertId,
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        erro: erro.message,
      });
    }

    registrarErro("Erro ao cadastrar movimentação:", erro);

    return res.status(500).json({
      erro: "Erro ao cadastrar movimentação.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// EDITAR MOVIMENTACAO
router.put("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const id = idPositivo(req.params.id);

  if (id === null) {
    return res.status(400).json({ erro: "ID inválido." });
  }

  const { dados, valido } = normalizarDadosLancamento(req.body);

  if (!valido) {
    return res.status(400).json({
      erro: "Confira os dados informados.",
    });
  }

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    const [existentes] = await conexao.execute(
      `
            SELECT id_lancamento
            FROM lancamentos
            WHERE id_lancamento = ?
            AND id_usuario = ?
            AND status <> 'cancelado'
            FOR UPDATE
        `,
      [id, idUsuario],
    );

    if (existentes.length === 0) {
      throw new ErroValidacao("Movimentação não encontrada ou cancelada.");
    }

    await validarRelacionamentos(conexao, idUsuario, dados);

    const dataPagamento =
      dados.status === "pago"
        ? dados.data_pagamento || dados.data_lancamento
        : null;

    if (dataPagamento && !dataValida(dataPagamento)) {
      throw new ErroValidacao("Data de pagamento inválida.");
    }

    await conexao.execute(
      `
            UPDATE lancamentos
            SET
                id_conta = ?,
                id_categoria = ?,
                id_fonte_renda = ?,
                tipo = ?,
                descricao = ?,
                valor = ?,
                data_lancamento = ?,
                data_vencimento = ?,
                data_pagamento = ?,
                status = ?,
                observacao = ?
            WHERE id_lancamento = ?
            AND id_usuario = ?
        `,
      [
        dados.id_conta,
        dados.id_categoria,
        dados.id_fonte_renda,
        dados.tipo,
        dados.descricao,
        dados.valor,
        dados.data_lancamento,
        dados.data_vencimento,
        dataPagamento,
        dados.status,
        dados.observacao,
        id,
        idUsuario,
      ],
    );

    await conexao.commit();

    return res.json({
      mensagem: "Movimentação atualizada com sucesso!",
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        erro: erro.message,
      });
    }

    registrarErro("Erro ao editar movimentação:", erro);

    return res.status(500).json({
      erro: "Erro ao editar movimentação.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// CANCELAR MOVIMENTACAO
router.patch("/:id/cancelar", async (req, res) => {
  const id = idPositivo(req.params.id);
  const idUsuario = req.usuario.id_usuario;

  if (id === null) {
    return res.status(400).json({ erro: "ID inválido." });
  }

  try {
    const [resultado] = await pool.execute(
      `
            UPDATE lancamentos
            SET status = 'cancelado'
            WHERE id_lancamento = ?
            AND id_usuario = ?
            AND status <> 'cancelado'
        `,
      [id, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Movimentação não encontrada ou já cancelada.",
      });
    }

    res.json({
      mensagem: "Movimentação cancelada com sucesso!",
    });
  } catch (erro) {
    registrarErro("lancamentos", erro);

    res.status(500).json({
      erro: "Erro ao cancelar movimentação.",
    });
  }
});

module.exports = router;
