const test = require("node:test");
const assert = require("node:assert/strict");

const {
  importarDadosPluggy,
  mapearTipoConta,
  calcularMesFatura,
  extrairUltimosQuatro,
} = require("../backend/services/pluggy-importacao");

const CONTA_BANCO_ID = "22222222-2222-4222-8222-222222222222";
const CONTA_CARTAO_ID = "33333333-3333-4333-8333-333333333333";
const TX1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const TX2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const TX3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const TX4 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const TX5 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
const TX6 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const TX7 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const TX8 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";

function criarConexaoFalsa() {
  const estado = {
    contas: [],
    cartoes: [],
    lancamentos: [],
    compras_cartao: [],
    faturas: [],
    parcelas_cartao: [],
    sequencia: {
      contas: 0,
      cartoes: 0,
      lancamentos: 0,
      compras_cartao: 0,
      faturas: 0,
      parcelas_cartao: 0,
    },
  };
  const chamadas = [];

  function proximoId(tabela) {
    estado.sequencia[tabela] += 1;
    return estado.sequencia[tabela];
  }

  const conexao = {
    estado,
    chamadas,
    async execute(sql, parametros = []) {
      chamadas.push({ sql: sql.replace(/\s+/g, " ").trim(), parametros });
      const q = sql.replace(/\s+/g, " ").trim().toLowerCase();
      const p = parametros;

      if (q.startsWith("select id_conta from contas")) {
        return [
          estado.contas
            .filter(
              (c) => c.id_usuario === p[0] && c.id_pluggy_conta === p[1],
            )
            .map((c) => ({ id_conta: c.id_conta })),
          [],
        ];
      }

      if (q.startsWith("insert into contas")) {
        const registro = {
          id_conta: proximoId("contas"),
          id_usuario: p[0],
          nome: p[1],
          tipo: p[2],
          instituicao: p[3],
          saldo_inicial: 0,
          id_pluggy_conta: p[4],
        };
        estado.contas.push(registro);
        return [{ insertId: registro.id_conta, affectedRows: 1 }, []];
      }

      if (q.startsWith("update contas set saldo_inicial")) {
        const conta = estado.contas.find(
          (c) => c.id_conta === p[1] && c.id_usuario === p[2],
        );

        if (conta) {
          conta.saldo_inicial = Number(p[0]);
        }

        return [{ affectedRows: conta ? 1 : 0 }, []];
      }

      if (q.startsWith("update contas set nome")) {
        const conta = estado.contas.find(
          (c) => c.id_conta === p[4] && c.id_usuario === p[5],
        );

        if (conta) {
          Object.assign(conta, {
            nome: p[0],
            tipo: p[1],
            instituicao: p[2],
            id_pluggy_conta: p[3],
          });
        }

        return [{ affectedRows: conta ? 1 : 0 }, []];
      }

      if (q.startsWith("select coalesce(sum(") && q.includes("as liquido")) {
        const liquido = estado.lancamentos
          .filter(
            (l) =>
              l.id_usuario === p[0] &&
              l.id_conta === p[1] &&
              l.status === "pago" &&
              l.id_pluggy_transacao,
          )
          .reduce(
            (soma, l) =>
              soma + (l.tipo === "receita" ? l.valor : -l.valor),
            0,
          );
        return [[{ liquido }], []];
      }

      if (q.startsWith("select id_lancamento from lancamentos")) {
        return [
          estado.lancamentos
            .filter(
              (l) =>
                l.id_usuario === p[0] && l.id_pluggy_transacao === p[1],
            )
            .map((l) => ({ id_lancamento: l.id_lancamento })),
          [],
        ];
      }

      if (q.startsWith("insert into lancamentos")) {
        const registro = {
          id_lancamento: proximoId("lancamentos"),
          id_usuario: p[0],
          id_conta: p[1],
          id_categoria: null,
          id_fonte_renda: null,
          tipo: p[2],
          descricao: p[3],
          valor: Number(p[4]),
          data_lancamento: p[5],
          data_pagamento: p[6],
          status: p[7],
          id_pluggy_transacao: p[8],
        };
        estado.lancamentos.push(registro);
        return [{ insertId: registro.id_lancamento, affectedRows: 1 }, []];
      }

      if (q.startsWith("update lancamentos set")) {
        const lancamento = estado.lancamentos.find(
          (l) => l.id_lancamento === p[7] && l.id_usuario === p[8],
        );

        if (lancamento) {
          Object.assign(lancamento, {
            id_conta: p[0],
            tipo: p[1],
            descricao: p[2],
            valor: Number(p[3]),
            data_lancamento: p[4],
            data_pagamento: p[5],
            status: p[6],
          });
        }

        return [{ affectedRows: lancamento ? 1 : 0 }, []];
      }

      if (q.startsWith("select id_cartao from cartoes")) {
        return [
          estado.cartoes
            .filter(
              (c) => c.id_usuario === p[0] && c.id_pluggy_conta === p[1],
            )
            .map((c) => ({ id_cartao: c.id_cartao })),
          [],
        ];
      }

      if (q.startsWith("insert into cartoes")) {
        const registro = {
          id_cartao: proximoId("cartoes"),
          id_usuario: p[0],
          nome: p[1],
          banco_emissor: p[2],
          bandeira: p[3],
          ultimos_quatro_digitos: p[4],
          limite: Number(p[5]),
          dia_fechamento: p[6],
          dia_vencimento: p[7],
          id_pluggy_conta: p[8],
        };
        estado.cartoes.push(registro);
        return [{ insertId: registro.id_cartao, affectedRows: 1 }, []];
      }

      if (q.startsWith("update cartoes set")) {
        const cartao = estado.cartoes.find(
          (c) => c.id_cartao === p[8] && c.id_usuario === p[9],
        );

        if (cartao) {
          Object.assign(cartao, {
            nome: p[0],
            banco_emissor: p[1],
            bandeira: p[2],
            ultimos_quatro_digitos: p[3],
            limite: Number(p[4]),
            dia_fechamento: p[5],
            dia_vencimento: p[6],
            id_pluggy_conta: p[7],
          });
        }

        return [{ affectedRows: cartao ? 1 : 0 }, []];
      }

      if (q.startsWith("select id_compra from compras_cartao")) {
        return [
          estado.compras_cartao
            .filter(
              (c) => c.id_usuario === p[0] && c.id_pluggy_transacao === p[1],
            )
            .map((c) => ({ id_compra: c.id_compra })),
          [],
        ];
      }

      if (q.startsWith("insert into compras_cartao")) {
        const registro = {
          id_compra: proximoId("compras_cartao"),
          id_usuario: p[0],
          id_cartao: p[1],
          id_categoria: null,
          descricao: p[2],
          valor_total: Number(p[3]),
          quantidade_parcelas: 1,
          data_compra: p[4],
          id_pluggy_transacao: p[5],
        };
        estado.compras_cartao.push(registro);
        return [{ insertId: registro.id_compra, affectedRows: 1 }, []];
      }

      if (q.startsWith("update compras_cartao set")) {
        const compra = estado.compras_cartao.find(
          (c) => c.id_compra === p[4] && c.id_usuario === p[5],
        );

        if (compra) {
          Object.assign(compra, {
            id_cartao: p[0],
            descricao: p[1],
            valor_total: Number(p[2]),
            data_compra: p[3],
          });
        }

        return [{ affectedRows: compra ? 1 : 0 }, []];
      }

      if (q.startsWith("insert ignore into faturas")) {
        const existente = estado.faturas.find(
          (f) =>
            f.id_cartao === p[1] &&
            f.id_usuario === p[0] &&
            f.mes_referencia === p[2],
        );

        if (existente) {
          return [{ affectedRows: 0 }, []];
        }

        estado.faturas.push({
          id_fatura: proximoId("faturas"),
          id_usuario: p[0],
          id_cartao: p[1],
          mes_referencia: p[2],
          data_fechamento: p[3],
          data_vencimento: p[4],
          status: "aberta",
        });
        return [{ affectedRows: 1 }, []];
      }

      if (q.startsWith("select id_fatura from faturas")) {
        return [
          estado.faturas
            .filter(
              (f) =>
                f.id_cartao === p[0] &&
                f.id_usuario === p[1] &&
                f.mes_referencia === p[2],
            )
            .map((f) => ({ id_fatura: f.id_fatura })),
          [],
        ];
      }

      if (q.startsWith("select id_parcela from parcelas_cartao")) {
        return [
          estado.parcelas_cartao
            .filter(
              (pc) =>
                pc.id_compra === p[0] &&
                pc.id_usuario === p[1] &&
                pc.numero_parcela === 1,
            )
            .map((pc) => ({ id_parcela: pc.id_parcela })),
          [],
        ];
      }

      if (q.startsWith("insert into parcelas_cartao")) {
        const registro = {
          id_parcela: proximoId("parcelas_cartao"),
          id_usuario: p[0],
          id_compra: p[1],
          id_fatura: p[2],
          numero_parcela: 1,
          valor: Number(p[3]),
          status: "pendente",
        };
        estado.parcelas_cartao.push(registro);
        return [{ insertId: registro.id_parcela, affectedRows: 1 }, []];
      }

      if (q.startsWith("update parcelas_cartao set")) {
        const parcela = estado.parcelas_cartao.find(
          (pc) => pc.id_parcela === p[2] && pc.id_usuario === p[3],
        );

        if (parcela) {
          Object.assign(parcela, {
            id_fatura: p[0],
            valor: Number(p[1]),
          });
        }

        return [{ affectedRows: parcela ? 1 : 0 }, []];
      }

      throw new Error(`SQL não suportado pelo banco falso: ${q}`);
    },
  };

  return conexao;
}

