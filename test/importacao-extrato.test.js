const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ErroImportacao,
  LIMITE_BYTES,
  LIMITE_ITENS,
  decodificarBuffer,
  interpretarData,
  interpretarNumero,
  parsearExtrato,
  gerarHashImportacao,
  normalizarDescricaoHash,
} = require("../backend/services/importacao-extrato");

function ehErro(codigo, status) {
  return (erro) => {
    assert.ok(erro instanceof ErroImportacao);
    assert.equal(erro.codigo, codigo);
    if (status !== undefined) {
      assert.equal(erro.status, status);
    }
    return true;
  };
}

test("parseia OFX 1.x em Windows-1252 com tags SGML, entidades e FITID", () => {
  const ofx = [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX>",
    "<BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>",
    "<STMTTRN>",
    "<TRNTYPE>DEBIT",
    "<DTPOSTED>20261205120000[-3:BRT]",
    "<TRNAMT>-120.50",
    "<FITID>abc-1",
    "<NAME>Padaria São João",
    "<MEMO>Compra no cartão</MEMO>",
    "</STMTTRN>",
    "<STMTTRN>",
    "<TRNTYPE>CREDIT",
    "<DTPOSTED>20261206100000[-3:BRT]",
    "<TRNAMT>2500.00",
    "<FITID>abc-2",
    "<NAME>Sal&#225;rio</NAME>",
    "</STMTTRN>",
    "<STMTTRN>",
    "<TRNTYPE>DEBIT",
    "<DTPOSTED>data-invalida",
    "<TRNAMT>-10.00",
    "<FITID>abc-3",
    "<NAME>Sem data</NAME>",
    "</STMTTRN>",
    "<STMTTRN>",
    "<TRNTYPE>DEBIT",
    "<DTPOSTED>20261207",
    "<TRNAMT>0.00",
    "<FITID>abc-4",
    "<NAME>Zero</NAME>",
    "</STMTTRN>",
    "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1>",
    "</OFX>",
  ].join("\n");

  const resultado = parsearExtrato(Buffer.from(ofx, "latin1"), {
    nomeArquivo: "extrato.ofx",
  });

  assert.equal(resultado.formato, "ofx");
  assert.equal(resultado.ignorados, 2);
  assert.equal(resultado.itens.length, 2);

  assert.deepEqual(resultado.itens[0], {
    data: "2026-12-05",
    tipo: "despesa",
    valor: 120.5,
    descricao: "Padaria São João - Compra no cartão",
    fitid: "abc-1",
    ocorrencia: 0,
  });

  assert.deepEqual(resultado.itens[1], {
    data: "2026-12-06",
    tipo: "receita",
    valor: 2500,
    descricao: "Salário",
    fitid: "abc-2",
    ocorrencia: 0,
  });
});

