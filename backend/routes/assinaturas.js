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

// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

function dataValida(data) {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return false;
  }

  const partes = data.split("-").map(Number);
  const ano = partes[0];
  const mes = partes[1];
  const dia = partes[2];

  const dataObj = new Date(Date.UTC(ano, mes - 1, dia));

  return (
    dataObj.getUTCFullYear() === ano &&
    dataObj.getUTCMonth() === mes - 1 &&
    dataObj.getUTCDate() === dia
  );
}

function obterDataAtual() {
  const agora = new Date();

  return [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");
}

function montarData(ano, mes, dia) {
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const diaFinal = Math.min(dia, ultimoDia);

  return [
    ano,
    String(mes).padStart(2, "0"),
    String(diaFinal).padStart(2, "0"),
  ].join("-");
}

function calcularProximaData(dataAtual, periodicidade, diaCobranca) {
  const partes = dataAtual.split("-").map(Number);

  let ano = partes[0];
  let mes = partes[1];

  if (periodicidade === "mensal") {
    mes++;

    if (mes > 12) {
      mes = 1;
      ano++;
    }
  } else {
    ano++;
  }

  return montarData(ano, mes, diaCobranca);
}

function ajustarProximaCobranca(dataPrevista, periodicidade, diaCobranca) {
  const hoje = obterDataAtual();
  const partes = dataPrevista.split("-").map(Number);

  // Ajusta o dia de cobrança já na primeira ocorrência avaliada.
  let proxima = montarData(partes[0], partes[1], diaCobranca);

  while (proxima <= hoje) {
    proxima = calcularProximaData(proxima, periodicidade, diaCobranca);
  }

  return proxima;
}

function validarDados(dadosOriginal) {
  const dados =
    dadosOriginal &&
    typeof dadosOriginal === "object" &&
    !Array.isArray(dadosOriginal)
      ? dadosOriginal
      : {};

  const nome = textoOpcional(dados.nome, 150);
  const descricao = textoOpcional(dados.descricao, 255);
  const idCartao = idPositivo(dados.id_cartao);
  const categoria = idOpcional(dados.id_categoria);
  const valor = Number(dados.valor);
  const periodicidade = dados.periodicidade;
  const dataPrimeira = dados.data_primeira_cobranca;

  if (
    !nome.ok ||
    !nome.valor ||
    !descricao.ok ||
    idCartao === null ||
    !categoria.ok ||
    !numeroOuTextoNumerico(dados.valor) ||
    !/^\d+(\.\d{1,2})?$/.test(String(dados.valor).trim()) ||
    !Number.isFinite(valor) ||
    valor <= 0 ||
    valor > 999999999999.99 ||
    !["mensal", "anual"].includes(periodicidade) ||
    !dataValida(dataPrimeira)
  ) {
    return {
      valido: false,
      mensagem: "Confira os dados informados para a assinatura.",
    };
  }

  return {
    valido: true,
    dados: {
      nome: nome.valor,
      descricao: descricao.valor || "",
      idCartao,
      idCategoria: categoria.valor,
      valor: Math.round(valor * 100) / 100,
      periodicidade,
      dataPrimeira,
      diaCobranca: Number(dataPrimeira.split("-")[2]),
    },
  };
}

async function validarCartaoECategoria(conexao, idUsuario, dados) {
  const [cartoes] = await conexao.query(
    `SELECT id_cartao
     FROM cartoes
     WHERE id_cartao = ?
       AND id_usuario = ?
       AND status = 'ativo'`,
    [dados.idCartao, idUsuario],
  );

  if (cartoes.length === 0) {
    throw new ErroValidacao("Selecione um cartão ativo válido.");
  }

  if (dados.idCategoria !== null) {
    const [categorias] = await conexao.query(
      `SELECT id_categoria
       FROM categorias
       WHERE id_categoria = ?
         AND id_usuario = ?
         AND status = TRUE`,
      [dados.idCategoria, idUsuario],
    );

    if (categorias.length === 0) {
      throw new ErroValidacao("A categoria selecionada não é válida.");
    }
  }
}

// =====================================================
// LISTAR ASSINATURAS
// =====================================================

router.get("/", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;

    const [assinaturas] = await pool.query(
      `SELECT
          a.id_assinatura,
          a.id_cartao,
          a.id_categoria,
          a.nome,
          a.descricao,
          a.valor,
          a.periodicidade,
          a.data_primeira_cobranca,
          a.proxima_cobranca,
          a.dia_cobranca,
          a.status,
          a.tentativas_falha,
          a.ultimo_erro,
          a.data_cadastro,
          c.nome AS nome_cartao,
          c.bandeira,
          c.ultimos_quatro_digitos,
          cat.nome AS nome_categoria,
          (
            SELECT COUNT(*)
            FROM cobrancas_assinaturas ca
            WHERE ca.id_assinatura = a.id_assinatura
              AND ca.id_usuario = a.id_usuario
          ) AS total_cobrancas
       FROM assinaturas a
       INNER JOIN cartoes c
          ON c.id_cartao = a.id_cartao
         AND c.id_usuario = a.id_usuario
       LEFT JOIN categorias cat
          ON cat.id_categoria = a.id_categoria
         AND cat.id_usuario = a.id_usuario
       WHERE a.id_usuario = ?
       ORDER BY
          FIELD(a.status, 'ativa', 'pausada', 'cancelada'),
          a.proxima_cobranca ASC`,
      [idUsuario],
    );

    return res.json(assinaturas);
  } catch (erro) {
    registrarErro("Erro ao listar assinaturas:", erro);

    return res.status(500).json({
      mensagem: "Erro ao carregar as assinaturas.",
    });
  }
});

