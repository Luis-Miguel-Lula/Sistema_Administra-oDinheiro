const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const cookieParser = require("cookie-parser");

const {
  criarRotasImportacao,
} = require("../backend/routes/importacao");
const { LIMITE_BYTES } = require("../backend/services/importacao-extrato");

const OFX_VALIDO = [
  "OFXHEADER:100",
  "DATA:OFXSGML",
  "VERSION:102",
  "",
  "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>",
  "<STMTTRN>",
  "<TRNTYPE>DEBIT",
  "<DTPOSTED>20261205",
  "<TRNAMT>-120.50",
  "<FITID>abc-1",
  "<NAME>Padaria</NAME>",
  "</STMTTRN>",
  "<STMTTRN>",
  "<TRNTYPE>CREDIT",
  "<DTPOSTED>20261206",
  "<TRNAMT>2500.00",
  "<FITID>abc-2",
  "<NAME>Salário</NAME>",
  "</STMTTRN>",
  "<STMTTRN>",
  "<TRNTYPE>DEBIT",
  "<DTPOSTED>20261207",
  "<TRNAMT>0.00",
  "<FITID>abc-3",
  "<NAME>Zero</NAME>",
  "</STMTTRN>",
  "</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>",
].join("\n");

const CSV_VALIDO = [
  "Data;Descrição;Valor",
  "05/12/2026;Mercado;-1.234,56",
  "06/12/2026;Salário;2500,00",
].join("\n");

function criarBancoFalso({
  contasAtivas = [{ id_conta: 1, id_usuario: 1 }],
  falharInsertEm = null,
  falharConexao = false,
} = {}) {
  const estado = {
    inseridos: [],
    hashes: new Set(),
    transacoes: 0,
    commits: 0,
    rollbacks: 0,
    liberacoes: 0,
    conexoes: 0,
    contaConsultas: [],
  };

  const pool = {
    async getConnection() {
      estado.conexoes += 1;

      if (falharConexao) {
        throw new Error("Banco indisponível");
      }

      return {
        async beginTransaction() {
          estado.transacoes += 1;
        },
        async execute(sql, parametros) {
          const sqlNormalizado = String(sql).replace(/\s+/g, " ").trim();

          if (/^SELECT id_conta FROM contas/i.test(sqlNormalizado)) {
            estado.contaConsultas.push([...parametros]);
            const [idConta, idUsuario] = parametros;
            const ativa = contasAtivas.some(
              (conta) =>
                Number(conta.id_conta) === Number(idConta) &&
                Number(conta.id_usuario) === Number(idUsuario),
            );
            return [ativa ? [{ id_conta: Number(idConta) }] : []];
          }

          if (/^INSERT INTO lancamentos/i.test(sqlNormalizado)) {
            if (
              falharInsertEm !== null &&
              estado.inseridos.length + 1 === falharInsertEm
            ) {
              throw new Error("falha simulada no banco");
            }

            const hash = parametros[parametros.length - 1];

            if (estado.hashes.has(hash)) {
              const erroDuplicado = new Error("Duplicate entry");
              erroDuplicado.code = "ER_DUP_ENTRY";
              throw erroDuplicado;
            }

            estado.hashes.add(hash);
            estado.inseridos.push({
              sql: sqlNormalizado,
              parametros: [...parametros],
            });
            return [{ insertId: estado.inseridos.length, affectedRows: 1 }];
          }

          throw new Error(`SQL inesperado: ${sqlNormalizado}`);
        },
        async commit() {
          estado.commits += 1;
        },
        async rollback() {
          estado.rollbacks += 1;
        },
        release() {
          estado.liberacoes += 1;
        },
      };
    },
  };

  return { pool, estado };
}

async function iniciarApi({ poolBanco, autenticacao } = {}) {
  const app = express();
  app.use(cookieParser());
  const opcoes = { poolBanco };

  if (autenticacao) {
    opcoes.autenticacao = autenticacao;
  }

  app.use("/api/importacao", criarRotasImportacao(opcoes));

  const servidor = await new Promise((resolver) => {
    const instancia = app.listen(0, "127.0.0.1", () => resolver(instancia));
  });

  const { port } = servidor.address();

  return {
    url: `http://127.0.0.1:${port}`,
    fechar: () =>
      new Promise((resolver) => {
        servidor.closeAllConnections();
        servidor.close(resolver);
      }),
  };
}

function autenticacaoFalsa(idUsuario = 1) {
  return (req, res, next) => {
    req.usuario = { id_usuario: idUsuario };
    next();
  };
}

async function enviarExtrato(
  api,
  {
    conta = 1,
    nome = "extrato.ofx",
    corpo,
    cabecalhos = {},
    semConta = false,
  } = {},
) {
  const parametros = new URLSearchParams();

  if (!semConta) {
    parametros.set("id_conta", String(conta));
  }

  if (nome !== null) {
    parametros.set("nome_arquivo", nome);
  }

  const consulta = parametros.toString();
  const url = `${api.url}/api/importacao/extrato${consulta ? `?${consulta}` : ""}`;

  const resposta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      ...cabecalhos,
    },
    body: corpo,
  });

  let dados = null;

  try {
    dados = await resposta.json();
  } catch (erro) {
    dados = null;
  }

  return { resposta, dados };
}