function criarDadosImportacao() {
  return {
    contas: [
      {
        conta: {
          id: CONTA_BANCO_ID,
          itemId: "11111111-1111-4111-8111-111111111111",
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          name: "Conta Corrente",
          marketingName: "Conta Principal",
          number: "12345-6",
          balance: 1500.5,
          currencyCode: "BRL",
        },
        transacoes: [
          {
            id: TX1,
            amount: -10.25,
            description: "Padaria",
            date: "2026-12-20T10:00:00.000Z",
            status: "POSTED",
          },
          {
            id: TX2,
            amount: 200,
            description: "Pix recebido",
            date: "2026-12-21T08:30:00.000Z",
            status: "POSTED",
          },
          {
            id: TX3,
            amount: -30,
            description: "Mercado",
            date: "2026-12-22",
            status: "PENDING",
          },
          {
            id: TX4,
            amount: 0,
            description: "Ruído",
            date: "2026-12-22",
            status: "POSTED",
          },
          {
            id: TX5,
            amount: -5,
            description: "Data inválida",
            date: "data-quebrada",
            status: "POSTED",
          },
        ],
      },
      {
        conta: {
          id: CONTA_CARTAO_ID,
          itemId: "11111111-1111-4111-8111-111111111111",
          type: "CREDIT",
          subtype: "CREDIT_CARD",
          name: "Cartão Principal",
          number: "**** **** **** 4321",
          balance: 320.4,
          currencyCode: "BRL",
          creditData: {
            creditLimit: 5000,
            availableCreditLimit: 4679.6,
            brand: "VISA",
            balanceCloseDate: "2026-12-10T00:00:00.000Z",
            balanceDueDate: "2026-12-20T00:00:00.000Z",
          },
        },
        transacoes: [
          {
            id: TX6,
            amount: -120.5,
            description: "Supermercado",
            date: "2026-12-05T12:00:00.000Z",
            status: "POSTED",
            creditCardMetadata: {
              installmentNumber: 1,
              totalInstallments: 1,
              cardNumber: "4321",
            },
          },
          {
            id: TX7,
            amount: -80,
            description: "Loja",
            date: "2026-12-15T09:00:00.000Z",
            status: "POSTED",
            creditCardMetadata: {
              installmentNumber: 2,
              totalInstallments: 3,
            },
          },
          {
            id: TX8,
            amount: 320.4,
            description: "Pagamento recebido",
            date: "2026-12-18T09:00:00.000Z",
            status: "POSTED",
          },
        ],
      },
    ],
  };
}

