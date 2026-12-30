const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const {
  idPositivo,
  numeroOuTextoNumerico,
  textoOpcional,
} = require("../utils/validacao");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const router = express.Router();

router.use(verificarSessao);

// Validar data no formato AAAA-MM-DD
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

// Validar identificador
function idValido(id) {
  return idPositivo(id) !== null;
}

function normalizarDataOpcional(valor) {
  if (valor === undefined || valor === null || valor === "") {
    return null;
  }

  return valor;
}

// Validar valores monetários (DECIMAL(14,2))
function valorMonetarioValido(valor, permitirZero = false) {
  if (!numeroOuTextoNumerico(valor)) {
    return false;
  }

  const texto = typeof valor === "string" ? valor.trim() : String(valor);
  const numero = Number(texto);

  return (
    /^\d+(\.\d{1,2})?$/.test(texto) &&
    Number.isFinite(numero) &&
    (permitirZero ? numero >= 0 : numero > 0) &&
    numero <= 999999999999.99
  );
}

// LISTAR METAS DO USUÁRIO
router.get("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  try {
    const [metas] = await pool.execute(
      `
        SELECT
          id_meta,
          nome,
          descricao,
          valor_objetivo,
          valor_atual,
          data_inicio,
          data_limite,
          status,
          data_cadastro,
          data_atualizacao,

          ROUND(
            LEAST(
              (valor_atual / valor_objetivo) * 100,
              100
            ),
            2
          ) AS percentual_concluido,

          GREATEST(
            valor_objetivo - valor_atual,
            0
          ) AS valor_restante

        FROM metas_financeiras

        WHERE id_usuario = ?

        ORDER BY
          CASE
            WHEN status = 'em_andamento' THEN 1
            WHEN status = 'concluida' THEN 2
            ELSE 3
          END,
          data_limite ASC,
          data_cadastro DESC
      `,
      [idUsuario],
    );

    return res.json(metas);
  } catch (erro) {
    registrarErro("Erro ao listar metas:", erro);

    return res.status(500).json({
      erro: "Não foi possível listar as metas.",
    });
  }
});