test("importa OFX para uma conta ativa e grava os lançamentos com hash", async () => {
  const { pool, estado } = criarBancoFalso();
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });

    assert.equal(resposta.status, 200);
    assert.equal(resposta.headers.get("cache-control"), "no-store");
    assert.equal(dados.formato, "ofx");
    assert.equal(dados.importados, 2);
    assert.equal(dados.duplicados, 0);
    assert.equal(dados.ignorados, 1);
    assert.equal(dados.total, 3);
    assert.match(dados.mensagem, /2 movimentações importadas/);
    assert.match(dados.mensagem, /1 linha foi ignorada/);

    assert.equal(estado.conexoes, 1);
    assert.equal(estado.transacoes, 1);
    assert.equal(estado.commits, 1);
    assert.equal(estado.rollbacks, 0);
    assert.equal(estado.liberacoes, 1);
    assert.deepEqual(estado.contaConsultas, [[1, 1]]);
    assert.equal(estado.inseridos.length, 2);

    const [primeiro, segundo] = estado.inseridos;
    assert.equal(primeiro.parametros[0], 1);
    assert.equal(primeiro.parametros[1], 1);
    assert.equal(primeiro.parametros[2], "despesa");
    assert.equal(primeiro.parametros[3], "Padaria");
    assert.equal(primeiro.parametros[4], "120.50");
    assert.equal(primeiro.parametros[5], "2026-12-05");
    assert.equal(primeiro.parametros[6], "2026-12-05");
    assert.equal(primeiro.parametros[7], "Importado do extrato OFX.");
    assert.match(primeiro.parametros[8], /^[a-f0-9]{64}$/);
    assert.match(primeiro.sql, /status, observacao, hash_importacao/);
    assert.match(primeiro.sql, /'pago'/);

    assert.equal(segundo.parametros[2], "receita");
    assert.equal(segundo.parametros[3], "Salário");
    assert.equal(segundo.parametros[4], "2500.00");
    assert.notEqual(primeiro.parametros[8], segundo.parametros[8]);
  } finally {
    await api.fechar();
  }
});

test("reimportar o mesmo extrato não duplica lançamentos", async () => {
  const { pool, estado } = criarBancoFalso();
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });

  try {
    const corpo = Buffer.from(OFX_VALIDO, "utf8");
    const primeira = await enviarExtrato(api, { corpo });
    const segunda = await enviarExtrato(api, { corpo });

    assert.equal(primeira.resposta.status, 200);
    assert.equal(primeira.dados.importados, 2);

    assert.equal(segunda.resposta.status, 200);
    assert.equal(segunda.dados.importados, 0);
    assert.equal(segunda.dados.duplicados, 2);
    assert.equal(segunda.dados.ignorados, 1);
    assert.equal(
      segunda.dados.mensagem,
      "Essas movimentações já estavam no seu histórico. Nada novo foi importado. 1 linha foi ignorada por não ter data ou valor válidos.",
    );

    assert.equal(estado.inseridos.length, 2);
    assert.equal(estado.commits, 2);
    assert.equal(estado.rollbacks, 0);
    assert.equal(estado.liberacoes, 2);
  } finally {
    await api.fechar();
  }
});

test("importa CSV e identifica o formato na observação", async () => {
  const { pool, estado } = criarBancoFalso({
    contasAtivas: [{ id_conta: 1, id_usuario: 7 }],
  });
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(7),
  });

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      conta: 1,
      nome: "extrato.csv",
      corpo: Buffer.from(CSV_VALIDO, "utf8"),
    });

    assert.equal(resposta.status, 200);
    assert.equal(dados.formato, "csv");
    assert.equal(dados.importados, 2);
    assert.equal(dados.duplicados, 0);
    assert.equal(dados.ignorados, 0);
    assert.deepEqual(estado.contaConsultas, [[1, 7]]);
    assert.equal(estado.inseridos[0].parametros[0], 7);
    assert.equal(estado.inseridos[0].parametros[4], "1234.56");
    assert.equal(estado.inseridos[0].parametros[7], "Importado do extrato CSV.");
    assert.equal(estado.inseridos[1].parametros[2], "receita");
  } finally {
    await api.fechar();
  }
});

test("rejeita conta inativa ou de outro usuário sem gravar nada", async () => {
  const { pool, estado } = criarBancoFalso({
    contasAtivas: [{ id_conta: 2, id_usuario: 1 }],
  });
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      conta: 1,
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });

    assert.equal(resposta.status, 400);
    assert.equal(dados.erro, "Selecione uma conta ativa válida.");
    assert.equal(dados.codigo, "CONTA_INVALIDA");
    assert.equal(estado.inseridos.length, 0);
    assert.equal(estado.commits, 0);
    assert.equal(estado.rollbacks, 1);
    assert.equal(estado.liberacoes, 1);
  } finally {
    await api.fechar();
  }
});

