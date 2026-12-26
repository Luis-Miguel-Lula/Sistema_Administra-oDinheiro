const express = require("express");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { criarLimitador } = require("../middleware/rate-limit");
const pluggyPadrao = require("../services/pluggy");
const { importarDadosPluggy } = require("../services/pluggy-importacao");

const { ErroPluggy, ehUuid } = pluggyPadrao;

const MENSAGEM_AGUARDANDO_USUARIO =
  "Sua instituição pediu uma confirmação sua antes de concluir a conexão. Conclua a etapa e tente novamente.";

/**
 * Cria o roteador da integração Pluggy com dependências injetáveis (para testes).
 * Todas as rotas exigem sessão válida; credenciais e apiKey nunca saem daqui.
 * @param {{ servico?: any, poolBanco?: any }} [opcoes]
 */
function criarRotasPluggy({ servico = pluggyPadrao, poolBanco = pool } = {}) {
  const router = express.Router();

  const limiteConnectToken = criarLimitador({
    max: 10,
    janelaMs: 5 * 60 * 1000,
    mensagem:
      "Muitas tentativas de conexão. Aguarde alguns minutos e tente novamente.",
  });

  const limiteSincronizacao = criarLimitador({
    max: 30,
    janelaMs: 5 * 60 * 1000,
    mensagem:
      "Muitas sincronizações seguidas. Aguarde alguns minutos e tente novamente.",
  });

  const limiteConsulta = criarLimitador({
    max: 60,
    janelaMs: 60 * 1000,
    mensagem:
      "Muitas consultas seguidas. Aguarde um instante e tente novamente.",
  });

  function responderErro(erro, res, next) {
    const ehErroPluggy =
      erro instanceof ErroPluggy ||
      (erro && erro.name === "ErroPluggy" && Number.isInteger(erro.status));

    if (ehErroPluggy) {
      return res.status(erro.status).json({
        erro: erro.message,
        codigo: erro.codigo || "PLUGGY_ERRO",
      });
    }

    return next(erro);
  }

  // Sandbox só aparece em ambiente de teste/desenvolvimento e com a flag ligada.
  function sandboxPermitido() {
    return (
      process.env.PLUGGY_INCLUDE_SANDBOX === "true" &&
      process.env.NODE_ENV !== "production"
    );
  }

  async function registrarItem(idUsuario, item) {
    if (!item || typeof item.id !== "string" || !ehUuid(item.id)) {
      return;
    }

    const connector = item.connector && typeof item.connector === "object"
      ? item.connector
      : {};

    try {
      await poolBanco.execute(
        `INSERT INTO pluggy_itens
           (id_usuario, item_id, connector_id, connector_nome, status, execution_status)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           \`connector_id\` = VALUES(connector_id),
           \`connector_nome\` = VALUES(connector_nome),
           \`status\` = VALUES(status),
           \`execution_status\` = VALUES(execution_status)`,
        [
          idUsuario,
          item.id,
          Number.isFinite(Number(connector.id)) ? Number(connector.id) : null,
          connector.nome || null,
          item.status || null,
          item.executionStatus || null,
        ],
      );
    } catch (erro) {
      // A sincronização já foi concluída; falha ao guardar metadados não deve
      // esconder o resultado do usuário. Registra sem expor dados sensíveis.
      console.error(
        "Não foi possível registrar a conexão Pluggy:",
        erro && erro.message ? erro.message : erro,
      );
    }
  }

  // Importa contas, cartões e movimentações em uma transação atômica.
  async function importarResultado(idUsuario, resultado, item) {
    const dadosImportacao = resultado && resultado.dadosImportacao;

    if (!dadosImportacao || !Array.isArray(dadosImportacao.contas)) {
      return null;
    }

    if (typeof poolBanco.getConnection !== "function") {
      throw new Error("Banco de dados sem suporte a transações.");
    }

    const conexao = await poolBanco.getConnection();

    try {
      await conexao.beginTransaction();

      const importacao = await importarDadosPluggy({
        conexao,
        idUsuario,
        dadosImportacao,
        nomeInstituicao:
          item && item.connector && typeof item.connector.nome === "string"
            ? item.connector.nome
            : null,
      });

      await conexao.commit();
      return importacao;
    } catch (erro) {
      try {
        await conexao.rollback();
      } catch (erroRollback) {
        /* a falha original é mais relevante para o diagnóstico */
      }

      throw erro;
    } finally {
      if (typeof conexao.release === "function") {
        conexao.release();
      }
    }
  }

  router.use(verificarSessao);
  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Gera um Connect Token temporário (30 min) para o usuário da sessão.
  router.post("/connect-token", limiteConnectToken, async (req, res, next) => {
    try {
      const clientUserId = String(req.usuario.id_usuario);
      const { accessToken } = await servico.criarConnectToken({ clientUserId });

      return res.json({ accessToken, includeSandbox: sandboxPermitido() });
    } catch (erro) {
      return responderErro(erro, res, next);
    }
  });

  // Valida o item, aguarda a sincronização e devolve contas/transações resumidas.
  router.post("/sincronizar", limiteSincronizacao, async (req, res, next) => {
    const corpo =
      req.body && typeof req.body === "object" ? req.body : {};
    const { itemId } = corpo;

    if (!ehUuid(itemId)) {
      return res.status(400).json({
        erro: "Informe uma conexão válida para sincronizar.",
        codigo: "PLUGGY_ITEM_INVALIDO",
      });
    }

    try {
      const idUsuario = req.usuario.id_usuario;
      const resultado = await servico.sincronizarItem({
        itemId,
        clientUserId: String(idUsuario),
      });
      const situacao = resultado && resultado.situacao;
      const item = resultado && resultado.item;

      if (situacao === "pronto") {
        let importacao = null;

        try {
          importacao = await importarResultado(idUsuario, resultado, item);
        } catch (erroImportacao) {
          console.error(
            "Não foi possível importar os dados do Pluggy:",
            erroImportacao && erroImportacao.message
              ? erroImportacao.message
              : erroImportacao,
          );
          return next(erroImportacao);
        }

        await registrarItem(idUsuario, item);

        const resposta = {
          situacao,
          mensagem: resultado.mensagem,
          item,
          contas: resultado.contas,
          resumo: resultado.resumo,
        };

        if (importacao) {
          resposta.importacao = importacao;
        }

        return res.json(resposta);
      }

      if (
        situacao === "processando" ||
        situacao === "aguardando_autorizacao"
      ) {
        await registrarItem(idUsuario, item);

        return res.status(202).json({
          situacao,
          mensagem: resultado.mensagem,
          item,
        });
      }

      if (situacao === "aguardando_usuario") {
        return res.status(409).json({
          erro: resultado.mensagem || MENSAGEM_AGUARDANDO_USUARIO,
          codigo: "PLUGGY_AGUARDANDO_USUARIO",
        });
      }

      if (situacao === "erro") {
        return res.status(422).json({
          erro:
            resultado.mensagem ||
            "Não foi possível concluir a conexão. Tente novamente em instantes.",
          codigo: "PLUGGY_CONEXAO_FALHOU",
        });
      }

      return res.status(502).json({
        erro: "O Pluggy devolveu uma situação inesperada para a conexão.",
        codigo: "PLUGGY_RESPOSTA_INVALIDA",
      });
    } catch (erro) {
      return responderErro(erro, res, next);
    }
  });

  // Lista as conexões Pluggy já sincronizadas pelo usuário da sessão.
  router.get("/conexoes", limiteConsulta, async (req, res, next) => {
    try {
      const [linhas] = await poolBanco.execute(
        `SELECT
           item_id AS itemId,
           connector_id AS connectorId,
           connector_nome AS connectorNome,
           status,
           execution_status AS executionStatus,
           data_conexao AS dataConexao,
           data_atualizacao AS dataAtualizacao
         FROM pluggy_itens
         WHERE id_usuario = ?
         ORDER BY data_conexao DESC`,
        [req.usuario.id_usuario],
      );

      return res.json({ conexoes: Array.isArray(linhas) ? linhas : [] });
    } catch (erro) {
      return next(erro);
    }
  });

  return router;
}

const router = criarRotasPluggy();

module.exports = router;
module.exports.criarRotasPluggy = criarRotasPluggy;
