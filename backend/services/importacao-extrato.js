/* =========================================================
   Leon$ — Importação de extratos bancários (OFX e CSV)
   - Lê OFX 1.x (SGML) e 2.x (XML) e CSV com delimitadores
     variáveis, datas BR/US e valores BR/US.
   - Não depende de bibliotecas externas.
   - Gera itens normalizados e um hash determinístico por
     lançamento para deduplicação na importação.
   ========================================================= */

"use strict";

const crypto = require("crypto");

const LIMITE_BYTES = 2 * 1024 * 1024;
const LIMITE_ITENS = 2000;
const LIMITE_VALOR_CENTAVOS = 99999999999999; // R$ 999.999.999.999,99
const TAMANHO_MAX_DESCRICAO = 150;

class ErroImportacao extends Error {
  constructor(mensagem, codigo = "ARQUIVO_INVALIDO", status = 400) {
    super(mensagem);
    this.name = "ErroImportacao";
    this.codigo = codigo;
    this.status = status;
  }
}

function textoLimpo(valor, maximo = TAMANHO_MAX_DESCRICAO) {
  if (typeof valor !== "string" && typeof valor !== "number") {
    return "";
  }

  return String(valor)
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximo);
}

function normalizarDescricaoHash(descricao) {
  return textoLimpo(descricao, 1000)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function obterExtensao(nomeArquivo) {
  const encontro = /\.([a-z0-9]+)$/i.exec(String(nomeArquivo || "").trim());
  return encontro ? encontro[1].toLowerCase() : "";
}

function decodificarBuffer(conteudo) {
  if (typeof conteudo === "string") {
    return conteudo.replace(/^\uFEFF/, "");
  }

  let buffer = null;

  if (Buffer.isBuffer(conteudo)) {
    buffer = conteudo;
  } else if (conteudo instanceof Uint8Array) {
    buffer = Buffer.from(
      conteudo.buffer,
      conteudo.byteOffset,
      conteudo.byteLength,
    );
  }

  if (!buffer || buffer.length === 0) {
    return "";
  }

  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(buffer.subarray(2));
  }

  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(buffer.subarray(2));
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf
  ) {
    return new TextDecoder("utf-8").decode(buffer.subarray(3));
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch (erro) {
    // Extratos brasileiros costumam vir em Windows-1252/Latin-1.
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

// ---------- Datas ----------

function montarDataISO(ano, mes, dia) {
  if (
    !Number.isInteger(ano) ||
    !Number.isInteger(mes) ||
    !Number.isInteger(dia)
  ) {
    return null;
  }

  if (ano < 1900 || ano > 2200 || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return null;
  }

  const data = new Date(Date.UTC(ano, mes - 1, dia));

  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== dia
  ) {
    return null;
  }

  return [
    String(ano).padStart(4, "0"),
    String(mes).padStart(2, "0"),
    String(dia).padStart(2, "0"),
  ].join("-");
}

function interpretarDataOFX(valor) {
  const encontro = /^(\d{4})(\d{2})(\d{2})/.exec(String(valor || "").trim());

  if (!encontro) {
    return null;
  }

  return montarDataISO(
    Number(encontro[1]),
    Number(encontro[2]),
    Number(encontro[3]),
  );
}

/**
 * Interpreta datas ISO (aaaa-mm-dd), BR (dd/mm/aaaa) ou US (mm/dd/aaaa).
 * Datas ambíguas usam a ordem informada ("dmy" por padrão, "mdy" para US).
 * @param {unknown} valor
 * @param {"dmy"|"mdy"} [ordem]
 * @returns {string|null}
 */
function interpretarData(valor, ordem = "dmy") {
  if (typeof valor !== "string" && typeof valor !== "number") {
    return null;
  }

  const texto = String(valor).trim();

  if (!texto) {
    return null;
  }

  let encontro = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|\D)/.exec(texto);

  if (encontro) {
    return montarDataISO(
      Number(encontro[1]),
      Number(encontro[2]),
      Number(encontro[3]),
    );
  }

  encontro = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?=$|\D)/.exec(texto);

  if (encontro) {
    const primeiro = Number(encontro[1]);
    const segundo = Number(encontro[2]);
    let ano = Number(encontro[3]);

    if (encontro[3].length === 2) {
      ano += ano >= 70 ? 1900 : 2000;
    }

    const dia = ordem === "mdy" ? segundo : primeiro;
    const mes = ordem === "mdy" ? primeiro : segundo;

    return montarDataISO(ano, mes, dia);
  }

  encontro = /^(\d{4})(\d{2})(\d{2})(?=$|\D)/.exec(texto);

  if (encontro) {
    return montarDataISO(
      Number(encontro[1]),
      Number(encontro[2]),
      Number(encontro[3]),
    );
  }

  return null;
}

