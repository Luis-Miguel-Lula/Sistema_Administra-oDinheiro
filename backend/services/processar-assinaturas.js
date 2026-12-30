const { pool } = require("../database");
const { ErroValidacao } = require("../utils/erros");
const { registrarErro, registrarInfo, registrarAviso } = require("../utils/logger");

let processadorEmExecucao = false;
let intervaloProcessador = null;
let promessaProcessamento = null;
let processamentoPausado = false;

// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

function obterDataAtual() {
  const agora = new Date();

  return [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");
}

// Normaliza datas recebidas do MySQL
function normalizarData(data) {
  if (!data) {
    throw new ErroValidacao("Data inválida.");
  }

  if (data instanceof Date) {
    if (Number.isNaN(data.getTime())) {
      throw new ErroValidacao("Data inválida.");
    }

    return [
      data.getFullYear(),
      String(data.getMonth() + 1).padStart(2, "0"),
      String(data.getDate()).padStart(2, "0"),
    ].join("-");
  }

  const texto = String(data).slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new ErroValidacao("Formato de data inválido.");
  }

  const partes = texto.split("-").map(Number);
  const dataVerificada = new Date(
    Date.UTC(partes[0], partes[1] - 1, partes[2]),
  );

  if (
    dataVerificada.getUTCFullYear() !== partes[0] ||
    dataVerificada.getUTCMonth() !== partes[1] - 1 ||
    dataVerificada.getUTCDate() !== partes[2]
  ) {
    throw new ErroValidacao("Data inválida.");
  }

  return texto;
}

function ultimoDiaDoMes(ano, mes) {
  return new Date(ano, mes, 0).getDate();
}

function montarData(ano, mes, dia) {
  const diaFinal = Math.min(dia, ultimoDiaDoMes(ano, mes));

  return [
    ano,
    String(mes).padStart(2, "0"),
    String(diaFinal).padStart(2, "0"),
  ].join("-");
}

