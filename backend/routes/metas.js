const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");

const router = express.Router();

router.use(verificarSessao);

// Validar data no formato AAAA-MM-DD
function dataValida(data) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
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
  return Number.isInteger(Number(id)) && Number(id) > 0;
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
    console.error("Erro ao listar metas:", erro);

    return res.status(500).json({
      erro: "Não foi possível listar as metas.",
    });
  }
});

// CADASTRAR META
router.post("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;

  const {
    nome,
    descricao,
    valor_objetivo,
    valor_atual,
    data_inicio,
    data_limite,
  } = req.body;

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

  if (!Number.isFinite(objetivo) || objetivo <= 0) {
    return res.status(400).json({
      erro: "O valor objetivo deve ser maior que zero.",
    });
  }

  if (!Number.isFinite(atual) || atual < 0) {
    return res.status(400).json({
      erro: "O valor atual não pode ser negativo.",
    });
  }

  if (!dataValida(data_inicio)) {
    return res.status(400).json({
      erro: "Informe uma data inicial válida.",
    });
  }

  if (data_limite && !dataValida(data_limite)) {
    return res.status(400).json({
      erro: "Informe uma data limite válida.",
    });
  }

  if (data_limite && data_limite < data_inicio) {
    return res.status(400).json({
      erro: "A data limite não pode ser anterior à data inicial.",
    });
  }

  if (
    descricao !== undefined &&
    descricao !== null &&
    typeof descricao !== "string"
  ) {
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
        descricao || null,
        objetivo,
        atual,
        data_inicio,
        data_limite || null,
        status,
      ],
    );

    return res.status(201).json({
      mensagem: "Meta cadastrada com sucesso.",
      id_meta: resultado.insertId,
      status: status,
    });
  } catch (erro) {
    console.error("Erro ao cadastrar meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível cadastrar a meta.",
    });
  }
});

// EDITAR META
router.put("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;

  const { nome, descricao, valor_objetivo, data_limite } = req.body;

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

  if (!Number.isFinite(objetivo) || objetivo <= 0) {
    return res.status(400).json({
      erro: "O valor objetivo deve ser maior que zero.",
    });
  }

  if (
    descricao !== undefined &&
    descricao !== null &&
    typeof descricao !== "string"
  ) {
    return res.status(400).json({
      erro: "A descrição informada é inválida.",
    });
  }

  if (data_limite && !dataValida(data_limite)) {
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

    if (data_limite && data_limite < String(meta.data_inicio).slice(0, 10)) {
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
        descricao || null,
        objetivo,
        data_limite || null,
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
    console.error("Erro ao editar meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível editar a meta.",
    });
  }
});

// ADICIONAR VALOR À META
router.patch("/:id/adicionar", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idMeta = req.params.id;
  const valor = Number(req.body.valor);

  if (!idValido(idMeta)) {
    return res.status(400).json({
      erro: "Identificador da meta inválido.",
    });
  }

  if (!Number.isFinite(valor) || valor <= 0) {
    return res.status(400).json({
      erro: "Informe um valor maior que zero.",
    });
  }

  try {
    const [resultado] = await pool.execute(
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
          AND status = 'em_andamento'
      `,
      [valor, valor, idMeta, idUsuario],
    );

    if (resultado.affectedRows === 0) {
      const [metas] = await pool.execute(
        `
          SELECT status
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

      return res.status(400).json({
        erro: "Esta meta não está disponível para receber novos valores.",
      });
    }

    const [metasAtualizadas] = await pool.execute(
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

    return res.json({
      mensagem: "Valor adicionado com sucesso.",
      meta: metasAtualizadas[0],
    });
  } catch (erro) {
    console.error("Erro ao adicionar valor à meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível adicionar o valor à meta.",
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
    console.error("Erro ao cancelar meta:", erro);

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
    console.error("Erro ao excluir meta:", erro);

    return res.status(500).json({
      erro: "Não foi possível excluir a meta.",
    });
  }
});

module.exports = router;
