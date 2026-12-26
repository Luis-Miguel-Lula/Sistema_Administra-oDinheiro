/* =========================================================
   Leon — Importação dos dados do Pluggy para o banco local
   - Contas bancárias (BANK) -> contas + lancamentos
   - Cartões de crédito (CREDIT) -> cartoes + compras_cartao +
     faturas + parcelas_cartao
   - Deduplicação por (id_usuario, id_pluggy_*) para que
     sincronizações repetidas não criem registros duplicados.
   - Tudo roda dentro da transação aberta pela rota chamadora.
   ========================================================= */

"use strict";

const LIMITE_VALOR = 999999999999.99;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function textoLimpo(valor, maximo) {
  if (typeof valor !== "string" && typeof valor !== "number") {
    return "";
  }

  return String(valor).replace(/\s+/g, " ").trim().slice(0, maximo);
}

function textoOuNulo(valor, maximo) {
  const texto = textoLimpo(valor, maximo);
  return texto || null;
}

function numeroSeguro(valor) {
  if (valor === null || valor === undefined || valor === "") {
    return null;
  }

  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function arredondarMoeda(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function moedaNaoNegativa(valor) {
  const numero = numeroSeguro(valor);

  if (numero === null || numero < 0) {
    return 0;
  }

  return Math.min(arredondarMoeda(numero), LIMITE_VALOR);
}

function idPluggyValido(valor) {
  if (typeof valor !== "string") {
    return null;
  }

  const id = valor.trim();
  return id && id.length <= 36 ? id : null;
}

function ehIdUuid(valor) {
  return idPluggyValido(valor) !== null && UUID_REGEX.test(valor.trim());
}

function dataIsoValida(valor) {
  if (typeof valor !== "string") {
    return null;
  }

  const encontro = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor.trim());

  if (!encontro) {
    return null;
  }

  const ano = Number(encontro[1]);
  const mes = Number(encontro[2]);
  const dia = Number(encontro[3]);
  const data = new Date(Date.UTC(ano, mes - 1, dia));

  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== dia
  ) {
    return null;
  }

  return `${encontro[1]}-${encontro[2]}-${encontro[3]}`;
}

function diaValidoDaData(valor) {
  const data = dataIsoValida(valor);

  if (!data) {
    return null;
  }

  const dia = Number(data.slice(8, 10));
  return dia >= 1 && dia <= 31 ? dia : null;
}

