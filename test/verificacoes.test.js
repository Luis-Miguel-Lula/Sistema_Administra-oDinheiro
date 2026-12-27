const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");

function ler(arquivo) {
  return fs.readFileSync(path.join(raiz, arquivo), "utf8");
}

function listarArquivos(diretorio, extensao) {
  const resultados = [];

  for (const entrada of fs.readdirSync(path.join(raiz, diretorio), {
    withFileTypes: true,
  })) {
    const caminho = path.join(diretorio, entrada.name);

    if (entrada.isDirectory()) {
      resultados.push(...listarArquivos(caminho, extensao));
    } else if (entrada.name.endsWith(extensao)) {
      resultados.push(caminho);
    }
  }

  return resultados;
}

function obterTabelasDoSchema(sql) {
  const tabelas = new Map();

  for (const match of sql.matchAll(
    /CREATE TABLE\s+([a-z_][a-z0-9_]*)\s*\(([\s\S]*?)\n\);/gi,
  )) {
    tabelas.set(match[1].toLowerCase(), match[2].toLowerCase());
  }

  return tabelas;
}

test("database.sql define todas as tabelas referenciadas pelo backend", () => {
  const schema = obterTabelasDoSchema(ler("database.sql"));
  const arquivosBackend = listarArquivos("backend", ".js");
  const encontradas = new Set();

  for (const arquivo of arquivosBackend) {
    const conteudo = ler(arquivo);

    for (const match of conteudo.matchAll(
      /\b(?:FROM|INTO|UPDATE|JOIN)\s+([a-z_][a-z0-9_]*)/gi,
    )) {
      encontradas.add(match[1].toLowerCase());
    }
  }

  for (const tabela of encontradas) {
    assert.ok(
      schema.has(tabela),
      `Tabela "${tabela}" usada no backend não existe em database.sql`,
    );
  }
});

test("database.sql define as colunas e tabelas adicionadas após o schema inicial", () => {
  const schema = obterTabelasDoSchema(ler("database.sql"));

  const colunasObrigatorias = {
    cartoes: ["banco_emissor"],
    investimentos: [
      "modalidade_rendimento",
      "taxa_juros",
      "periodicidade_taxa",
      "percentual_indice",
      "taxa_referencia_anual",
      "data_vencimento",
    ],
    assinaturas: ["tentativas_falha", "ultimo_erro", "proxima_cobranca", "dia_cobranca"],
    tokens_recuperacao_senha: ["token_hash", "data_expiracao", "data_utilizacao"],
    cobrancas_assinaturas: ["id_assinatura", "id_compra", "data_cobranca"],
    metas_financeiras: ["valor_objetivo", "valor_atual", "status"],
    historico_metas: ["id_meta", "valor_adicionado", "data_contribuicao"],
    lancamentos: ["hash_importacao"],
  };

  for (const [tabela, colunas] of Object.entries(colunasObrigatorias)) {
    assert.ok(schema.has(tabela), `Falta a tabela ${tabela}`);

    for (const coluna of colunas) {
      assert.match(
        schema.get(tabela),
        new RegExp(`\\b${coluna}\\b`),
        `Falta a coluna ${tabela}.${coluna}`,
      );
    }
  }
});

test("frontend não redireciona para login.html inexistente", () => {
  for (const arquivo of listarArquivos("frontend", ".js")) {
    assert.ok(
      !ler(arquivo).includes("login.html"),
      `${arquivo} referencia login.html, que não existe`,
    );
  }

  assert.ok(fs.existsSync(path.join(raiz, "frontend", "index.html")));
});

test("validarJwtSecret rejeita placeholders e aceita chave forte", () => {
  const { validarJwtSecret } = require("../backend/config/seguranca");

  assert.equal(
    validarJwtSecret("COLOQUE_UMA_CHAVE_ALEATORIA_GRANDE_E_SECRETA"),
    false,
  );
  assert.equal(validarJwtSecret("curta"), false);
  assert.equal(validarJwtSecret("change_me_123456789012345678901234567890"), false);
  assert.equal(validarJwtSecret("a".repeat(96)), true);
});

test("limitador de requisições bloqueia após o limite configurado", () => {
  const { criarLimitador } = require("../backend/middleware/rate-limit");
  const limitador = criarLimitador({ max: 2, janelaMs: 60 * 1000 });

  function simularRequisicao() {
    const headers = {};
    const resposta = {
      statusCode: 200,
      body: null,
      setHeader(chave, valor) {
        headers[chave] = valor;
      },
      status(codigo) {
        this.statusCode = codigo;
        return this;
      },
      json(conteudo) {
        this.body = conteudo;
        return this;
      },
    };

    let proximoChamado = false;
    limitador({ ip: "127.0.0.1" }, resposta, () => {
      proximoChamado = true;
    });

    return { resposta, proximoChamado, headers };
  }

  assert.equal(simularRequisicao().proximoChamado, true);
  assert.equal(simularRequisicao().proximoChamado, true);

  const bloqueada = simularRequisicao();
  assert.equal(bloqueada.proximoChamado, false);
  assert.equal(bloqueada.resposta.statusCode, 429);
  assert.ok(bloqueada.headers["Retry-After"]);
});

test("tratamento global de erros responde JSON sem expor detalhes internos", () => {
  const { tratarErros } = require("../backend/middleware/tratamento-erros");

  function simularErro(erro) {
    const resposta = {
      statusCode: 200,
      body: null,
      status(codigo) {
        this.statusCode = codigo;
        return this;
      },
      json(conteudo) {
        this.body = conteudo;
        return this;
      },
    };

    tratarErros(erro, {}, resposta, () => {});

    return resposta;
  }

  const erroJson = new SyntaxError("Unexpected token");
  erroJson.status = 400;
  erroJson.body = "{invalido";

  const jsonInvalido = simularErro(erroJson);
  assert.equal(jsonInvalido.statusCode, 400);
  assert.equal(jsonInvalido.body.erro, "JSON inválido na requisição.");

  const erroOriginalConsole = console.error;
  console.error = () => {};

  try {
    const erroInterno = simularErro(new Error("detalhe sensível do banco"));
    assert.equal(erroInterno.statusCode, 500);
    assert.equal(erroInterno.body.erro, "Erro interno do servidor.");
  } finally {
    console.error = erroOriginalConsole;
  }
});