// Avança uma ocorrência mensal ou anual
function avancarData(dataAtual, periodicidade, diaCobranca) {
  const partes = normalizarData(dataAtual).split("-").map(Number);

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

// Calcula a primeira ocorrência futura
function calcularProximaData(dataPrevista, periodicidade, diaCobranca) {
  const hoje = obterDataAtual();
  let proxima = normalizarData(dataPrevista);

  while (proxima <= hoje) {
    proxima = avancarData(proxima, periodicidade, diaCobranca);
  }

  return proxima;
}

// Descobre em qual fatura a cobrança deve entrar
function calcularMesInicial(dataCompra, diaFechamento) {
  const partes = normalizarData(dataCompra).split("-").map(Number);

  let ano = partes[0];
  let mes = partes[1];

  if (partes[2] > diaFechamento) {
    mes++;

    if (mes > 12) {
      mes = 1;
      ano++;
    }
  }

  return { ano, mes };
}

// =====================================================
// CRIAR OU LOCALIZAR FATURA
// =====================================================

async function obterOuCriarFatura(conexao, assinatura, cartao, dataCompra) {
  const mesInicial = calcularMesInicial(
    dataCompra,
    Number(cartao.dia_fechamento),
  );

  const mesReferencia = [
    mesInicial.ano,
    String(mesInicial.mes).padStart(2, "0"),
    "01",
  ].join("-");

  const dataFechamento = montarData(
    mesInicial.ano,
    mesInicial.mes,
    Number(cartao.dia_fechamento),
  );

  let dataVencimento = montarData(
    mesInicial.ano,
    mesInicial.mes,
    Number(cartao.dia_vencimento),
  );

  if (dataVencimento <= dataFechamento) {
    let proximoMes = mesInicial.mes + 1;
    let proximoAno = mesInicial.ano;

    if (proximoMes > 12) {
      proximoMes = 1;
      proximoAno++;
    }

    dataVencimento = montarData(
      proximoAno,
      proximoMes,
      Number(cartao.dia_vencimento),
    );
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
    [
      assinatura.id_usuario,
      assinatura.id_cartao,
      mesReferencia,
      dataFechamento,
      dataVencimento,
    ],
  );

  const [faturas] = await conexao.query(
    `SELECT id_fatura, status
     FROM faturas
     WHERE id_cartao = ?
       AND id_usuario = ?
       AND mes_referencia = ?
     FOR UPDATE`,
    [assinatura.id_cartao, assinatura.id_usuario, mesReferencia],
  );

  if (faturas.length === 0) {
    throw new ErroValidacao("Não foi possível localizar a fatura.");
  }

  if (faturas[0].status !== "aberta") {
    throw new ErroValidacao("A fatura correspondente não está aberta.");
  }

  return faturas[0].id_fatura;
}

// =====================================================
// CALCULAR LIMITE UTILIZADO
// =====================================================

async function obterLimiteUtilizado(conexao, assinatura) {
  const [resultado] = await conexao.query(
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
    [assinatura.id_cartao, assinatura.id_usuario],
  );

  return Number(resultado[0].utilizado);
}

// =====================================================
// PROCESSAR UMA ASSINATURA
// =====================================================

async function processarUmaAssinatura(idAssinatura) {
  const conexao = await pool.getConnection();
  let idUsuarioAssinatura = null;

  try {
    await conexao.beginTransaction();

    const hoje = obterDataAtual();

    const [assinaturas] = await conexao.query(
      `SELECT
        id_assinatura,
        id_usuario,
        id_cartao,
        id_categoria,
        nome,
        valor,
        periodicidade,
        proxima_cobranca,
        dia_cobranca
       FROM assinaturas
       WHERE id_assinatura = ?
         AND status = 'ativa'
         AND proxima_cobranca <= ?
       FOR UPDATE`,
      [idAssinatura, hoje],
    );

    if (assinaturas.length === 0) {
      await conexao.rollback();
      return;
    }

    const assinatura = assinaturas[0];

    idUsuarioAssinatura = assinatura.id_usuario;

    assinatura.proxima_cobranca = normalizarData(assinatura.proxima_cobranca);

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
      [assinatura.id_cartao, assinatura.id_usuario],
    );

    if (cartoes.length === 0) {
      throw new ErroValidacao("O cartão da assinatura está inativo ou não existe.");
    }

    const cartao = cartoes[0];

    const valorCentavos = Math.round(Number(assinatura.valor) * 100);

    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0) {
      throw new ErroValidacao("O valor da assinatura é inválido.");
    }

    // Verifica o limite usando a mesma regra das compras
    const utilizado = await obterLimiteUtilizado(conexao, assinatura);

    const limiteCentavos = Math.round(Number(cartao.limite) * 100);

    const utilizadoCentavos = Math.round(utilizado * 100);

    const disponivelCentavos = limiteCentavos - utilizadoCentavos;

    if (valorCentavos > disponivelCentavos) {
      throw new ErroValidacao("Limite disponível insuficiente para a assinatura.");
    }

    // Proteção contra cobrança duplicada no mesmo dia
    const [cobrancasExistentes] = await conexao.query(
      `SELECT id_cobranca
       FROM cobrancas_assinaturas
       WHERE id_assinatura = ?
         AND id_usuario = ?
         AND data_cobranca = ?
       FOR UPDATE`,
      [assinatura.id_assinatura, assinatura.id_usuario, hoje],
    );

    if (cobrancasExistentes.length > 0) {
      const proximaData = calcularProximaData(
        assinatura.proxima_cobranca,
        assinatura.periodicidade,
        Number(assinatura.dia_cobranca),
      );

      await conexao.query(
        `UPDATE assinaturas
         SET proxima_cobranca = ?,
             tentativas_falha = 0,
             ultimo_erro = NULL
         WHERE id_assinatura = ?
           AND id_usuario = ?`,
        [proximaData, assinatura.id_assinatura, assinatura.id_usuario],
      );

      await conexao.commit();
      return;
    }

    // Cria a compra interna da assinatura
    const [novaCompra] = await conexao.query(
      `INSERT INTO compras_cartao (
        id_usuario,
        id_cartao,
        id_categoria,
        descricao,
        valor_total,
        quantidade_parcelas,
        data_compra
      ) VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [
        assinatura.id_usuario,
        assinatura.id_cartao,
        assinatura.id_categoria,
        assinatura.nome,
        (valorCentavos / 100).toFixed(2),
        hoje,
      ],
    );

    // Localiza ou cria a fatura correspondente
    const idFatura = await obterOuCriarFatura(
      conexao,
      assinatura,
      cartao,
      hoje,
    );

    // Cria uma única parcela para a cobrança
    await conexao.query(
      `INSERT INTO parcelas_cartao (
        id_usuario,
        id_compra,
        id_fatura,
        numero_parcela,
        valor,
        status
      ) VALUES (?, ?, ?, 1, ?, 'pendente')`,
      [
        assinatura.id_usuario,
        novaCompra.insertId,
        idFatura,
        (valorCentavos / 100).toFixed(2),
      ],
    );

    // Registra a cobrança no histórico
    await conexao.query(
      `INSERT INTO cobrancas_assinaturas (
        id_assinatura,
        id_usuario,
        id_compra,
        data_cobranca,
        valor
      ) VALUES (?, ?, ?, ?, ?)`,
      [
        assinatura.id_assinatura,
        assinatura.id_usuario,
        novaCompra.insertId,
        hoje,
        (valorCentavos / 100).toFixed(2),
      ],
    );

    // Avança até a próxima data futura.
    // Se houve atraso de vários meses, gera apenas uma cobrança.
    const proximaData = calcularProximaData(
      assinatura.proxima_cobranca,
      assinatura.periodicidade,
      Number(assinatura.dia_cobranca),
    );

    await conexao.query(
      `UPDATE assinaturas
       SET proxima_cobranca = ?,
           tentativas_falha = 0,
           ultimo_erro = NULL
       WHERE id_assinatura = ?
         AND id_usuario = ?`,
      [proximaData, assinatura.id_assinatura, assinatura.id_usuario],
    );

    await conexao.commit();

    registrarInfo(`Assinatura ${assinatura.id_assinatura}: cobrança gerada.`);
  } catch (erro) {
    try {
      await conexao.rollback();
    } catch (erroRollback) {
      // Mantém o erro original.
    }

    registrarErro(`processar-assinatura ${idAssinatura}`, erro);

    const mensagemSegura =
      erro instanceof ErroValidacao
        ? erro.message
        : "Erro interno ao processar a cobrança.";

    // Evita retry infinito a cada 5 minutos: registra a falha e pausa
    // a assinatura após 3 tentativas consecutivas.
    if (idUsuarioAssinatura !== null) {
      try {
        await conexao.query(
          `UPDATE assinaturas
           SET tentativas_falha = tentativas_falha + 1,
               ultimo_erro = ?,
               status = CASE
                 WHEN tentativas_falha >= 3 THEN 'pausada'
                 ELSE status
               END
           WHERE id_assinatura = ?
             AND id_usuario = ?
             AND status = 'ativa'`,
          [
            String(mensagemSegura).slice(0, 255),
            idAssinatura,
            idUsuarioAssinatura,
          ],
        );
      } catch (erroRegistro) {
        registrarErro(
          `registrar-falha-assinatura ${idAssinatura}`,
          erroRegistro,
        );
      }
    }
  } finally {
    conexao.release();
  }
}

// =====================================================
// PROCESSAR ASSINATURAS VENCIDAS
// =====================================================

function processarAssinaturas() {
  if (processadorEmExecucao || processamentoPausado) {
    return promessaProcessamento || Promise.resolve();
  }

  processadorEmExecucao = true;

  promessaProcessamento = (async () => {
    try {
      const hoje = obterDataAtual();

      const [assinaturas] = await pool.query(
        `SELECT id_assinatura
         FROM assinaturas
         WHERE status = 'ativa'
           AND proxima_cobranca <= ?
         ORDER BY proxima_cobranca ASC`,
        [hoje],
      );

      for (const assinatura of assinaturas) {
        if (processamentoPausado) {
          break;
        }

        await processarUmaAssinatura(assinatura.id_assinatura);
      }
    } catch (erro) {
      registrarErro("processamento-automatico-assinaturas", erro);
    } finally {
      processadorEmExecucao = false;
      promessaProcessamento = null;
    }
  })();

  return promessaProcessamento;
}

// =====================================================
// INICIAR / PARAR PROCESSADOR AUTOMÁTICO
// =====================================================

function iniciarProcessadorAssinaturas() {
  if (intervaloProcessador) {
    return;
  }

  processamentoPausado = false;
  registrarInfo("Processador automático de assinaturas iniciado.");

  processarAssinaturas();

  intervaloProcessador = setInterval(
    () => {
      processarAssinaturas();
    },
    5 * 60 * 1000,
  );

  if (typeof intervaloProcessador.unref === "function") {
    intervaloProcessador.unref();
  }
}

async function pararProcessadorAssinaturas() {
  processamentoPausado = true;

  if (intervaloProcessador) {
    clearInterval(intervaloProcessador);
    intervaloProcessador = null;
  }

  if (promessaProcessamento) {
    await promessaProcessamento;
  }
}

module.exports = {
  iniciarProcessadorAssinaturas,
  pararProcessadorAssinaturas,
  processarAssinaturas,
};