function detectarOrdemData(valores) {
  let primeiroMaior12 = 0;
  let segundoMaior12 = 0;

  for (const valor of valores) {
    const encontro = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?=$|\D)/.exec(
      String(valor || "").trim(),
    );

    if (!encontro) {
      continue;
    }

    const primeiro = Number(encontro[1]);
    const segundo = Number(encontro[2]);

    if (primeiro > 12 && primeiro <= 31 && segundo >= 1 && segundo <= 12) {
      primeiroMaior12 += 1;
    }

    if (segundo > 12 && segundo <= 31 && primeiro >= 1 && primeiro <= 12) {
      segundoMaior12 += 1;
    }
  }

  if (segundoMaior12 > 0 && primeiroMaior12 === 0) {
    return "mdy";
  }

  return "dmy";
}

// ---------- Valores ----------

/**
 * Converte valores monetários em reais no padrão BR (1.234,56) ou US
 * (1,234.56), aceitando R$, parênteses e sufixos D/C. Retorna null se inválido.
 * @param {unknown} entrada
 * @returns {number|null}
 */
function interpretarNumero(entrada) {
  if (typeof entrada === "number") {
    return Number.isFinite(entrada) ? entrada : null;
  }

  if (typeof entrada !== "string") {
    return null;
  }

  let texto = entrada.trim();

  if (!texto) {
    return null;
  }

  let negativo = false;

  if (/^\(.*\)$/.test(texto)) {
    negativo = true;
    texto = texto.slice(1, -1);
  }

  const sufixo = /^(.*\d)\s*([DC])$/i.exec(texto);

  if (sufixo) {
    texto = sufixo[1];
    if (sufixo[2].toUpperCase() === "D") {
      negativo = true;
    }
  }

  texto = texto.replace(/\s|\u00A0/g, "").replace(/R\$/gi, "");

  if (texto.startsWith("+")) {
    texto = texto.slice(1);
  } else if (texto.startsWith("-")) {
    negativo = !negativo;
    texto = texto.slice(1);
  }

  if (!/^[\d.,]+$/.test(texto) || !/\d/.test(texto)) {
    return null;
  }

  const temPonto = texto.includes(".");
  const temVirgula = texto.includes(",");
  let normalizado = texto;

  if (temPonto && temVirgula) {
    if (texto.lastIndexOf(",") > texto.lastIndexOf(".")) {
      normalizado = texto.replace(/\./g, "").replace(",", ".");
    } else {
      normalizado = texto.replace(/,/g, "");
    }
  } else if (temVirgula) {
    if (/^[1-9]\d{0,2}(,\d{3})+$/.test(texto)) {
      normalizado = texto.replace(/,/g, "");
    } else if ((texto.match(/,/g) || []).length > 1) {
      normalizado = texto.replace(/,/g, "");
    } else {
      normalizado = texto.replace(",", ".");
    }
  } else if (temPonto) {
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(texto)) {
      normalizado = texto.replace(/\./g, "");
    } else if ((texto.match(/\./g) || []).length > 1) {
      normalizado = texto.replace(/\./g, "");
    }
  }

  const numero = Number(normalizado);

  if (!Number.isFinite(numero)) {
    return null;
  }

  return negativo ? -numero : numero;
}