// =====================================================
// CADASTRAR ASSINATURA
// =====================================================

router.post("/", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const validacao = validarDados(req.body);

  if (!validacao.valido) {
    return res.status(400).json({
      mensagem: validacao.mensagem,
    });
  }

  const dados = validacao.dados;
  let conexao;

  try {
    conexao = await pool.getConnection();

    await validarCartaoECategoria(conexao, idUsuario, dados);

    const [resultado] = await conexao.query(
      `INSERT INTO assinaturas (
          id_usuario,
          id_cartao,
          id_categoria,
          nome,
          descricao,
          valor,
          periodicidade,
          data_primeira_cobranca,
          proxima_cobranca,
          dia_cobranca,
          status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativa')`,
      [
        idUsuario,
        dados.idCartao,
        dados.idCategoria,
        dados.nome,
        dados.descricao || null,
        dados.valor,
        dados.periodicidade,
        dados.dataPrimeira,
        dados.dataPrimeira,
        dados.diaCobranca,
      ],
    );

    return res.status(201).json({
      mensagem: "Assinatura cadastrada com sucesso!",
      id_assinatura: resultado.insertId,
    });
  } catch (erro) {
    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        mensagem: erro.message,
      });
    }

    registrarErro("Erro ao cadastrar assinatura:", erro);

    return res.status(500).json({
      mensagem: "Erro ao cadastrar a assinatura.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// =====================================================
// EDITAR ASSINATURA
// =====================================================

router.put("/:id", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idAssinatura = idPositivo(req.params.id);

  if (idAssinatura === null) {
    return res.status(400).json({
      mensagem: "Identificador da assinatura inválido.",
    });
  }

  const validacao = validarDados(req.body);

  if (!validacao.valido) {
    return res.status(400).json({
      mensagem: validacao.mensagem,
    });
  }

  const dados = validacao.dados;
  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    const [assinaturas] = await conexao.query(
      `SELECT
          id_assinatura,
          status,
          periodicidade,
          proxima_cobranca,
          dia_cobranca
       FROM assinaturas
       WHERE id_assinatura = ?
         AND id_usuario = ?
       FOR UPDATE`,
      [idAssinatura, idUsuario],
    );

    if (assinaturas.length === 0) {
      await conexao.rollback();

      return res.status(404).json({
        mensagem: "Assinatura não encontrada.",
      });
    }

    if (assinaturas[0].status === "cancelada") {
      await conexao.rollback();

      return res.status(400).json({
        mensagem: "Não é possível editar uma assinatura cancelada.",
      });
    }

    await validarCartaoECategoria(conexao, idUsuario, dados);

    const assinaturaAtual = assinaturas[0];

    let proximaCobranca = assinaturaAtual.proxima_cobranca;

    // Se a periodicidade ou o dia mudar, recalcula a próxima data
    // preservando a referência da cobrança atual (sem pular ocorrências).
    if (
      assinaturaAtual.periodicidade !== dados.periodicidade ||
      Number(assinaturaAtual.dia_cobranca) !== dados.diaCobranca
    ) {
      proximaCobranca = ajustarProximaCobranca(
        assinaturaAtual.proxima_cobranca,
        dados.periodicidade,
        dados.diaCobranca,
      );
    }

    await conexao.query(
      `UPDATE assinaturas
       SET
          id_cartao = ?,
          id_categoria = ?,
          nome = ?,
          descricao = ?,
          valor = ?,
          periodicidade = ?,
          data_primeira_cobranca = ?,
          proxima_cobranca = ?,
          dia_cobranca = ?,
          tentativas_falha = 0,
          ultimo_erro = NULL
       WHERE id_assinatura = ?
         AND id_usuario = ?`,
      [
        dados.idCartao,
        dados.idCategoria,
        dados.nome,
        dados.descricao || null,
        dados.valor,
        dados.periodicidade,
        dados.dataPrimeira,
        proximaCobranca,
        dados.diaCobranca,
        idAssinatura,
        idUsuario,
      ],
    );

    await conexao.commit();

    return res.json({
      mensagem: "Assinatura atualizada com sucesso!",
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        mensagem: erro.message,
      });
    }

    registrarErro("Erro ao editar assinatura:", erro);

    return res.status(500).json({
      mensagem: "Erro ao editar a assinatura.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// =====================================================
// PAUSAR, REATIVAR OU CANCELAR ASSINATURA
// =====================================================

router.patch("/:id/status", async (req, res) => {
  const idUsuario = req.usuario.id_usuario;
  const idAssinatura = idPositivo(req.params.id);
  const corpo =
    req.body && typeof req.body === "object" && !Array.isArray(req.body)
      ? req.body
      : {};
  const novoStatus = corpo.status;

  if (
    idAssinatura === null ||
    !["ativa", "pausada", "cancelada"].includes(novoStatus)
  ) {
    return res.status(400).json({
      mensagem: "Dados inválidos para alteração do status.",
    });
  }

  let conexao;

  try {
    conexao = await pool.getConnection();

    await conexao.beginTransaction();

    const [assinaturas] = await conexao.query(
      `SELECT
          id_assinatura,
          status,
          periodicidade,
          proxima_cobranca,
          dia_cobranca
       FROM assinaturas
       WHERE id_assinatura = ?
         AND id_usuario = ?
       FOR UPDATE`,
      [idAssinatura, idUsuario],
    );

    if (assinaturas.length === 0) {
      await conexao.rollback();

      return res.status(404).json({
        mensagem: "Assinatura não encontrada.",
      });
    }

    const assinatura = assinaturas[0];

    if (assinatura.status === "cancelada") {
      await conexao.rollback();

      return res.status(400).json({
        mensagem: "Uma assinatura cancelada não pode ser reativada.",
      });
    }

    if (assinatura.status === "pausada" && novoStatus === "ativa") {
      const novaData = ajustarProximaCobranca(
        assinatura.proxima_cobranca,
        assinatura.periodicidade,
        Number(assinatura.dia_cobranca),
      );

      await conexao.query(
        `UPDATE assinaturas
         SET status = 'ativa',
             proxima_cobranca = ?,
             tentativas_falha = 0,
             ultimo_erro = NULL
         WHERE id_assinatura = ?
           AND id_usuario = ?`,
        [novaData, idAssinatura, idUsuario],
      );
    } else {
      await conexao.query(
        `UPDATE assinaturas
         SET status = ?
         WHERE id_assinatura = ?
           AND id_usuario = ?`,
        [novoStatus, idAssinatura, idUsuario],
      );
    }

    await conexao.commit();

    return res.json({
      mensagem:
        novoStatus === "ativa"
          ? "Assinatura reativada com sucesso!"
          : novoStatus === "pausada"
            ? "Assinatura pausada com sucesso!"
            : "Assinatura cancelada com sucesso!",
    });
  } catch (erro) {
    await fazerRollbackSeguro(conexao);

    if (erro instanceof ErroValidacao) {
      return res.status(erro.status || 400).json({
        mensagem: erro.message,
      });
    }

    registrarErro("Erro ao alterar status da assinatura:", erro);

    return res.status(500).json({
      mensagem: "Erro ao alterar a assinatura.",
    });
  } finally {
    if (conexao) {
      conexao.release();
    }
  }
});

// =====================================================
// HISTÓRICO DE COBRANÇAS
// =====================================================

router.get("/:id/cobrancas", async (req, res) => {
  try {
    const idUsuario = req.usuario.id_usuario;
    const idAssinatura = idPositivo(req.params.id);

    if (idAssinatura === null) {
      return res.status(400).json({
        mensagem: "Identificador da assinatura inválido.",
      });
    }

    const [cobrancas] = await pool.query(
      `SELECT
          ca.id_cobranca,
          ca.id_assinatura,
          ca.id_compra,
          ca.data_cobranca,
          ca.valor,
          cc.descricao,
          cc.id_cartao
       FROM cobrancas_assinaturas ca
       INNER JOIN compras_cartao cc
          ON cc.id_compra = ca.id_compra
         AND cc.id_usuario = ca.id_usuario
       WHERE ca.id_assinatura = ?
         AND ca.id_usuario = ?
       ORDER BY ca.data_cobranca DESC`,
      [idAssinatura, idUsuario],
    );

    return res.json(cobrancas);
  } catch (erro) {
    registrarErro("Erro ao listar cobranças:", erro);

    return res.status(500).json({
      mensagem: "Erro ao carregar o histórico de cobranças.",
    });
  }
});

module.exports = router;