test("parseia OFX 2.x em XML, entidades e descrição alternativa por TRNTYPE", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <OFX>
    <BANKMSGSRSV1>
      <STMTTRNRS>
        <STMTRS>
          <BANKTRANLIST>
            <STMTTRN>
              <TRNTYPE>DEBIT</TRNTYPE>
              <DTPOSTED>20260115</DTPOSTED>
              <TRNAMT>-1.234,56</TRNAMT>
              <FITID>id-1</FITID>
              <NAME>Loja &amp; Cia</NAME>
              <MEMO>Compra</MEMO>
            </STMTTRN>
            <STMTTRN>
              <TRNTYPE>CREDIT</TRNTYPE>
              <DTPOSTED>20260116</DTPOSTED>
              <TRNAMT>50.00</TRNAMT>
              <FITID>id-2</FITID>
            </STMTTRN>
          </BANKTRANLIST>
        </STMTRS>
      </STMTTRNRS>
    </BANKMSGSRSV1>
  </OFX>`;

  const resultado = parsearExtrato(xml, { nomeArquivo: "extrato.ofx" });

  assert.equal(resultado.formato, "ofx");
  assert.equal(resultado.ignorados, 0);
  assert.equal(resultado.itens.length, 2);

  assert.equal(resultado.itens[0].data, "2026-01-15");
  assert.equal(resultado.itens[0].tipo, "despesa");
  assert.equal(resultado.itens[0].valor, 1234.56);
  assert.equal(resultado.itens[0].descricao, "Loja & Cia - Compra");
  assert.equal(resultado.itens[0].fitid, "id-1");

  assert.equal(resultado.itens[1].tipo, "receita");
  assert.equal(resultado.itens[1].valor, 50);
  assert.equal(resultado.itens[1].descricao, "Crédito importado");
});

test("parseia CSV brasileiro com ponto e vírgula, BOM, aspas, valores BR e linhas inválidas", () => {
  const csv = [
    "\uFEFFData;Descrição;Valor;Identificador",
    "05/12/2026;Mercado;-1.234,56;id-1",
    '06/12/2026;"Salário; bônus";2500,00;id-2',
    "07/12/2026;Inválida;abc;",
    "08/12/2026;Zero;0,00;",
    "",
    "09/12/2026;Padaria;-12,50;",
  ].join("\r\n");

  const resultado = parsearExtrato(Buffer.from(csv, "utf8"), {
    nomeArquivo: "extrato.csv",
  });

  assert.equal(resultado.formato, "csv");
  assert.equal(resultado.ignorados, 2);
  assert.equal(resultado.itens.length, 3);

  assert.deepEqual(resultado.itens[0], {
    data: "2026-12-05",
    tipo: "despesa",
    valor: 1234.56,
    descricao: "Mercado",
    fitid: "id-1",
    ocorrencia: 0,
  });

  assert.deepEqual(resultado.itens[1], {
    data: "2026-12-06",
    tipo: "receita",
    valor: 2500,
    descricao: "Salário; bônus",
    fitid: "id-2",
    ocorrencia: 0,
  });

  assert.deepEqual(resultado.itens[2], {
    data: "2026-12-09",
    tipo: "despesa",
    valor: 12.5,
    descricao: "Padaria",
    fitid: null,
    ocorrencia: 1,
  });
});

test("detecta datas no padrão US (mm/dd/aaaa) em CSV com vírgula", () => {
  const csv = [
    "Date,Description,Amount",
    "12/25/2026,Holiday Gift,-100.00",
    "12/05/2026,Coffee Shop,-4.50",
    "12/06/2026,Refund,10.00",
  ].join("\n");

  const resultado = parsearExtrato(csv, { nomeArquivo: "extrato.csv" });

  assert.equal(resultado.itens.length, 3);
  assert.deepEqual(
    resultado.itens.map((item) => item.data),
    ["2026-12-25", "2026-12-05", "2026-12-06"],
  );
  assert.deepEqual(
    resultado.itens.map((item) => item.tipo),
    ["despesa", "despesa", "receita"],
  );
  assert.equal(resultado.itens[0].valor, 100);
  assert.equal(resultado.itens[1].valor, 4.5);
  assert.equal(resultado.itens[2].valor, 10);
});

test("mantém o ponto e vírgula como delimitador mesmo com vírgulas nas descrições", () => {
  const csv = [
    "Data;Descrição;Valor",
    "05/12/2026;Compra, loja, online;-1.234,56",
    "06/12/2026;Padaria, café, pão;-15,00",
    "07/12/2026;Feira, frutas, verduras;-80,25",
  ].join("\n");

  const resultado = parsearExtrato(csv, { nomeArquivo: "extrato.csv" });

  assert.equal(resultado.itens.length, 3);
  assert.equal(resultado.itens[0].descricao, "Compra, loja, online");
  assert.equal(resultado.itens[0].valor, 1234.56);
  assert.equal(resultado.itens[0].tipo, "despesa");
  assert.equal(resultado.itens[1].descricao, "Padaria, café, pão");
  assert.equal(resultado.itens[1].valor, 15);
  assert.equal(resultado.itens[2].descricao, "Feira, frutas, verduras");
  assert.equal(resultado.itens[2].valor, 80.25);
});

test("parseia CSV com tabulação e colunas separadas de crédito e débito", () => {
  const tsv = [
    "Data\tHistórico\tCrédito\tDébito",
    "01/01/2027\tPix recebido\t100,00\t",
    "02/01/2027\tConta de luz\t\t89,90",
  ].join("\n");

  const resultado = parsearExtrato(tsv, { nomeArquivo: "extrato.csv" });

  assert.equal(resultado.itens.length, 2);
  assert.equal(resultado.itens[0].tipo, "receita");
  assert.equal(resultado.itens[0].valor, 100);
  assert.equal(resultado.itens[0].descricao, "Pix recebido");
  assert.equal(resultado.itens[1].tipo, "despesa");
  assert.equal(resultado.itens[1].valor, 89.9);
  assert.equal(resultado.itens[1].descricao, "Conta de luz");
});

test("aplica a coluna Tipo (D/C) sobre valores positivos", () => {
  const csv = [
    "Data;Descrição;Valor;Tipo",
    "03/01/2027;Padaria;15,00;D",
    "04/01/2027;Bônus;50,00;C",
    "05/01/2027;Estorno;20,00;Débito",
  ].join("\n");

  const resultado = parsearExtrato(csv, { nomeArquivo: "extrato.csv" });

  assert.equal(resultado.itens.length, 3);
  assert.equal(resultado.itens[0].tipo, "despesa");
  assert.equal(resultado.itens[0].valor, 15);
  assert.equal(resultado.itens[1].tipo, "receita");
  assert.equal(resultado.itens[1].valor, 50);
  assert.equal(resultado.itens[2].tipo, "despesa");
  assert.equal(resultado.itens[2].valor, 20);
});

test("detecta colunas de CSV sem cabeçalho e datas ambíguas como BR", () => {
  const csv = [
    "05/12/2026;Padaria;-12,50",
    "06/12/2026;Salário;100,00",
  ].join("\n");

  const resultado = parsearExtrato(csv, { nomeArquivo: "extrato.csv" });

  assert.equal(resultado.itens.length, 2);
  assert.deepEqual(resultado.itens[0], {
    data: "2026-12-05",
    tipo: "despesa",
    valor: 12.5,
    descricao: "Padaria",
    fitid: null,
    ocorrencia: 1,
  });
  assert.equal(resultado.itens[1].data, "2026-12-06");
  assert.equal(resultado.itens[1].tipo, "receita");
  assert.equal(resultado.itens[1].valor, 100);
});

test("linhas idênticas sem FITID recebem ocorrências e hashes diferentes", () => {
  const csv = [
    "Data;Descrição;Valor",
    "05/12/2026;Café;-5,00",
    "05/12/2026;Café;-5,00",
  ].join("\n");

  const resultado = parsearExtrato(csv, { nomeArquivo: "extrato.csv" });
  const [primeiro, segundo] = resultado.itens;

  assert.equal(resultado.itens.length, 2);
  assert.equal(primeiro.ocorrencia, 1);
  assert.equal(segundo.ocorrencia, 2);
  assert.notEqual(
    gerarHashImportacao(1, primeiro),
    gerarHashImportacao(1, segundo),
  );
});

test("linhas repetidas com o mesmo FITID geram o mesmo hash (duplicadas)", () => {
  const ofx = `<OFX>
    <STMTTRN><DTPOSTED>20261205</DTPOSTED><TRNAMT>-5.00</TRNAMT><FITID>mesmo-id</FITID><NAME>Café</NAME></STMTTRN>
    <STMTTRN><DTPOSTED>20261205</DTPOSTED><TRNAMT>-5.00</TRNAMT><FITID>mesmo-id</FITID><NAME>Café</NAME></STMTTRN>
  </OFX>`;

  const resultado = parsearExtrato(ofx, { nomeArquivo: "extrato.ofx" });

  assert.equal(resultado.itens.length, 2);
  assert.equal(
    gerarHashImportacao(1, resultado.itens[0]),
    gerarHashImportacao(1, resultado.itens[1]),
  );
});

test("interpretarNumero aceita formatos BR, US, R$, parênteses e sufixos D/C", () => {
  const casos = [
    ["-1.234,56", -1234.56],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["R$ 1.234,56", 1234.56],
    ["-R$ 45,90", -45.9],
    ["(120,50)", -120.5],
    ["120,50 D", -120.5],
    ["120,50 C", 120.5],
    ["1.234", 1234],
    ["0.123", 0.123],
    ["1,234", 1234],
    ["-0,05", -0.05],
    ["+12,00", 12],
    ["", null],
    ["abc", null],
    ["R$", null],
  ];

  for (const [entrada, esperado] of casos) {
    assert.equal(
      interpretarNumero(entrada),
      esperado,
      `Valor ${JSON.stringify(entrada)}`,
    );
  }

  assert.equal(interpretarNumero(12.5), 12.5);
  assert.equal(interpretarNumero(null), null);
});

test("interpretarData cobre ISO, BR, US, ano de 2 dígitos, timestamp e datas inválidas", () => {
  assert.equal(interpretarData("2026-12-05"), "2026-12-05");
  assert.equal(interpretarData("2026-12-05T10:00:00Z"), "2026-12-05");
  assert.equal(interpretarData("05/12/2026"), "2026-12-05");
  assert.equal(interpretarData("5/12/2026"), "2026-12-05");
  assert.equal(interpretarData("05-12-2026 14:30"), "2026-12-05");
  assert.equal(interpretarData("05/12/26"), "2026-12-05");
  assert.equal(interpretarData("05/12/99"), "1999-12-05");
  assert.equal(interpretarData("20261205"), "2026-12-05");
  assert.equal(interpretarData("12/05/2026", "mdy"), "2026-12-05");
  assert.equal(interpretarData("12/25/2026", "mdy"), "2026-12-25");
  assert.equal(interpretarData("31/02/2026"), null);
  assert.equal(interpretarData("12/25/2026"), null);
  assert.equal(interpretarData(""), null);
  assert.equal(interpretarData(null), null);
});

test("normalizarDescricaoHash remove acentos, caixa e espaços extras", () => {
  assert.equal(
    normalizarDescricaoHash("  Salário   do Mês  "),
    "salario do mes",
  );
});

test("gerarHashImportacao é determinístico, depende da conta e dos campos do lançamento", () => {
  const base = {
    data: "2026-12-05",
    tipo: "despesa",
    valor: 120.5,
    descricao: "Padaria",
    fitid: null,
    ocorrencia: 1,
  };

  const hash = gerarHashImportacao(1, base);

  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash, gerarHashImportacao(1, { ...base }));
  assert.equal(hash, gerarHashImportacao("1", { ...base }));
  assert.notEqual(hash, gerarHashImportacao(2, base));
  assert.notEqual(hash, gerarHashImportacao(1, { ...base, valor: 121.5 }));
  assert.notEqual(hash, gerarHashImportacao(1, { ...base, ocorrencia: 2 }));
  assert.notEqual(hash, gerarHashImportacao(1, { ...base, tipo: "receita" }));
  assert.notEqual(hash, gerarHashImportacao(1, { ...base, descricao: "Outra" }));
  assert.notEqual(hash, gerarHashImportacao(1, { ...base, data: "2026-12-06" }));

  const comFitid = { ...base, fitid: "abc-1", ocorrencia: 0 };
  const hashFitid = gerarHashImportacao(1, comFitid);

  assert.equal(
    hashFitid,
    gerarHashImportacao(1, {
      ...comFitid,
      data: "2026-01-01",
      tipo: "receita",
      valor: 999,
      descricao: "Descrição alterada",
    }),
  );
  assert.notEqual(
    hashFitid,
    gerarHashImportacao(1, { ...comFitid, fitid: "abc-2" }),
  );
  assert.notEqual(hashFitid, hash);
  assert.throws(() => gerarHashImportacao(0, base));
  assert.throws(() => gerarHashImportacao(1, null));
});

test("decodificarBuffer reconhece UTF-8 com BOM, UTF-16 e Windows-1252", () => {
  const utf8Bom = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from("Ação", "utf8"),
  ]);
  assert.equal(decodificarBuffer(utf8Bom), "Ação");

  const utf16 = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from("Ação", "utf16le"),
  ]);
  assert.equal(decodificarBuffer(utf16), "Ação");

  assert.equal(decodificarBuffer(Buffer.from("São João", "latin1")), "São João");
  assert.equal(decodificarBuffer(""), "");
});

test("parsearExtrato rejeita arquivo vazio, formato desconhecido e OFX sem movimentações", () => {
  assert.throws(() => parsearExtrato(""), ehErro("ARQUIVO_VAZIO"));
  assert.throws(() => parsearExtrato("   \n  "), ehErro("ARQUIVO_VAZIO"));
  assert.throws(
    () => parsearExtrato("texto sem colunas", { nomeArquivo: "extrato.txt" }),
    ehErro("CSV_SEM_DELIMITADOR"),
  );
  assert.throws(
    () => parsearExtrato("texto sem colunas", { nomeArquivo: "extrato" }),
    ehErro("FORMATO_NAO_RECONHECIDO"),
  );
  assert.throws(
    () => parsearExtrato("%PDF-1.7 conteudo", { nomeArquivo: "extrato.pdf" }),
    ehErro("FORMATO_NAO_RECONHECIDO"),
  );
  assert.throws(
    () =>
      parsearExtrato("OFXHEADER:100\n<OFX></OFX>", {
        nomeArquivo: "extrato.ofx",
      }),
    ehErro("OFX_SEM_MOVIMENTACOES"),
  );
  assert.throws(
    () =>
      parsearExtrato("Data;Descrição;Valor\nsem data;Teste;10,00", {
        nomeArquivo: "extrato.csv",
      }),
    ehErro("CSV_SEM_MOVIMENTACOES"),
  );
});

test("parsearExtrato rejeita arquivo acima de 2 MB e extrato com mais de 2.000 itens", () => {
  const grande = Buffer.alloc(LIMITE_BYTES + 1, 0x61);

  assert.throws(
    () => parsearExtrato(grande, { nomeArquivo: "extrato.ofx" }),
    ehErro("ARQUIVO_MUITO_GRANDE", 413),
  );

  const blocos = [];

  for (let indice = 0; indice < LIMITE_ITENS + 1; indice += 1) {
    blocos.push(
      `<STMTTRN><DTPOSTED>20261205</DTPOSTED><TRNAMT>-1.00</TRNAMT><FITID>id-${indice}</FITID><NAME>Compra ${indice}</NAME></STMTTRN>`,
    );
  }

  assert.throws(
    () =>
      parsearExtrato(`<OFX>${blocos.join("\n")}</OFX>`, {
        nomeArquivo: "extrato.ofx",
      }),
    ehErro("MUITAS_MOVIMENTACOES"),
  );
});