// ---------- OFX ----------

function decodificarEntidadesOFX(texto) {
  return String(texto)
    .replace(/&#x([0-9a-f]+);/gi, (original, hexadecimal) => {
      const codigo = parseInt(hexadecimal, 16);
      return codigo > 0 && codigo <= 0x10ffff
        ? String.fromCodePoint(codigo)
        : original;
    })
    .replace(/&#(\d+);/g, (original, decimal) => {
      const codigo = parseInt(decimal, 10);
      return codigo > 0 && codigo <= 0x10ffff
        ? String.fromCodePoint(codigo)
        : original;
    })
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function extrairTagOFX(bloco, tag) {
  const expressao = new RegExp(`<${tag}>\\s*([^<\\r\\n]*)`, "i");
  const encontro = expressao.exec(bloco);
  return encontro ? decodificarEntidadesOFX(encontro[1].trim()) : "";
}

function rotuloPorTipoOFX(tipo) {
  const mapa = {
    CREDIT: "Crédito importado",
    DEBIT: "Débito importado",
    INT: "Juros importados",
    DIV: "Dividendos importados",
    FEE: "Tarifa importada",
    SRVCHG: "Tarifa importada",
    DEP: "Depósito importado",
    ATM: "Saque importado",
    POS: "Compra importada",
    XFER: "Transferência importada",
    CHECK: "Cheque importado",
    PAYMENT: "Pagamento importado",
    CASH: "Movimentação em dinheiro",
    DIRECTDEP: "Depósito importado",
    DIRECTDEBIT: "Débito automático importado",
    REPEATPMT: "Pagamento recorrente importado",
    HOLD: "Movimentação retida",
    OTHER: "Movimentação importada",
  };

  return mapa[String(tipo || "").trim().toUpperCase()] || "Movimentação importada";
}

function montarDescricaoOFX(name, memo, trntype) {
  const nome = textoLimpo(name);
  const detalhe = textoLimpo(memo);
  let descricao = "";

  if (nome && detalhe && nome.toLowerCase() !== detalhe.toLowerCase()) {
    descricao = `${nome} - ${detalhe}`;
  } else {
    descricao = nome || detalhe;
  }

  descricao = textoLimpo(descricao);

  if (!descricao) {
    descricao = rotuloPorTipoOFX(trntype);
  }

  return descricao;
}

function numerarOcorrencias(itens) {
  const contagem = new Map();

  for (const item of itens) {
    if (item.fitid) {
      item.ocorrencia = 0;
      continue;
    }

    const chave = [
      item.data,
      item.tipo,
      Math.round(item.valor * 100),
      normalizarDescricaoHash(item.descricao),
    ].join("|");
    const ocorrencia = (contagem.get(chave) || 0) + 1;
    contagem.set(chave, ocorrencia);
    item.ocorrencia = ocorrencia;
  }

  return itens;
}

function parsearOFX(texto) {
  const blocos = texto.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi);
  const itens = [];
  let totalBlocos = 0;
  let ignorados = 0;

  for (const bloco of blocos) {
    totalBlocos += 1;
    const conteudo = bloco[1];
    const data = interpretarDataOFX(extrairTagOFX(conteudo, "DTPOSTED"));
    const numero = interpretarNumero(extrairTagOFX(conteudo, "TRNAMT"));

    if (!data || numero === null) {
      ignorados += 1;
      continue;
    }

    const centavos = Math.round(Math.abs(numero) * 100);

    if (centavos <= 0 || centavos > LIMITE_VALOR_CENTAVOS) {
      ignorados += 1;
      continue;
    }

    const fitid = textoLimpo(extrairTagOFX(conteudo, "FITID"), 100);
    const descricao = montarDescricaoOFX(
      extrairTagOFX(conteudo, "NAME"),
      extrairTagOFX(conteudo, "MEMO"),
      extrairTagOFX(conteudo, "TRNTYPE"),
    );

    itens.push({
      data,
      tipo: numero > 0 ? "receita" : "despesa",
      valor: centavos / 100,
      descricao,
      fitid: fitid || null,
      ocorrencia: 0,
    });
  }

  if (totalBlocos === 0) {
    throw new ErroImportacao(
      "Não encontrei movimentações no arquivo OFX.",
      "OFX_SEM_MOVIMENTACOES",
    );
  }

  if (itens.length === 0) {
    throw new ErroImportacao(
      "Não encontrei movimentações válidas no arquivo OFX.",
      "OFX_SEM_MOVIMENTACOES_VALIDAS",
    );
  }

  if (itens.length > LIMITE_ITENS) {
    throw new ErroImportacao(
      "O arquivo tem movimentações demais. Importe em partes de até 2.000 lançamentos.",
      "MUITAS_MOVIMENTACOES",
    );
  }

  numerarOcorrencias(itens);

  return { formato: "ofx", itens, ignorados };
}