test("importa contas, cartões, lançamentos, compras, faturas e parcelas", async () => {
  const conexao = criarConexaoFalsa();

  const resultado = await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: criarDadosImportacao(),
    nomeInstituicao: "Banco Exemplo",
  });

  assert.deepEqual(resultado, {
    contasImportadas: 1,
    contasCriadas: 1,
    cartoesImportados: 1,
    cartoesCriados: 1,
    lancamentosImportados: 3,
    lancamentosCriados: 3,
    comprasImportadas: 2,
    comprasCriadas: 2,
    ignorados: 3,
  });

  const { estado } = conexao;
  assert.equal(estado.contas.length, 1);
  assert.deepEqual(
    {
      nome: estado.contas[0].nome,
      tipo: estado.contas[0].tipo,
      instituicao: estado.contas[0].instituicao,
      saldo_inicial: estado.contas[0].saldo_inicial,
      id_pluggy_conta: estado.contas[0].id_pluggy_conta,
    },
    {
      nome: "Conta Principal",
      tipo: "corrente",
      instituicao: "Banco Exemplo",
      saldo_inicial: 1310.75,
      id_pluggy_conta: CONTA_BANCO_ID,
    },
  );

  // 3 lançamentos importados: 2 pagos (200 - 10.25) e 1 pendente.
  assert.equal(estado.lancamentos.length, 3);
  const pagos = estado.lancamentos.filter((l) => l.status === "pago");
  assert.equal(pagos.length, 2);

  const padaria = estado.lancamentos.find((l) => l.id_pluggy_transacao === TX1);
  assert.equal(padaria.tipo, "despesa");
  assert.equal(padaria.valor, 10.25);
  assert.equal(padaria.data_lancamento, "2026-12-20");
  assert.equal(padaria.data_pagamento, "2026-12-20");

  const mercado = estado.lancamentos.find((l) => l.id_pluggy_transacao === TX3);
  assert.equal(mercado.tipo, "despesa");
  assert.equal(mercado.valor, 30);
  assert.equal(mercado.status, "pendente");
  assert.equal(mercado.data_pagamento, null);

  // saldo_atual local = saldo_inicial + receitas pagas - despesas pagas.
  const saldoAtual =
    estado.contas[0].saldo_inicial +
    pagos.reduce(
      (soma, l) => soma + (l.tipo === "receita" ? l.valor : -l.valor),
      0,
    );
  assert.equal(saldoAtual, 1500.5);

  assert.equal(estado.cartoes.length, 1);
  assert.deepEqual(
    {
      nome: estado.cartoes[0].nome,
      banco_emissor: estado.cartoes[0].banco_emissor,
      bandeira: estado.cartoes[0].bandeira,
      ultimos_quatro_digitos: estado.cartoes[0].ultimos_quatro_digitos,
      limite: estado.cartoes[0].limite,
      dia_fechamento: estado.cartoes[0].dia_fechamento,
      dia_vencimento: estado.cartoes[0].dia_vencimento,
      id_pluggy_conta: estado.cartoes[0].id_pluggy_conta,
    },
    {
      nome: "Cartão Principal",
      banco_emissor: "Banco Exemplo",
      bandeira: "VISA",
      ultimos_quatro_digitos: "4321",
      limite: 5000,
      dia_fechamento: 10,
      dia_vencimento: 20,
      id_pluggy_conta: CONTA_CARTAO_ID,
    },
  );

  // Pagamento recebido no cartão não vira compra.
  assert.equal(estado.compras_cartao.length, 2);
  assert.deepEqual(
    estado.compras_cartao.map((c) => ({
      descricao: c.descricao,
      valor_total: c.valor_total,
      quantidade_parcelas: c.quantidade_parcelas,
      data_compra: c.data_compra,
      id_pluggy_transacao: c.id_pluggy_transacao,
    })),
    [
      {
        descricao: "Supermercado",
        valor_total: 120.5,
        quantidade_parcelas: 1,
        data_compra: "2026-12-05",
        id_pluggy_transacao: TX6,
      },
      {
        descricao: "Loja (2/3)",
        valor_total: 80,
        quantidade_parcelas: 1,
        data_compra: "2026-12-15",
        id_pluggy_transacao: TX7,
      },
    ],
  );

  assert.deepEqual(
    estado.faturas.map((f) => ({
      mes_referencia: f.mes_referencia,
      data_fechamento: f.data_fechamento,
      data_vencimento: f.data_vencimento,
      status: f.status,
    })),
    [
      {
        mes_referencia: "2026-12-01",
        data_fechamento: "2026-12-10",
        data_vencimento: "2026-12-20",
        status: "aberta",
      },
      {
        mes_referencia: "2027-01-01",
        data_fechamento: "2027-01-10",
        data_vencimento: "2027-01-20",
        status: "aberta",
      },
    ],
  );

  assert.deepEqual(
    estado.parcelas_cartao.map((pc) => ({
      id_compra: pc.id_compra,
      id_fatura: pc.id_fatura,
      numero_parcela: pc.numero_parcela,
      valor: pc.valor,
      status: pc.status,
    })),
    [
      { id_compra: 1, id_fatura: 1, numero_parcela: 1, valor: 120.5, status: "pendente" },
      { id_compra: 2, id_fatura: 2, numero_parcela: 1, valor: 80, status: "pendente" },
    ],
  );
});