// CADASTRAR META
router.post("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};

  const {
    nome,
    valor_objetivo,
    valor_atual,
    data_inicio,
  } = corpo;
  const descricao = textoOpcional(corpo.descricao, 1000);
  const dataLimite = normalizarDataOpcional(corpo.data_limite);

  if (
    !nome ||
    typeof nome !== "string" ||
    nome.trim().length === 0 ||
    nome.trim().length > 100
  ) {
    return res.status(400).json({
      erro: "Informe um nome válido para a meta.",
    });
  }

  const objetivo = Number(valor_objetivo);
  const atual = valor_atual === undefined ? 0 : Number(valor_atual);

  if (!valorMonetarioValido(valor_objetivo)) {
    return res.status(400).json({
      erro: "O valor objetivo deve ser maior que zero.",
    });
  }

  if (
    !valorMonetarioValido(
      valor_atual === undefined ? 0 : valor_atual,
      true,
    )
  ) {
    return res.status(400).json({
      erro: "O valor atual não pode ser negativo.",
    });
  }

  if (!dataValida(data_inicio)) {
    return res.status(400).json({
      erro: "Informe uma data inicial válida.",
    });
  }

  if (dataLimite !== null && !dataValida(dataLimite)) {
    return res.status(400).json({
      erro: "Informe uma data limite válida.",
    });
  }

  if (dataLimite !== null && dataLimite < data_inicio) {
    return res.status(400).json({
      erro: "A data limite não pode ser anterior à data inicial.",
    });
  }

  if (!descricao.ok) {
    return res.status(400).json({
      erro: "A descrição informada é inválida.",
    });
  }

  const status = atual >= objetivo ? "concluida" : "em_andamento";

  try {
    const [resultado] = await pool.execute(
      `
        INSERT INTO metas_financeiras (
          id_usuario,
          nome,
          descricao,
          valor_objetivo,
          valor_atual,
          data_inicio,
          data_limite,
          status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        idUsuario,
        nome.trim(),
        descricao.valor,
        objetivo,
        atual,
        data_inicio,
        dataLimite,
        status,
      ],
    );

    return res.status(201).json({
      mensagem: "Meta cadastrada com sucesso.",
      id_meta: resultado.insertId,
      status: status,
    });
  } catch (erro) {
    registrarErro("Erro ao cadastrar meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível cadastrar a meta.",
    });
  }
});

// EDITAR META
router.put("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};

  const { nome, valor_objetivo } = corpo;
  const descricao = textoOpcional(corpo.descricao, 1000);
  const dataLimite = normalizarDataOpcional(corpo.data_limite);

  if (!idValido(idMeta)) {
    return res.status(400).json({
      erro: "Identificador da meta inválido.",
    });
  }

  if (
    !nome ||
    typeof nome !== "string" ||
    nome.trim().length === 0 ||
    nome.trim().length > 100
  ) {
    return res.status(400).json({
      erro: "Informe um nome válido para a meta.",
    });
  }

  const objetivo = Number(valor_objetivo);

  if (!valorMonetarioValido(valor_objetivo)) {
    return res.status(400).json({
      erro: "O valor objetivo deve ser maior que zero.",
    });
  }

  if (!descricao.ok) {
    return res.status(400).json({
      erro: "A descrição informada é inválida.",
    });
  }

  if (dataLimite !== null && !dataValida(dataLimite)) {
    return res.status(400).json({
      erro: "Informe uma data limite válida.",
    });
  }

  try {
    const [metas] = await pool.execute(
      `
        SELECT valor_atual, data_inicio, status
        FROM metas_financeiras
        WHERE id_meta = ?
          AND id_usuario = ?
      `,
      [idMeta, idUsuario],
    );

    if (metas.length === 0) {
      return res.status(404).json({
        erro: "Meta não encontrada.",
      });
    }

    const meta = metas[0];

    if (meta.status === "cancelada") {
      return res.status(400).json({
        erro: "Não é possível editar uma meta cancelada.",
      });
    }

    if (
      dataLimite !== null &&
      dataLimite < String(meta.data_inicio).slice(0, 10)
    ) {
      return res.status(400).json({
        erro: "A data limite não pode ser anterior à data inicial.",
      });
    }

    const novoStatus =
      Number(meta.valor_atual) >= objetivo ? "concluida" : "em_andamento";

    await pool.execute(
      `
        UPDATE metas_financeiras
        SET
          nome = ?,
          descricao = ?,
          valor_objetivo = ?,
          data_limite = ?,
          status = ?
        WHERE id_meta = ?
          AND id_usuario = ?
      `,
      [
        nome.trim(),
        descricao.valor,
        objetivo,
        dataLimite,
        novoStatus,
        idMeta,
        idUsuario,
      ],
    );

    return res.json({
      mensagem: "Meta atualizada com sucesso.",
      status: novoStatus,
    });
  } catch (erro) {
    registrarErro("Erro ao editar meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível editar a meta.",
    });
  }
});

// ADICIONAR VALOR À META E REGISTRAR NO HISTÓRICO
router.patch("/:id/adicionar", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const valor = Number(corpo.valor);

  if (!idValido(idMeta)) {
    return res.status(400).json({
      erro: "Identificador da meta inválido.",
    });
  }

  if (!valorMonetarioValido(corpo.valor)) {
    return res.status(400).json({
      erro: "Informe um valor maior que zero.",
    });
  }

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    // Verificar se a meta pertence ao usuário
    const [metas] = await conexao.execute(
      `
        SELECT id_meta, status, valor_objetivo, valor_atual
        FROM metas_financeiras
        WHERE id_meta = ?
          AND id_usuario = ?
        FOR UPDATE
      `,
      [idMeta, idUsuario],
    );

    if (metas.length === 0) {
      await conexao.rollback();

      return res.status(404).json({
        erro: "Meta não encontrada.",
      });
    }

    if (metas[0].status !== "em_andamento") {
      await conexao.rollback();

      return res.status(400).json({
        erro: "Esta meta não está disponível para receber novos valores.",
      });
    }

    const restante = Math.max(
      0,
      Number(metas[0].valor_objetivo) - Number(metas[0].valor_atual),
    );

    if (valor > restante) {
      await conexao.rollback();

      return res.status(400).json({
        erro: "O valor informado excede o saldo restante da meta.",
      });
    }

    // Atualizar o valor acumulado da meta
    await conexao.execute(
      `
        UPDATE metas_financeiras

        SET
          valor_atual = valor_atual + ?,

          status = CASE
            WHEN valor_atual + ? >= valor_objetivo
              THEN 'concluida'
            ELSE 'em_andamento'
          END

        WHERE id_meta = ?
          AND id_usuario = ?
      `,
      [valor, valor, idMeta, idUsuario],
    );

    // Registrar a contribuição no histórico
    await conexao.execute(
      `
        INSERT INTO historico_metas (
          id_meta,
          valor_adicionado
        )
        VALUES (?, ?)
      `,
      [idMeta, valor],
    );

    // Consultar os dados atualizados
    const [metasAtualizadas] = await conexao.execute(
      `
        SELECT
          id_meta,
          nome,
          valor_objetivo,
          valor_atual,
          status
        FROM metas_financeiras
        WHERE id_meta = ?
          AND id_usuario = ?
      `,
      [idMeta, idUsuario],
    );

    await conexao.commit();

    return res.json({
      mensagem: "Valor adicionado e registrado no histórico com sucesso.",
      meta: metasAtualizadas[0],
    });
  } catch (erro) {
    if (conexao) {
      await conexao.rollback();
    }

    registrarErro("Erro ao adicionar valor à meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível adicionar o valor à meta.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// CONSULTAR HISTÓRICO DE CONTRIBUIÇÕES
router.get("/:id/historico", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;

  if (!idValido(idMeta)) {
    return res.status(400).json({
      erro: "Identificador da meta inválido.",
    });
  }

  try {
    // Verificar se a meta pertence ao usuário
    const [metas] = await pool.execute(
      `
        SELECT id_meta, nome
        FROM metas_financeiras
        WHERE id_meta = ?
          AND id_usuario = ?
      `,
      [idMeta, idUsuario],
    );

    if (metas.length === 0) {
      return res.status(404).json({
        erro: "Meta não encontrada.",
      });
    }

    // Buscar as contribuições
    const [historico] = await pool.execute(
      `
        SELECT
          id_historico,
          id_meta,
          valor_adicionado,
          data_contribuicao
        FROM historico_metas
        WHERE id_meta = ?
        ORDER BY data_contribuicao DESC, id_historico DESC
      `,
      [idMeta],
    );

    return res.json({
      meta: metas[0],
      historico: historico,
    });
  } catch (erro) {
    registrarErro("Erro ao consultar histórico:", erro);

    return res.status(500).json({
      erro: "Não foi possível consultar o histórico.",
    });
  }
});

// CANCELAR META
router.patch("/:id/cancelar", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;

  if (!idValido(idMeta)) {
    return res.status(400).json({
      erro: "Identificador da meta inválido.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
        UPDATE metas_financeiras

        SET status = 'cancelada'

        WHERE id_meta = ?
          AND id_usuario = ?
          AND status = 'em_andamento'
      `,
      [idMeta, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Meta não encontrada ou não está em andamento.",
      });
    }

    return res.json({
      mensagem: "Meta cancelada com sucesso.",
    });
  } catch (erro) {
    registrarErro("Erro ao cancelar meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível cancelar a meta.",
    });
  }
});

// EXCLUIR META
router.delete("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;

  if (!idValido(idMeta)) {
    return res.status(400).json({
      erro: "Identificador da meta inválido.",
    });
  }

  try {
    const [resultado] = await pool.execute(
      `
        DELETE FROM metas_financeiras
        WHERE id_meta = ?
          AND id_usuario = ?
      `,
      [idMeta, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({
        erro: "Meta não encontrada.",
      });
    }

    return res.json({
      mensagem: "Meta excluída com sucesso.",
    });
  } catch (erro) {
    registrarErro("Erro ao excluir meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível excluir a meta.",
    });
  }
});

module.exports = router;