// ---------- CSV ----------

function contarForaDeAspas(linha, caractereAlvo) {
  let total = 0;
  let emAspas = false;

  for (let indice = 0; indice < linha.length; indice += 1) {
    const caractere = linha[indice];

    if (caractere === '"') {
      if (emAspas && linha[indice + 1] === '"') {
        indice += 1;
      } else {
        emAspas = !emAspas;
      }
      continue;
    }

    if (!emAspas && caractere === caractereAlvo) {
      total += 1;
    }
  }

  return total;
}

function detectarDelimitador(linhas) {
  const candidatos = [";", ",", "\t", "|"];
  const amostra = linhas.slice(0, 8);
  let melhor = null;
  let melhorPontuacao = [0, 0, 0];

  for (const candidato of candidatos) {
    let linhasCom = 0;
    let total = 0;
    let moda = 0;
    let frequenciaModa = 0;
    const frequencias = new Map();

    for (const linha of amostra) {
      const contagem = contarForaDeAspas(linha, candidato);

      if (contagem <= 0) {
        continue;
      }

      linhasCom += 1;
      total += contagem;
      const frequencia = (frequencias.get(contagem) || 0) + 1;
      frequencias.set(contagem, frequencia);
    }

    if (total === 0) {
      continue;
    }

    for (const [contagem, frequencia] of frequencias) {
      if (
        frequencia > frequenciaModa ||
        (frequencia === frequenciaModa && contagem > moda)
      ) {
        moda = contagem;
        frequenciaModa = frequencia;
      }
    }

    const pontuacao = [frequenciaModa, linhasCom, total];
    const venceu =
      pontuacao[0] !== melhorPontuacao[0]
        ? pontuacao[0] > melhorPontuacao[0]
        : pontuacao[1] !== melhorPontuacao[1]
          ? pontuacao[1] > melhorPontuacao[1]
          : pontuacao[2] > melhorPontuacao[2];

    if (venceu) {
      melhor = candidato;
      melhorPontuacao = pontuacao;
    }
  }

  return melhor;
}

function analisarLinhasCSV(texto, delimitador) {
  const linhas = [];
  let linha = [];
  let campo = "";
  let emAspas = false;

  function fecharCampo() {
    linha.push(campo);
    campo = "";
  }

  function fecharLinha() {
    fecharCampo();
    linhas.push(linha);
    linha = [];
  }

  for (let indice = 0; indice < texto.length; indice += 1) {
    const caractere = texto[indice];

    if (emAspas) {
      if (caractere === '"') {
        if (texto[indice + 1] === '"') {
          campo += '"';
          indice += 1;
        } else {
          emAspas = false;
        }
      } else {
        campo += caractere;
      }
      continue;
    }

    if (caractere === '"' && campo === "") {
      emAspas = true;
      continue;
    }

    if (caractere === delimitador) {
      fecharCampo();
      continue;
    }

    if (caractere === "\r") {
      if (texto[indice + 1] === "\n") {
        indice += 1;
      }
      fecharLinha();
      continue;
    }

    if (caractere === "\n") {
      fecharLinha();
      continue;
    }

    campo += caractere;
  }

  if (campo !== "" || linha.length > 0) {
    fecharLinha();
  }

  return linhas.filter((colunas) => colunas.some((valor) => valor.trim() !== ""));
}