test("segunda sincronização atualiza sem duplicar contas, lançamentos, compras ou parcelas", async () => {
  const conexao = criarConexaoFalsa();

  await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: criarDadosImportacao(),
    nomeInstituicao: "Banco Exemplo",
  });

  const sincronizacoes = conexao.chamadas.length;

  const segunda = await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: criarDadosImportacao(),
    nomeInstituicao: "Banco Exemplo",
  });

  assert.deepEqual(segunda, {
    contasImportadas: 1,
    contasCriadas: 0,
    cartoesImportados: 1,
    cartoesCriados: 0,
    lancamentosImportados: 3,
    lancamentosCriados: 0,
    comprasImportadas: 2,
    comprasCriadas: 0,
    ignorados: 3,
  });

  const { estado } = conexao;
  assert.equal(estado.contas.length, 1);
  assert.equal(estado.contas[0].saldo_inicial, 1310.75);
  assert.equal(estado.cartoes.length, 1);
  assert.equal(estado.lancamentos.length, 3);
  assert.equal(estado.compras_cartao.length, 2);
  assert.equal(estado.faturas.length, 2);
  assert.equal(estado.parcelas_cartao.length, 2);
  assert.ok(conexao.chamadas.length > sincronizacoes);

  const updates = conexao.chamadas.slice(sincronizacoes);
  assert.ok(
    updates.some((c) => /^UPDATE lancamentos/i.test(c.sql)),
    "deve atualizar lançamentos existentes",
  );
  assert.ok(
    updates.some((c) => /^UPDATE parcelas_cartao/i.test(c.sql)),
    "deve atualizar a parcela existente",
  );
  assert.ok(
    !updates.some((c) => /^INSERT INTO lancamentos/i.test(c.sql)),
    "não deve inserir lançamentos duplicados",
  );
  assert.ok(
    !updates.some((c) => /^INSERT INTO parcelas_cartao/i.test(c.sql)),
    "não deve inserir parcelas duplicadas",
  );
});