function ultimoDiaDoMes(ano, mes) {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

function montarData(ano, mes, dia) {
  const diaFinal = Math.min(dia, ultimoDiaDoMes(ano, mes));
  return [
    String(ano).padStart(4, "0"),
    String(mes).padStart(2, "0"),
    String(diaFinal).padStart(2, "0"),
  ].join("-");
}

function adicionarMeses(ano, mes, quantidade) {
  const data = new Date(Date.UTC(ano, mes - 1 + quantidade, 1));
  return { ano: data.getUTCFullYear(), mes: data.getUTCMonth() + 1 };
}

function calcularMesFatura(dataCompra, diaFechamento) {
  const [ano, mes, dia] = dataCompra.split("-").map(Number);

  if (dia <= diaFechamento) {
    return { ano, mes };
  }

  return adicionarMeses(ano, mes, 1);
}

function mapearTipoConta(subtipo) {
  if (subtipo === "CHECKING_ACCOUNT") {
    return "corrente";
  }

  if (subtipo === "SAVINGS_ACCOUNT") {
    return "poupanca";
  }

  return "outro";
}

function extrairUltimosQuatro(numero) {
  if (typeof numero !== "string") {
    return null;
  }

  const digitos = numero.replace(/\D/g, "");
  return digitos.length >= 4 ? digitos.slice(-4) : null;
}

async function executar(conexao, sql, parametros) {
  const [resultado] = await conexao.execute(sql, parametros);
  return resultado;
}

async function obterOuCriarFatura(
  conexao,
  idUsuario,
  idCartao,
  ano,
  mes,
  diaFechamento,
  diaVencimento,
) {
  const mesReferencia = `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-01`;
  const dataFechamento = montarData(ano, mes, diaFechamento);
  let dataVencimento = montarData(ano, mes, diaVencimento);

  if (dataVencimento <= dataFechamento) {
    const proximoMes = adicionarMeses(ano, mes, 1);
    dataVencimento = montarData(
      proximoMes.ano,
      proximoMes.mes,
      diaVencimento,
    );
  }

  await executar(
    conexao,
    `INSERT IGNORE INTO faturas
       (id_usuario, id_cartao, mes_referencia, data_fechamento, data_vencimento, status)
     VALUES (?, ?, ?, ?, ?, 'aberta')`,
    [idUsuario, idCartao, mesReferencia, dataFechamento, dataVencimento],
  );

  const faturas = await executar(
    conexao,
    `SELECT id_fatura
     FROM faturas
     WHERE id_cartao = ?
       AND id_usuario = ?
       AND mes_referencia = ?
     LIMIT 1`,
    [idCartao, idUsuario, mesReferencia],
  );

  if (!Array.isArray(faturas) || faturas.length === 0) {
    throw new Error("Não foi possível localizar a fatura da compra importada.");
  }

  const idFatura = Number(faturas[0].id_fatura);

  if (!Number.isInteger(idFatura) || idFatura <= 0) {
    throw new Error("Fatura inválida ao importar a compra.");
  }

  return idFatura;
}

async function atualizarSaldoInicial(conexao, idUsuario, idConta, saldoPluggy) {
  // O saldo local é saldo_inicial + receitas pagas - despesas pagas.
  // Descontamos apenas as movimentações importadas do próprio Pluggy para
  // reproduzir o saldo informado pela instituição sem duplicar valores.
  const linhas = await executar(
    conexao,
    `SELECT COALESCE(SUM(
       CASE
         WHEN tipo = 'receita' THEN valor
         WHEN tipo = 'despesa' THEN -valor
         ELSE 0
       END
     ), 0) AS liquido
     FROM lancamentos
     WHERE id_usuario = ?
       AND id_conta = ?
       AND status = 'pago'
       AND id_pluggy_transacao IS NOT NULL`,
    [idUsuario, idConta],
  );

  const liquido =
    numeroSeguro(Array.isArray(linhas) && linhas[0] ? linhas[0].liquido : 0) ||
    0;
  const saldo = numeroSeguro(saldoPluggy);
  let saldoInicial = saldo === null ? 0 : arredondarMoeda(saldo - liquido);

  if (saldoInicial < 0) {
    saldoInicial = 0;
  }

  if (saldoInicial > LIMITE_VALOR) {
    saldoInicial = LIMITE_VALOR;
  }

  await executar(
    conexao,
    `UPDATE contas
     SET saldo_inicial = ?
     WHERE id_conta = ?
       AND id_usuario = ?`,
    [saldoInicial.toFixed(2), idConta, idUsuario],
  );
}

async function importarLancamento(contexto, idConta, transacao) {
  const { conexao, idUsuario, contadores } = contexto;

  if (!transacao || typeof transacao !== "object") {
    contadores.ignorados += 1;
    return;
  }

  const idPluggy = idPluggyValido(transacao.id);
  const valorOriginal = numeroSeguro(transacao.amount);
  const data = dataIsoValida(transacao.date);

  if (!idPluggy || valorOriginal === null || valorOriginal === 0 || !data) {
    contadores.ignorados += 1;
    return;
  }

  const valor = arredondarMoeda(Math.abs(valorOriginal));

  if (valor <= 0 || valor > LIMITE_VALOR) {
    contadores.ignorados += 1;
    return;
  }

  const tipo = valorOriginal > 0 ? "receita" : "despesa";
  const descricao =
    textoLimpo(transacao.description, 150) || "Movimentação importada";
  const status = transacao.status === "PENDING" ? "pendente" : "pago";
  const dataPagamento = status === "pago" ? data : null;

  const existentes = await executar(
    conexao,
    `SELECT id_lancamento
     FROM lancamentos
     WHERE id_usuario = ?
       AND id_pluggy_transacao = ?
     LIMIT 1`,
    [idUsuario, idPluggy],
  );

  if (Array.isArray(existentes) && existentes.length > 0) {
    const idLancamento = Number(existentes[0].id_lancamento);

    await executar(
      conexao,
      `UPDATE lancamentos
       SET id_conta = ?,
           tipo = ?,
           descricao = ?,
           valor = ?,
           data_lancamento = ?,
           data_pagamento = ?,
           status = ?
       WHERE id_lancamento = ?
         AND id_usuario = ?`,
      [
        idConta,
        tipo,
        descricao,
        valor.toFixed(2),
        data,
        dataPagamento,
        status,
        idLancamento,
        idUsuario,
      ],
    );
    contadores.lancamentosImportados += 1;
    return;
  }

  await executar(
    conexao,
    `INSERT INTO lancamentos
       (id_usuario, id_conta, id_categoria, id_fonte_renda, tipo, descricao,
        valor, data_lancamento, data_vencimento, data_pagamento, status,
        observacao, id_pluggy_transacao)
     VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, NULL, ?, ?, NULL, ?)`,
    [
      idUsuario,
      idConta,
      tipo,
      descricao,
      valor.toFixed(2),
      data,
      dataPagamento,
      status,
      idPluggy,
    ],
  );
  contadores.lancamentosImportados += 1;
  contadores.lancamentosCriados += 1;
}

async function importarContaBancaria(contexto, conta, idPluggy, transacoes) {
  const { conexao, idUsuario, nomeInstituicao, contadores } = contexto;
  const nome =
    textoLimpo(conta.marketingName, 100) ||
    textoLimpo(conta.name, 100) ||
    "Conta importada";
  const tipo = mapearTipoConta(conta.subtype);
  const instituicao = textoOuNulo(nomeInstituicao, 100);

  const existentes = await executar(
    conexao,
    `SELECT id_conta
     FROM contas
     WHERE id_usuario = ?
       AND id_pluggy_conta = ?
     LIMIT 1`,
    [idUsuario, idPluggy],
  );

  let idConta;

  if (Array.isArray(existentes) && existentes.length > 0) {
    idConta = Number(existentes[0].id_conta);

    if (!Number.isInteger(idConta) || idConta <= 0) {
      throw new Error("Conta importada inválida.");
    }

    await executar(
      conexao,
      `UPDATE contas
       SET nome = ?,
           tipo = ?,
           instituicao = ?,
           id_pluggy_conta = ?
       WHERE id_conta = ?
         AND id_usuario = ?`,
      [nome, tipo, instituicao, idPluggy, idConta, idUsuario],
    );
    contadores.contasImportadas += 1;
  } else {
    const resultado = await executar(
      conexao,
      `INSERT INTO contas
         (id_usuario, nome, tipo, instituicao, saldo_inicial, id_pluggy_conta)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [idUsuario, nome, tipo, instituicao, idPluggy],
    );
    idConta = Number(resultado && resultado.insertId);

    if (!Number.isInteger(idConta) || idConta <= 0) {
      throw new Error("Não foi possível criar a conta importada.");
    }

    contadores.contasImportadas += 1;
    contadores.contasCriadas += 1;
  }

  for (const transacao of transacoes) {
    await importarLancamento(contexto, idConta, transacao);
  }

  await atualizarSaldoInicial(conexao, idUsuario, idConta, conta.balance);
}

async function importarCompraCartao(
  contexto,
  idCartao,
  diaFechamento,
  diaVencimento,
  transacao,
) {
  const { conexao, idUsuario, contadores } = contexto;

  if (!transacao || typeof transacao !== "object") {
    contadores.ignorados += 1;
    return;
  }

  const idPluggy = idPluggyValido(transacao.id);
  const valorOriginal = numeroSeguro(transacao.amount);
  const metadados =
    transacao.creditCardMetadata &&
    typeof transacao.creditCardMetadata === "object"
      ? transacao.creditCardMetadata
      : {};

  if (!idPluggy || valorOriginal === null || valorOriginal === 0) {
    contadores.ignorados += 1;
    return;
  }

  // Em cartão de crédito, valores positivos são pagamentos da fatura e não
  // compras; ficam de fora da importação de compras.
  if (valorOriginal > 0) {
    contadores.ignorados += 1;
    return;
  }

  const valor = arredondarMoeda(Math.abs(valorOriginal));
  const data =
    dataIsoValida(transacao.date) || dataIsoValida(metadados.purchaseDate);

  if (valor <= 0 || valor > LIMITE_VALOR || !data) {
    contadores.ignorados += 1;
    return;
  }

  const totalParcelas = Number(metadados.totalInstallments);
  const numeroParcela = Number(metadados.installmentNumber);
  let descricao = textoLimpo(transacao.description, 240) || "Compra importada";

  if (
    Number.isInteger(totalParcelas) &&
    totalParcelas > 1 &&
    Number.isInteger(numeroParcela) &&
    numeroParcela >= 1
  ) {
    descricao = `${descricao} (${numeroParcela}/${totalParcelas})`;
  }

  descricao = descricao.slice(0, 255);

  const existentes = await executar(
    conexao,
    `SELECT id_compra
     FROM compras_cartao
     WHERE id_usuario = ?
       AND id_pluggy_transacao = ?
     LIMIT 1`,
    [idUsuario, idPluggy],
  );

  let idCompra;

  if (Array.isArray(existentes) && existentes.length > 0) {
    idCompra = Number(existentes[0].id_compra);

    if (!Number.isInteger(idCompra) || idCompra <= 0) {
      throw new Error("Compra importada inválida.");
    }

    await executar(
      conexao,
      `UPDATE compras_cartao
       SET id_cartao = ?,
           descricao = ?,
           valor_total = ?,
           data_compra = ?
       WHERE id_compra = ?
         AND id_usuario = ?`,
      [idCartao, descricao, valor.toFixed(2), data, idCompra, idUsuario],
    );
    contadores.comprasImportadas += 1;
  } else {
    const resultado = await executar(
      conexao,
      `INSERT INTO compras_cartao
         (id_usuario, id_cartao, id_categoria, descricao, valor_total,
          quantidade_parcelas, data_compra, id_pluggy_transacao)
       VALUES (?, ?, NULL, ?, ?, 1, ?, ?)`,
      [idUsuario, idCartao, descricao, valor.toFixed(2), data, idPluggy],
    );
    idCompra = Number(resultado && resultado.insertId);

    if (!Number.isInteger(idCompra) || idCompra <= 0) {
      throw new Error("Não foi possível criar a compra importada.");
    }

    contadores.comprasImportadas += 1;
    contadores.comprasCriadas += 1;
  }

  const mesFatura = calcularMesFatura(data, diaFechamento);
  const idFatura = await obterOuCriarFatura(
    conexao,
    idUsuario,
    idCartao,
    mesFatura.ano,
    mesFatura.mes,
    diaFechamento,
    diaVencimento,
  );

  const parcelas = await executar(
    conexao,
    `SELECT id_parcela
     FROM parcelas_cartao
     WHERE id_compra = ?
       AND id_usuario = ?
       AND numero_parcela = 1
     LIMIT 1`,
    [idCompra, idUsuario],
  );

  if (Array.isArray(parcelas) && parcelas.length > 0) {
    const idParcela = Number(parcelas[0].id_parcela);

    await executar(
      conexao,
      `UPDATE parcelas_cartao
       SET id_fatura = ?,
           valor = ?
       WHERE id_parcela = ?
         AND id_usuario = ?`,
      [idFatura, valor.toFixed(2), idParcela, idUsuario],
    );
    return;
  }

  await executar(
    conexao,
    `INSERT INTO parcelas_cartao
       (id_usuario, id_compra, id_fatura, numero_parcela, valor, status)
     VALUES (?, ?, ?, 1, ?, 'pendente')`,
    [idUsuario, idCompra, idFatura, valor.toFixed(2)],
  );
}

async function importarCartao(contexto, conta, idPluggy, transacoes) {
  const { conexao, idUsuario, nomeInstituicao, contadores } = contexto;
  const credito =
    conta.creditData && typeof conta.creditData === "object"
      ? conta.creditData
      : {};
  const nome =
    textoLimpo(conta.marketingName, 100) ||
    textoLimpo(conta.name, 100) ||
    "Cartão importado";
  const bancoEmissor = textoOuNulo(nomeInstituicao, 100);
  const bandeira = textoOuNulo(credito.brand, 30);
  const ultimosQuatro = extrairUltimosQuatro(conta.number);
  const limite = moedaNaoNegativa(credito.creditLimit);
  const diaFechamento = diaValidoDaData(credito.balanceCloseDate) || 1;
  const diaVencimento =
    diaValidoDaData(credito.balanceDueDate) || diaFechamento;

  const existentes = await executar(
    conexao,
    `SELECT id_cartao
     FROM cartoes
     WHERE id_usuario = ?
       AND id_pluggy_conta = ?
     LIMIT 1`,
    [idUsuario, idPluggy],
  );

  let idCartao;

  if (Array.isArray(existentes) && existentes.length > 0) {
    idCartao = Number(existentes[0].id_cartao);

    if (!Number.isInteger(idCartao) || idCartao <= 0) {
      throw new Error("Cartão importado inválido.");
    }

    await executar(
      conexao,
      `UPDATE cartoes
       SET nome = ?,
           banco_emissor = ?,
           bandeira = ?,
           ultimos_quatro_digitos = ?,
           limite = ?,
           dia_fechamento = ?,
           dia_vencimento = ?,
           id_pluggy_conta = ?
       WHERE id_cartao = ?
         AND id_usuario = ?`,
      [
        nome,
        bancoEmissor,
        bandeira,
        ultimosQuatro,
        limite.toFixed(2),
        diaFechamento,
        diaVencimento,
        idPluggy,
        idCartao,
        idUsuario,
      ],
    );
    contadores.cartoesImportados += 1;
  } else {
    const resultado = await executar(
      conexao,
      `INSERT INTO cartoes
         (id_usuario, nome, banco_emissor, bandeira, ultimos_quatro_digitos,
          limite, dia_fechamento, dia_vencimento, id_pluggy_conta)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        nome,
        bancoEmissor,
        bandeira,
        ultimosQuatro,
        limite.toFixed(2),
        diaFechamento,
        diaVencimento,
        idPluggy,
      ],
    );
    idCartao = Number(resultado && resultado.insertId);

    if (!Number.isInteger(idCartao) || idCartao <= 0) {
      throw new Error("Não foi possível criar o cartão importado.");
    }

    contadores.cartoesImportados += 1;
    contadores.cartoesCriados += 1;
  }

  for (const transacao of transacoes) {
    await importarCompraCartao(
      contexto,
      idCartao,
      diaFechamento,
      diaVencimento,
      transacao,
    );
  }
}