function normalizarCabecalho(valor) {
  return String(valor || "")
    .replace(/\([^)]*\)/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/r\$/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ALIASES_DATA = [
  "data",
  "data lancamento",
  "data do lancamento",
  "data transacao",
  "data da transacao",
  "data movimentacao",
  "data da movimentacao",
  "data movimento",
  "data da compra",
  "data compra",
  "data pagamento",
  "data do pagamento",
  "data registro",
  "quando",
];

const ALIASES_VALOR = [
  "valor",
  "valor lancamento",
  "valor do lancamento",
  "valor transacao",
  "valor da transacao",
  "valor movimentacao",
  "valor da movimentacao",
  "valor compra",
  "valor da compra",
  "valor em reais",
  "amount",
  "value",
  "quantia",
  "montante",
];

const ALIASES_DESCRICAO = [
  "descricao",
  "descricao da transacao",
  "descricao transacao",
  "descricao do lancamento",
  "descricao lancamento",
  "lancamento",
  "historico",
  "estabelecimento",
  "memo",
  "titulo",
  "title",
  "movimentacao",
  "detalhe",
  "detalhes",
  "transacao",
  "nome",
  "favorecido",
  "beneficiario",
  "complemento",
];

const ALIASES_TIPO = [
  "tipo",
  "tipo transacao",
  "tipo da transacao",
  "tipo de transacao",
  "tipo lancamento",
  "tipo do lancamento",
  "natureza",
  "d c",
  "dc",
  "entrada saida",
  "debito credito",
  "credito debito",
];

const ALIASES_CREDITO = [
  "credito",
  "creditos",
  "valor credito",
  "valor creditos",
  "entrada",
  "entradas",
  "valor entrada",
  "valor entradas",
];

const ALIASES_DEBITO = [
  "debito",
  "debitos",
  "valor debito",
  "valor debitos",
  "saida",
  "saidas",
  "valor saida",
  "valor saidas",
];

const ALIASES_FITID = [
  "fitid",
  "id transacao",
  "id da transacao",
  "identificador",
  "transaction id",
  "id unico",
  "id",
];

function mapearCabecalho(campos) {
  const normalizados = campos.map(normalizarCabecalho);
  const usados = new Set();

  function pegar(aliases, extra) {
    for (const alias of aliases) {
      const indice = normalizados.indexOf(alias);
      if (indice !== -1 && !usados.has(indice)) {
        usados.add(indice);
        return indice;
      }
    }

    if (typeof extra === "function") {
      const indice = normalizados.findIndex(
        (nome, posicao) => !usados.has(posicao) && extra(nome),
      );
      if (indice !== -1) {
        usados.add(indice);
        return indice;
      }
    }

    return -1;
  }

  const data = pegar(
    ALIASES_DATA,
    (nome) =>
      nome === "dt" ||
      nome === "date" ||
      (nome.startsWith("data") && !nome.includes("vencimento")),
  );
  const valor = pegar(
    ALIASES_VALOR,
    (nome) =>
      nome.startsWith("valor") &&
      !nome.includes("credito") &&
      !nome.includes("debito"),
  );
  const credito = pegar(
    ALIASES_CREDITO,
    (nome) => nome.startsWith("credito") || nome.startsWith("entrada"),
  );
  const debito = pegar(
    ALIASES_DEBITO,
    (nome) => nome.startsWith("debito") || nome.startsWith("saida"),
  );
  const descricao = pegar(
    ALIASES_DESCRICAO,
    (nome) =>
      (nome.includes("descri") ||
        nome.includes("historic") ||
        nome.includes("estabelec")) &&
      !nome.includes("vencimento"),
  );
  const tipo = pegar(ALIASES_TIPO, (nome) => nome.startsWith("tipo"));
  const fitid = pegar(ALIASES_FITID, null);

  if (data === -1) {
    return null;
  }

  if (valor === -1 && credito === -1 && debito === -1) {
    return null;
  }

  return {
    data,
    valor,
    credito,
    debito,
    descricao,
    tipo,
    fitid,
    cabecalho: true,
  };
}

function detectarColunasSemCabecalho(linhas) {
  if (!linhas.length) {
    return null;
  }

  const amostra = linhas.slice(0, Math.min(linhas.length, 8));
  const totalColunas = Math.max(
    ...amostra.map((linha) => linha.length),
    0,
  );

  if (totalColunas === 0) {
    return null;
  }

  let dataIndice = -1;
  let dataPontos = 0;

  for (let coluna = 0; coluna < totalColunas; coluna += 1) {
    let pontos = 0;

    for (const linha of amostra) {
      const valor = linha[coluna] || "";
      if (
        interpretarData(valor, "dmy") ||
        interpretarData(valor, "mdy")
      ) {
        pontos += 1;
      }
    }

    if (pontos > dataPontos) {
      dataPontos = pontos;
      dataIndice = coluna;
    }
  }

  let valorIndice = -1;
  let valorPontos = 0;

  for (let coluna = 0; coluna < totalColunas; coluna += 1) {
    if (coluna === dataIndice) {
      continue;
    }

    let pontos = 0;

    for (const linha of amostra) {
      const numero = interpretarNumero(linha[coluna] || "");
      if (numero !== null && numero !== 0) {
        pontos += 1;
      }
    }

    if (pontos > valorPontos) {
      valorPontos = pontos;
      valorIndice = coluna;
    }
  }

  if (dataIndice === -1 || dataPontos === 0 || valorIndice === -1) {
    return null;
  }

  let descricaoIndice = -1;

  for (let coluna = 0; coluna < totalColunas; coluna += 1) {
    if (coluna === dataIndice || coluna === valorIndice) {
      continue;
    }

    const temTexto = amostra.some((linha) => {
      const celula = (linha[coluna] || "").trim();
      return (
        celula &&
        !interpretarData(celula, "dmy") &&
        !interpretarData(celula, "mdy") &&
        interpretarNumero(celula) === null
      );
    });

    if (temTexto) {
      descricaoIndice = coluna;
      break;
    }
  }

  return {
    data: dataIndice,
    valor: valorIndice,
    credito: -1,
    debito: -1,
    descricao: descricaoIndice,
    tipo: -1,
    fitid: -1,
    cabecalho: false,
  };
}

function ehIndicadorDebito(textoNormalizado) {
  return (
    textoNormalizado === "d" ||
    textoNormalizado === "db" ||
    textoNormalizado === "-" ||
    textoNormalizado.startsWith("debito") ||
    textoNormalizado.startsWith("saida") ||
    textoNormalizado.startsWith("despesa")
  );
}

function extrairValorCSV(linha, mapeamento) {
  if (mapeamento.valor >= 0) {
    const numero = interpretarNumero(linha[mapeamento.valor] || "");

    if (numero === null || numero === 0) {
      return null;
    }

    if (numero > 0 && mapeamento.tipo >= 0) {
      const tipoTexto = normalizarCabecalho(linha[mapeamento.tipo] || "");
      if (tipoTexto && ehIndicadorDebito(tipoTexto)) {
        return -numero;
      }
    }

    return numero;
  }

  let credito = 0;
  let debito = 0;

  if (mapeamento.credito >= 0) {
    const valorCredito = interpretarNumero(linha[mapeamento.credito] || "");
    if (valorCredito !== null) {
      credito = Math.abs(valorCredito);
    }
  }

  if (mapeamento.debito >= 0) {
    const valorDebito = interpretarNumero(linha[mapeamento.debito] || "");
    if (valorDebito !== null) {
      debito = Math.abs(valorDebito);
    }
  }

  const liquido = credito - debito;
  return liquido === 0 ? null : liquido;
}

function parsearCSV(texto) {
  const linhasFisicas = texto
    .split(/\r\n|\n|\r/)
    .filter((linha) => linha.trim() !== "");

  if (!linhasFisicas.length) {
    throw new ErroImportacao("O arquivo está vazio.", "ARQUIVO_VAZIO");
  }

  const delimitador = detectarDelimitador(linhasFisicas);

  if (!delimitador) {
    throw new ErroImportacao(
      "Não consegui ler o CSV. Use vírgula, ponto e vírgula ou tabulação para separar as colunas.",
      "CSV_SEM_DELIMITADOR",
    );
  }

  const linhas = analisarLinhasCSV(texto, delimitador).map((colunas) =>
    colunas.map((valor) => valor.trim()),
  );

  if (!linhas.length) {
    throw new ErroImportacao("O arquivo está vazio.", "ARQUIVO_VAZIO");
  }

  let mapeamento = mapearCabecalho(linhas[0]);
  let inicio = 1;

  if (!mapeamento) {
    mapeamento = detectarColunasSemCabecalho(linhas);
    inicio = 0;

    if (!mapeamento) {
      throw new ErroImportacao(
        "Não consegui identificar as colunas de data e valor no CSV.",
        "CSV_COLUNAS_NAO_IDENTIFICADAS",
      );
    }
  }

  const linhasDados = linhas.slice(inicio);
  const ordemData = detectarOrdemData(
    linhasDados.map((linha) => linha[mapeamento.data] || ""),
  );
  const itens = [];
  let ignorados = 0;

  for (const linha of linhasDados) {
    if (!linha || linha.every((valor) => valor === "")) {
      continue;
    }

    const data = interpretarData(linha[mapeamento.data], ordemData);

    if (!data) {
      ignorados += 1;
      continue;
    }

    const numero = extrairValorCSV(linha, mapeamento);

    if (numero === null) {
      ignorados += 1;
      continue;
    }

    const centavos = Math.round(Math.abs(numero) * 100);

    if (centavos <= 0 || centavos > LIMITE_VALOR_CENTAVOS) {
      ignorados += 1;
      continue;
    }

    let descricao = "";

    if (mapeamento.descricao >= 0) {
      descricao = textoLimpo(linha[mapeamento.descricao]);
    }

    if (!descricao) {
      descricao = "Movimentação importada";
    }

    let fitid = null;

    if (mapeamento.fitid >= 0) {
      const identificador = textoLimpo(
        linha[mapeamento.fitid] || "",
        100,
      );
      if (identificador) {
        fitid = identificador;
      }
    }

    itens.push({
      data,
      tipo: numero > 0 ? "receita" : "despesa",
      valor: centavos / 100,
      descricao,
      fitid,
      ocorrencia: 0,
    });
  }

  if (itens.length === 0) {
    throw new ErroImportacao(
      "Não encontrei movimentações válidas no arquivo CSV.",
      "CSV_SEM_MOVIMENTACOES",
    );
  }

  if (itens.length > LIMITE_ITENS) {
    throw new ErroImportacao(
      "O arquivo tem movimentações demais. Importe em partes de até 2.000 lançamentos.",
      "MUITAS_MOVIMENTACOES",
    );
  }

  numerarOcorrencias(itens);

  return { formato: "csv", itens, ignorados };
}

// ---------- API principal ----------

/**
 * Lê um buffer/texto de extrato e devolve os itens normalizados.
 * @param {Buffer|Uint8Array|string} conteudo
 * @param {{ nomeArquivo?: string }} [opcoes]
 * @returns {{ formato: "ofx"|"csv", itens: Array<{ data: string, tipo: "receita"|"despesa", valor: number, descricao: string, fitid: string|null, ocorrencia: number }>, ignorados: number }}
 */
function parsearExtrato(conteudo, opcoes = {}) {
  const tamanho =
    typeof conteudo === "string"
      ? Buffer.byteLength(conteudo, "utf8")
      : Buffer.isBuffer(conteudo)
        ? conteudo.length
        : conteudo instanceof Uint8Array
          ? conteudo.byteLength
          : 0;

  if (tamanho > LIMITE_BYTES) {
    throw new ErroImportacao(
      "O arquivo passa do limite de 2 MB.",
      "ARQUIVO_MUITO_GRANDE",
      413,
    );
  }

  const texto = decodificarBuffer(conteudo);

  if (!texto || !texto.trim()) {
    throw new ErroImportacao("O arquivo está vazio.", "ARQUIVO_VAZIO");
  }

  const nomeArquivo = typeof opcoes.nomeArquivo === "string" ? opcoes.nomeArquivo : "";
  const extensao = obterExtensao(nomeArquivo);
  const pareceOFX = /<OFX>|<\?OFX|<OFXHEADER|<STMTTRN/i.test(texto);

  if (pareceOFX || extensao === "ofx" || extensao === "qfx") {
    return parsearOFX(texto);
  }

  const inicioTexto = texto.trim().slice(0, 16);

  if (
    texto.includes("\u0000") ||
    /^(?:%PDF-|PK\u0003\u0004|\x89PNG|GIF8)/.test(inicioTexto) ||
    /<html[\s>]/i.test(texto.slice(0, 500))
  ) {
    throw new ErroImportacao(
      "Formato não reconhecido. Envie um extrato OFX ou CSV.",
      "FORMATO_NAO_RECONHECIDO",
    );
  }

  try {
    return parsearCSV(texto);
  } catch (erro) {
    if (
      erro instanceof ErroImportacao &&
      erro.codigo === "CSV_SEM_DELIMITADOR" &&
      extensao !== "csv" &&
      extensao !== "txt"
    ) {
      throw new ErroImportacao(
        "Formato não reconhecido. Envie um extrato OFX ou CSV.",
        "FORMATO_NAO_RECONHECIDO",
      );
    }

    throw erro;
  }
}

/**
 * Gera o hash SHA-256 determinístico de um lançamento importado.
 * Usa o FITID (id da transação no banco) quando disponível; caso contrário,
 * usa data, tipo, valor, descrição normalizada e a ocorrência no arquivo.
 * @param {number|string} idConta
 * @param {{ data: string, tipo: string, valor: number, descricao: string, fitid?: string|null, ocorrencia?: number }} item
 * @returns {string}
 */
function gerarHashImportacao(idConta, item) {
  const conta = Number(idConta);

  if (!Number.isInteger(conta) || conta <= 0) {
    throw new Error("Conta inválida para gerar hash de importação.");
  }

  if (!item || typeof item !== "object") {
    throw new Error("Movimentação inválida para gerar hash de importação.");
  }

  const data = String(item.data || "").trim();
  const tipo = item.tipo === "receita" ? "receita" : "despesa";
  const centavos = Math.round(Math.abs(Number(item.valor) || 0) * 100);
  const descricao = normalizarDescricaoHash(item.descricao || "");
  const fitid =
    typeof item.fitid === "string" ? textoLimpo(item.fitid, 100) : "";

  const material = fitid
    ? ["v1", "conta", String(conta), "fitid", fitid].join("|")
    : [
        "v1",
        "conta",
        String(conta),
        "composto",
        data,
        tipo,
        String(centavos),
        descricao,
        String(Math.max(0, Math.trunc(Number(item.ocorrencia) || 0))),
      ].join("|");

  return crypto.createHash("sha256").update(material, "utf8").digest("hex");
}

module.exports = {
  ErroImportacao,
  LIMITE_BYTES,
  LIMITE_ITENS,
  LIMITE_VALOR_CENTAVOS,
  TAMANHO_MAX_DESCRICAO,
  decodificarBuffer,
  interpretarData,
  interpretarNumero,
  parsearExtrato,
  gerarHashImportacao,
  normalizarDescricaoHash,
};