test("recalcula saldo inicial quando uma transação pendente é confirmada e o saldo muda", async () => {
  const conexao = criarConexaoFalsa();
  const dados = criarDadosImportacao();

  await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: dados,
    nomeInstituicao: "Banco Exemplo",
  });

  const atualizado = criarDadosImportacao();
  atualizado.contas[0].conta.balance = 1470.5;
  atualizado.contas[0].transacoes[2] = {
    ...atualizado.contas[0].transacoes[2],
    status: "POSTED",
  };

  const resultado = await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: atualizado,
    nomeInstituicao: "Banco Exemplo",
  });

  assert.equal(resultado.lancamentosCriados, 0);
  assert.equal(resultado.lancamentosImportados, 3);

  const conta = conexao.estado.contas[0];
  const pagos = conexao.estado.lancamentos.filter(
    (l) => l.status === "pago",
  );

  assert.equal(pagos.length, 3);
  assert.equal(conta.saldo_inicial, 1310.75);

  const saldoAtual =
    conta.saldo_inicial +
    pagos.reduce(
      (soma, l) => soma + (l.tipo === "receita" ? l.valor : -l.valor),
      0,
    );
  assert.equal(saldoAtual, 1470.5);
});

test("saldo inicial nunca fica negativo quando o líquido importado supera o saldo", async () => {
  const conexao = criarConexaoFalsa();

  await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: {
      contas: [
        {
          conta: {
            id: CONTA_BANCO_ID,
            type: "BANK",
            subtype: "SAVINGS_ACCOUNT",
            name: "Poupança",
            balance: 100,
          },
          transacoes: [
            {
              id: TX2,
              amount: 500,
              description: "Depósito",
              date: "2026-12-01",
              status: "POSTED",
            },
          ],
        },
      ],
    },
    nomeInstituicao: "Banco Exemplo",
  });

  assert.equal(conexao.estado.contas[0].tipo, "poupanca");
  assert.equal(conexao.estado.contas[0].saldo_inicial, 0);
});