/**
 * Importa as contas, cartões e movimentações retornadas pelo Pluggy.
 * Espera uma `conexao` MySQL já em transação (a rota controla commit/rollback).
 * @param {{
 *   conexao: any,
 *   idUsuario: number,
 *   dadosImportacao: { contas?: any[] },
 *   nomeInstituicao?: string | null
 * }} dados
 * @returns {Promise<{
 *   contasImportadas: number,
 *   contasCriadas: number,
 *   cartoesImportados: number,
 *   cartoesCriados: number,
 *   lancamentosImportados: number,
 *   lancamentosCriados: number,
 *   comprasImportadas: number,
 *   comprasCriadas: number,
 *   ignorados: number
 * }>}
 */
async function importarDadosPluggy({
  conexao,
  idUsuario,
  dadosImportacao,
  nomeInstituicao = null,
}) {
  if (!conexao || typeof conexao.execute !== "function") {
    throw new Error("Conexão com o banco indisponível para importar.");
  }

  if (!Number.isInteger(idUsuario) || idUsuario <= 0) {
    throw new Error("Usuário inválido para importar dados.");
  }

  const contadores = {
    contasImportadas: 0,
    contasCriadas: 0,
    cartoesImportados: 0,
    cartoesCriados: 0,
    lancamentosImportados: 0,
    lancamentosCriados: 0,
    comprasImportadas: 0,
    comprasCriadas: 0,
    ignorados: 0,
  };

  const entradas =
    dadosImportacao &&
    Array.isArray(dadosImportacao.contas)
      ? dadosImportacao.contas
      : [];

  const contexto = {
    conexao,
    idUsuario,
    nomeInstituicao,
    contadores,
  };

  for (const entrada of entradas) {
    const conta =
      entrada && entrada.conta && typeof entrada.conta === "object"
        ? entrada.conta
        : null;
    const transacoes =
      entrada && Array.isArray(entrada.transacoes)
        ? entrada.transacoes
        : [];

    if (!conta) {
      contadores.ignorados += 1;
      continue;
    }

    const idPluggy = ehIdUuid(conta.id) ? idPluggyValido(conta.id) : null;

    if (!idPluggy) {
      contadores.ignorados += transacoes.length + 1;
      continue;
    }

    if (conta.type === "CREDIT") {
      await importarCartao(contexto, conta, idPluggy, transacoes);
    } else if (conta.type === "BANK") {
      await importarContaBancaria(contexto, conta, idPluggy, transacoes);
    } else {
      contadores.ignorados += transacoes.length + 1;
    }
  }

  return contadores;
}

module.exports = {
  importarDadosPluggy,
  mapearTipoConta,
  calcularMesFatura,
  dataIsoValida,
  extrairUltimosQuatro,
};