test("valida conta, tipo de arquivo e corpo ausente antes de acessar o banco", async () => {
  const { pool, estado } = criarBancoFalso();
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });

  try {
    const semConta = await enviarExtrato(api, {
      semConta: true,
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });
    assert.equal(semConta.resposta.status, 400);
    assert.equal(semConta.dados.codigo, "CONTA_INVALIDA");

    const contaInvalida = await enviarExtrato(api, {
      conta: "abc",
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });
    assert.equal(contaInvalida.resposta.status, 400);
    assert.equal(contaInvalida.dados.codigo, "CONTA_INVALIDA");

    const tipoInvalido = await enviarExtrato(api, {
      nome: "extrato.pdf",
      corpo: Buffer.from("%PDF-1.7", "utf8"),
    });
    assert.equal(tipoInvalido.resposta.status, 400);
    assert.equal(tipoInvalido.dados.erro, "Envie um arquivo OFX ou CSV.");
    assert.equal(tipoInvalido.dados.codigo, "TIPO_NAO_PERMITIDO");

    const semArquivo = await enviarExtrato(api, { corpo: undefined });
    assert.equal(semArquivo.resposta.status, 400);
    assert.equal(semArquivo.dados.erro, "Envie o arquivo do extrato para importar.");
    assert.equal(semArquivo.dados.codigo, "ARQUIVO_AUSENTE");

    const arquivoVazio = await enviarExtrato(api, {
      corpo: Buffer.alloc(0),
    });
    assert.equal(arquivoVazio.resposta.status, 400);
    assert.equal(arquivoVazio.dados.codigo, "ARQUIVO_AUSENTE");

    assert.equal(estado.conexoes, 0);
  } finally {
    await api.fechar();
  }
});

test("devolve 400 com mensagem amigável para conteúdo inválido", async () => {
  const { pool, estado } = criarBancoFalso();
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });

  try {
    const ofxInvalido = await enviarExtrato(api, {
      nome: "extrato.ofx",
      corpo: Buffer.from("isso não é um extrato", "utf8"),
    });
    assert.equal(ofxInvalido.resposta.status, 400);
    assert.equal(ofxInvalido.dados.codigo, "OFX_SEM_MOVIMENTACOES");
    assert.equal(
      ofxInvalido.dados.erro,
      "Não encontrei movimentações no arquivo OFX.",
    );

    const csvInvalido = await enviarExtrato(api, {
      nome: "extrato.csv",
      corpo: Buffer.from("a,b\nc,d", "utf8"),
    });
    assert.equal(csvInvalido.resposta.status, 400);
    assert.equal(csvInvalido.dados.codigo, "CSV_COLUNAS_NAO_IDENTIFICADAS");

    assert.equal(estado.conexoes, 0);
    assert.equal(estado.inseridos.length, 0);
  } finally {
    await api.fechar();
  }
});

test("rejeita arquivo acima de 2 MB com 413", async () => {
  const { pool, estado } = criarBancoFalso();
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      corpo: Buffer.alloc(LIMITE_BYTES + 10, 0x61),
    });

    assert.equal(resposta.status, 413);
    assert.equal(dados.erro, "O arquivo passa do limite de 2 MB.");
    assert.equal(dados.codigo, "ARQUIVO_MUITO_GRANDE");
    assert.equal(estado.conexoes, 0);
  } finally {
    await api.fechar();
  }
});

test("faz rollback e responde 500 sem vazar detalhes quando o banco falha", async () => {
  const { pool, estado } = criarBancoFalso({ falharInsertEm: 2 });
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });
  const consoleErrorOriginal = console.error;
  console.error = () => {};

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });

    assert.equal(resposta.status, 500);
    assert.equal(dados.erro, "Não consegui importar o extrato agora. Tente novamente.");
    assert.equal(JSON.stringify(dados).includes("falha simulada"), false);
    assert.equal(estado.commits, 0);
    assert.equal(estado.rollbacks, 1);
    assert.equal(estado.liberacoes, 1);
  } finally {
    console.error = consoleErrorOriginal;
    await api.fechar();
  }
});

test("responde 500 amigável se não conseguir conexão com o banco", async () => {
  const { pool, estado } = criarBancoFalso({ falharConexao: true });
  const api = await iniciarApi({
    poolBanco: pool,
    autenticacao: autenticacaoFalsa(1),
  });
  const consoleErrorOriginal = console.error;
  console.error = () => {};

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });

    assert.equal(resposta.status, 500);
    assert.equal(dados.erro, "Não consegui importar o extrato agora. Tente novamente.");
    assert.equal(estado.liberacoes, 0);
  } finally {
    console.error = consoleErrorOriginal;
    await api.fechar();
  }
});

test("exige sessão válida na rota de importação", async () => {
  const { pool, estado } = criarBancoFalso();
  const api = await iniciarApi({ poolBanco: pool });

  try {
    const { resposta, dados } = await enviarExtrato(api, {
      corpo: Buffer.from(OFX_VALIDO, "utf8"),
    });

    assert.equal(resposta.status, 401);
    assert.equal(dados.erro, "Faça login para continuar.");
    assert.equal(estado.conexoes, 0);
  } finally {
    await api.fechar();
  }
});