test("ignora entradas inválidas e completa padrões do cartão sem creditData", async () => {
  const conexao = criarConexaoFalsa();

  const resultado = await importarDadosPluggy({
    conexao,
    idUsuario: 42,
    dadosImportacao: {
      contas: [
        null,
        {
          conta: { id: "nao-e-uuid", type: "BANK" },
          transacoes: [{ id: TX1, amount: 10, date: "2026-12-01" }],
        },
        {
          conta: { id: CONTA_BANCO_ID, type: "OUTRO" },
          transacoes: [{ id: TX2, amount: 10, date: "2026-12-01" }],
        },
        {
          conta: {
            id: CONTA_CARTAO_ID,
            type: "CREDIT",
            subtype: "CREDIT_CARD",
            name: "Cartão Sem Dados",
          },
          transacoes: [],
        },
      ],
    },
    nomeInstituicao: null,
  });

  assert.equal(resultado.contasCriadas, 0);
  assert.equal(resultado.cartoesCriados, 1);
  assert.equal(resultado.ignorados, 5);
  assert.deepEqual(
    {
      nome: conexao.estado.cartoes[0].nome,
      banco_emissor: conexao.estado.cartoes[0].banco_emissor,
      bandeira: conexao.estado.cartoes[0].bandeira,
      ultimos_quatro_digitos:
        conexao.estado.cartoes[0].ultimos_quatro_digitos,
      limite: conexao.estado.cartoes[0].limite,
      dia_fechamento: conexao.estado.cartoes[0].dia_fechamento,
      dia_vencimento: conexao.estado.cartoes[0].dia_vencimento,
    },
    {
      nome: "Cartão Sem Dados",
      banco_emissor: null,
      bandeira: null,
      ultimos_quatro_digitos: null,
      limite: 0,
      dia_fechamento: 1,
      dia_vencimento: 1,
    },
  );
});

test("auxiliares mapeiam tipos, faturas e dígitos do cartão", () => {
  assert.equal(mapearTipoConta("CHECKING_ACCOUNT"), "corrente");
  assert.equal(mapearTipoConta("SAVINGS_ACCOUNT"), "poupanca");
  assert.equal(mapearTipoConta("CREDIT_CARD"), "outro");
  assert.equal(mapearTipoConta(undefined), "outro");

  assert.deepEqual(calcularMesFatura("2026-12-10", 10), { ano: 2026, mes: 12 });
  assert.deepEqual(calcularMesFatura("2026-12-11", 10), { ano: 2027, mes: 1 });
  assert.deepEqual(calcularMesFatura("2026-01-31", 30), { ano: 2026, mes: 2 });

  assert.equal(extrairUltimosQuatro("**** **** **** 4321"), "4321");
  assert.equal(extrairUltimosQuatro("40114687/1234"), "1234");
  assert.equal(extrairUltimosQuatro("123"), null);
  assert.equal(extrairUltimosQuatro(null), null);
});
