/* =========================================================
   Leon$ — Importação de extratos (OFX/CSV)
   - POST /api/importacao/extrato?id_conta=...&nome_arquivo=...
     recebe o arquivo como corpo binário (application/octet-stream).
   - Exige sessão, valida a conta ativa do usuário e roda a
     importação em transação.
   - Deduplica com o índice único (id_usuario, hash_importacao):
     reimportar o mesmo extrato não cria lançamentos repetidos.
   ========================================================= */

"use strict";

const express = require("express");
const path = require("path");
const { pool } = require("../database");
const { verificarSessao } = require("./auth");
const { criarLimitador } = require("../middleware/rate-limit");
const { idPositivo } = require("../utils/validacao");
const importacaoPadrao = require("../services/importacao-extrato");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

const EXTENSOES_PERMITIDAS = new Set([".ofx", ".qfx", ".csv", ".txt", ".xml"]);

function criarRotasImportacao({
  poolBanco = pool,
  parser = importacaoPadrao,
  autenticacao = verificarSessao,
} = {}) {
  const router = express.Router();
  const ErroImportacao =
    parser.ErroImportacao || importacaoPadrao.ErroImportacao;
  const limiteBytes = parser.LIMITE_BYTES || importacaoPadrao.LIMITE_BYTES;
  const lerCorpo = express.raw({ type: () => true, limit: limiteBytes });

  const limiteImportacao = criarLimitador({
    max: 30,
    janelaMs: 5 * 60 * 1000,
    mensagem:
      "Muitas importações seguidas. Aguarde alguns minutos e tente novamente.",
  });

  function ehErroImportacao(erro) {
    return (
      erro instanceof ErroImportacao ||
      erro instanceof importacaoPadrao.ErroImportacao ||
      (erro &&
        erro.name === "ErroImportacao" &&
        Number.isInteger(erro.status))
    );
  }

  function responderErroImportacao(erro, res) {
    if (ehErroImportacao(erro)) {
      return res.status(erro.status || 400).json({
        erro: erro.message,
        codigo: erro.codigo || "ARQUIVO_INVALIDO",
      });
    }

    registrarErro("Erro ao importar extrato:", erro && erro.message ? erro.message : erro,);

    return res.status(500).json({
      erro: "Não consegui importar o extrato agora. Tente novamente.",
    });
  }

  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.use(autenticacao);

  router.post(
    "/extrato",
    limiteImportacao,
    (req, res, next) => {
      lerCorpo(req, res, (erro) => {
        if (!erro) {
          return next();
        }

        if (
          erro.type === "entity.too.large" ||
          erro.status === 413 ||
          erro.statusCode === 413
        ) {
          const limiteMb = Math.max(
            1,
            Math.round(limiteBytes / (1024 * 1024)),
          );

          return res.status(413).json({
            erro: `O arquivo passa do limite de ${limiteMb} MB.`,
            codigo: "ARQUIVO_MUITO_GRANDE",
          });
        }

        return res.status(400).json({
          erro: "Não consegui ler o arquivo enviado.",
          codigo: "CORPO_INVALIDO",
        });
      });
    },
    async (req, res) => {
      const idUsuario = req.usuario.id_usuario;
      const idConta =
        typeof req.query.id_conta === "string"
          ? idPositivo(req.query.id_conta)
          : null;
      const nomeArquivo =
        typeof req.query.nome_arquivo === "string"
          ? req.query.nome_arquivo.trim().slice(0, 255)
          : "";

      if (idConta === null) {
        return res.status(400).json({
          erro: "Selecione uma conta ativa válida.",
          codigo: "CONTA_INVALIDA",
        });
      }

      const extensao = path.extname(nomeArquivo).toLowerCase();

      if (extensao && !EXTENSOES_PERMITIDAS.has(extensao)) {
        return res.status(400).json({
          erro: "Envie um arquivo OFX ou CSV.",
          codigo: "TIPO_NAO_PERMITIDO",
        });
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({
          erro: "Envie o arquivo do extrato para importar.",
          codigo: "ARQUIVO_AUSENTE",
        });
      }

      let extrato;

      try {
        extrato = parser.parsearExtrato(req.body, { nomeArquivo });
      } catch (erro) {
        return responderErroImportacao(erro, res);
      }

      let conexao;

      try {
        conexao = await poolBanco.getConnection();
      } catch (erro) {
        return responderErroImportacao(erro, res);
      }

      try {
        await conexao.beginTransaction();

        const [contas] = await conexao.execute(
          `SELECT id_conta
           FROM contas
           WHERE id_conta = ?
             AND id_usuario = ?
             AND status = 'ativa'`,
          [idConta, idUsuario],
        );

        if (!Array.isArray(contas) || contas.length === 0) {
          throw new ErroImportacao(
            "Selecione uma conta ativa válida.",
            "CONTA_INVALIDA",
            400,
          );
        }

        const observacao = `Importado do extrato ${
          extrato.formato === "ofx" ? "OFX" : "CSV"
        }.`;
        let importados = 0;
        let duplicados = 0;

        for (const item of extrato.itens) {
          const hash = parser.gerarHashImportacao(idConta, item);
          const valor = (
            Math.round(Math.abs(Number(item.valor) || 0) * 100) / 100
          ).toFixed(2);

          try {
            await conexao.execute(
              `INSERT INTO lancamentos (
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
                 observacao,
                 hash_importacao
               )
               VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, NULL, ?, 'pago', ?, ?)`,
              [
                idUsuario,
                idConta,
                item.tipo,
                item.descricao,
                valor,
                item.data,
                item.data,
                observacao,
                hash,
              ],
            );
            importados += 1;
          } catch (erro) {
            if (erro && erro.code === "ER_DUP_ENTRY") {
              duplicados += 1;
              continue;
            }

            throw erro;
          }
        }

        await conexao.commit();

        const ignorados = Math.max(0, Number(extrato.ignorados) || 0);
        let mensagem;

        if (importados > 0) {
          mensagem =
            importados === 1
              ? "1 movimentação importada para a sua conta."
              : `${importados} movimentações importadas para a sua conta.`;

          if (duplicados > 0) {
            mensagem +=
              duplicados === 1
                ? " 1 já existia e foi ignorada."
                : ` ${duplicados} já existiam e foram ignoradas.`;
          }
        } else if (duplicados > 0) {
          mensagem =
            "Essas movimentações já estavam no seu histórico. Nada novo foi importado.";
        } else {
          mensagem = "Nenhuma movimentação nova foi importada.";
        }

        if (ignorados > 0) {
          mensagem +=
            ignorados === 1
              ? " 1 linha foi ignorada por não ter data ou valor válidos."
              : ` ${ignorados} linhas foram ignoradas por não terem data ou valor válidos.`;
        }

        return res.status(200).json({
          mensagem,
          formato: extrato.formato,
          importados,
          duplicados,
          ignorados,
          total: extrato.itens.length + ignorados,
        });
      } catch (erro) {
        try {
          await conexao.rollback();
        } catch (erroRollback) {
          // Mantém o erro original.
        }

        return responderErroImportacao(erro, res);
      } finally {
        conexao.release();
      }
    },
  );

  return router;
}

module.exports = criarRotasImportacao();
module.exports.criarRotasImportacao = criarRotasImportacao;
