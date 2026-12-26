/* =========================================================
   Leon — Integração com a API do Pluggy (lado servidor)
   - Troca PLUGGY_CLIENT_ID/PLUGGY_CLIENT_SECRET por apiKey em POST /auth
     (cache em memória até o exp do JWT, com deduplicação e retry em 401).
   - Gera Connect Token temporário em POST /connect_token.
   - Consulta item, contas paginadas e transações com cursor (/v2/transactions).
   - Nunca devolve apiKey nem credenciais ao frontend.
   ========================================================= */

"use strict";

const API_URL_PADRAO = "https://api.pluggy.ai";
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MARGEM_RENOVACAO_API_KEY_MS = 60 * 1000;
const VALIDADE_RESERVA_API_KEY_MS = 5 * 60 * 1000;
const TEMPO_LIMITE_REQUISICAO_MS = 15 * 1000;
const TEMPO_LIMITE_SINCRONIZACAO_MS = 40 * 1000;
const INTERVALO_SINCRONIZACAO_MS = 1500;
const LIMITE_PAGINAS_CONTAS = 50;
const LIMITE_PAGINAS_TRANSACOES = 200;
const TAMANHO_PAGINA_CONTAS = 500;

const MENSAGENS_EXECUCAO = Object.freeze({
  INVALID_CREDENTIALS:
    "Não conseguimos entrar na sua instituição. Confira seu usuário e senha e tente conectar de novo.",
  ACCOUNT_LOCKED:
    "Sua conta na instituição está bloqueada. Desbloqueie no aplicativo do banco e tente de novo.",
  ACCOUNT_CREDENTIALS_RESET:
    "Sua instituição pediu para redefinir suas credenciais. Faça isso no aplicativo do banco e tente de novo.",
  USER_NOT_SUPPORTED:
    "O Pluggy ainda não é compatível com esse tipo de conta nesta instituição.",
  USER_AUTHORIZATION_NOT_GRANTED:
    "A autorização de compartilhamento não foi concedida. Conecte novamente e autorize o acesso.",
  USER_AUTHORIZATION_REVOKED:
    "A autorização de compartilhamento foi removida. Conecte novamente para autorizar de novo.",
  USER_AUTHORIZATION_EXPIRED:
    "Sua autorização de acesso expirou. Conecte novamente para renovar.",
  USER_AUTHORIZATION_PENDING:
    "Falta autorizar o acesso no aplicativo ou site da sua instituição. Autorize e depois toque em “Verificar conexão”.",
  INVALID_CREDENTIALS_MFA:
    "O código de verificação não foi aceito ou expirou. Tente conectar novamente.",
  USER_INPUT_TIMEOUT:
    "O tempo para informar o código de verificação acabou. Tente conectar novamente.",
  SITE_NOT_AVAILABLE:
    "A instituição está indisponível no momento. Tente novamente em alguns minutos.",
  CONNECTION_ERROR:
    "Não consegui me comunicar com a instituição agora. Tente novamente em alguns minutos.",
  ALREADY_LOGGED_IN:
    "Sua instituição bloqueou o acesso porque já existe uma sessão aberta. Saia do aplicativo do banco e tente de novo.",
  ACCOUNT_NEEDS_ACTION:
    "Sua instituição pediu uma ação manual no site ou aplicativo dela antes de liberar a conexão.",
  RESOURCES_LIMIT_EXCEEDED:
    "Essa conexão tem contas demais para sincronizar automaticamente.",
});

const MENSAGEM_ERRO_GENERICA =
  "Não foi possível concluir a conexão. Tente novamente em instantes.";

class ErroPluggy extends Error {
  constructor(mensagem, opcoes = {}) {
    super(mensagem);
    this.name = "ErroPluggy";
    this.status = Number.isInteger(opcoes.status) ? opcoes.status : 502;
    this.codigo = opcoes.codigo || "PLUGGY_ERRO";
    this.statusOrigem = opcoes.statusOrigem ?? null;
  }
}

/**
 * @param {unknown} valor
 * @returns {boolean}
 */
function ehUuid(valor) {
  return typeof valor === "string" && UUID_REGEX.test(valor);
}

/**
 * Lê o `exp` (em milissegundos) de um JWT, sem validar assinatura.
 * @param {unknown} token
 * @returns {number | null}
 */
function lerExpiracaoJwt(token) {
  if (typeof token !== "string") {
    return null;
  }

  const partes = token.split(".");

  if (partes.length !== 3) {
    return null;
  }

  try {
    const conteudo = Buffer.from(partes[1], "base64url").toString("utf8");
    const dados = JSON.parse(conteudo);

    if (dados && Number.isFinite(dados.exp)) {
      return dados.exp * 1000;
    }
  } catch (erro) {
    return null;
  }

  return null;
}

/**
 * Converte o campo `next` de /v2/transactions em um caminho seguro dentro da
 * própria API do Pluggy. Nunca segue URL absoluta nem troca de host.
 * @param {unknown} proximo
 * @param {string} accountId
 * @returns {string | null}
 */
function montarCaminhoProximaPaginaTransacoes(proximo, accountId) {
  if (typeof proximo !== "string" || !proximo) {
    return null;
  }

  if (proximo.startsWith("?")) {
    if (!/^\?[A-Za-z0-9_%&=+\-.:]*$/.test(proximo)) {
      return null;
    }

    return `/v2/transactions${proximo}`;
  }

  if (/^[A-Za-z0-9_%\-+=.:]+$/.test(proximo)) {
    return `/v2/transactions?accountId=${encodeURIComponent(accountId)}&after=${encodeURIComponent(proximo)}`;
  }

  return null;
}

/**
 * Traduz status/executionStatus de um Item do Pluggy para a situação interna.
 * @param {any} item
 * @returns {{ situacao: string, mensagem?: string }}
 */
function classificarItem(item) {
  if (!item || typeof item !== "object") {
    return { situacao: "erro", mensagem: MENSAGEM_ERRO_GENERICA };
  }

  const status = typeof item.status === "string" ? item.status : "";
  const execucao =
    typeof item.executionStatus === "string" ? item.executionStatus : "";

  if (
    status === "UPDATED" &&
    (execucao === "" || execucao === "SUCCESS" || execucao === "PARTIAL_SUCCESS")
  ) {
    return { situacao: "pronto" };
  }

  if (
    status === "UPDATING" ||
    execucao === "CREATED" ||
    execucao.endsWith("_IN_PROGRESS")
  ) {
    return { situacao: "processando" };
  }

  if (status === "WAITING_USER_INPUT") {
    return {
      situacao: "aguardando_usuario",
      mensagem:
        "Sua instituição pediu uma confirmação extra, como um código de segurança. Conclua a etapa no Pluggy e tente de novo.",
    };
  }

  if (status === "WAITING_USER_ACTION") {
    return {
      situacao: "aguardando_usuario",
      mensagem:
        "Sua instituição pediu uma ação no site ou aplicativo dela para liberar o acesso. Conclua a etapa e tente de novo.",
    };
  }

  if (execucao === "USER_AUTHORIZATION_PENDING") {
    return {
      situacao: "aguardando_autorizacao",
      mensagem: MENSAGENS_EXECUCAO.USER_AUTHORIZATION_PENDING,
    };
  }

  if (status === "LOGIN_ERROR" || status === "OUTDATED") {
    return {
      situacao: "erro",
      mensagem: MENSAGENS_EXECUCAO[execucao] || MENSAGEM_ERRO_GENERICA,
    };
  }

  return { situacao: "erro", mensagem: MENSAGEM_ERRO_GENERICA };
}

function numeroOuZero(valor) {
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : 0;
}

function arredondarMoeda(valor) {
  return Math.round((numeroOuZero(valor) + Number.EPSILON) * 100) / 100;
}

function normalizarItem(item) {
  const connector =
    item && item.connector && typeof item.connector === "object"
      ? item.connector
      : {};

  return {
    id: typeof item.id === "string" ? item.id : "",
    status: typeof item.status === "string" ? item.status : "",
    executionStatus:
      typeof item.executionStatus === "string" ? item.executionStatus : "",
    connector: {
      id: Number.isFinite(Number(connector.id)) ? Number(connector.id) : null,
      nome:
        typeof connector.name === "string" && connector.name.trim()
          ? connector.name.trim()
          : "Instituição",
    },
  };
}

function normalizarConta(conta, transacoes) {
  const ehCartao = conta.type === "CREDIT";
  const credito =
    conta.creditData && typeof conta.creditData === "object"
      ? conta.creditData
      : {};

  const nomeMarketing =
    typeof conta.marketingName === "string" ? conta.marketingName.trim() : "";
  const nomeConta =
    typeof conta.name === "string" ? conta.name.trim() : "";

  return {
    id: String(conta.id),
    tipo: ehCartao ? "CARTAO" : "BANCO",
    subtipo: typeof conta.subtype === "string" ? conta.subtype : null,
    nome:
      nomeMarketing ||
      nomeConta ||
      (ehCartao ? "Cartão sem nome" : "Conta sem nome"),
    moeda: typeof conta.currencyCode === "string" ? conta.currencyCode : "BRL",
    saldo: arredondarMoeda(conta.balance),
    limite:
      ehCartao &&
      credito.creditLimit !== undefined &&
      credito.creditLimit !== null
        ? arredondarMoeda(credito.creditLimit)
        : null,
    limiteDisponivel:
      ehCartao &&
      credito.availableCreditLimit !== undefined &&
      credito.availableCreditLimit !== null
        ? arredondarMoeda(credito.availableCreditLimit)
        : null,
    quantidadeTransacoes: transacoes.length,
  };
}

function resumirContas(contas) {
  let quantidadeContas = 0;
  let quantidadeCartoes = 0;
  let quantidadeTransacoes = 0;

  for (const conta of contas) {
    if (conta.tipo === "CARTAO") {
      quantidadeCartoes += 1;
    } else {
      quantidadeContas += 1;
    }

    quantidadeTransacoes += conta.quantidadeTransacoes;
  }

  return { quantidadeContas, quantidadeCartoes, quantidadeTransacoes };
}

/**
 * Cria uma instância do serviço Pluggy com dependências injetáveis (para testes).
 * @param {{
 *   fetch?: Function,
 *   apiUrl?: string,
 *   clientId?: string,
 *   clientSecret?: string,
 *   agora?: () => number,
 *   aguardar?: (ms: number) => Promise<void>,
 *   timeoutMs?: number,
 *   timeoutSincronizacaoMs?: number,
 *   intervaloSincronizacaoMs?: number
 * }} [opcoes]
 */
function criarServicoPluggy(opcoes = {}) {
  const agora = opcoes.agora || (() => Date.now());
  const aguardar =
    opcoes.aguardar ||
    ((ms) =>
      new Promise((resolver) => {
        const temporizador = setTimeout(resolver, ms);
        if (temporizador && typeof temporizador.unref === "function") {
          temporizador.unref();
        }
      }));
  const tempoLimiteRequisicaoMs =
    Number.isFinite(opcoes.timeoutMs) && opcoes.timeoutMs > 0
      ? opcoes.timeoutMs
      : TEMPO_LIMITE_REQUISICAO_MS;
  const tempoLimiteSincronizacaoMs =
    Number.isFinite(opcoes.timeoutSincronizacaoMs) &&
    opcoes.timeoutSincronizacaoMs >= 0
      ? opcoes.timeoutSincronizacaoMs
      : TEMPO_LIMITE_SINCRONIZACAO_MS;
  const intervaloSincronizacaoMs =
    Number.isFinite(opcoes.intervaloSincronizacaoMs) &&
    opcoes.intervaloSincronizacaoMs >= 0
      ? opcoes.intervaloSincronizacaoMs
      : INTERVALO_SINCRONIZACAO_MS;

  let apiKeyEmCache = null;
  let promessaApiKey = null;

  function obterFetch() {
    return opcoes.fetch || globalThis.fetch;
  }

  function obterApiUrl() {
    const configurada = opcoes.apiUrl || process.env.PLUGGY_API_URL || API_URL_PADRAO;
    return String(configurada).replace(/\/+$/, "");
  }

  function obterCredenciais() {
    return {
      clientId:
        opcoes.clientId !== undefined
          ? opcoes.clientId
          : process.env.PLUGGY_CLIENT_ID,
      clientSecret:
        opcoes.clientSecret !== undefined
          ? opcoes.clientSecret
          : process.env.PLUGGY_CLIENT_SECRET,
    };
  }

  function invalidarApiKey(apiKeyUsada) {
    if (!apiKeyEmCache) {
      return;
    }

    if (!apiKeyUsada || apiKeyEmCache.valor === apiKeyUsada) {
      apiKeyEmCache = null;
    }
  }

  function solicitarNovaApiKey() {
    if (promessaApiKey) {
      return promessaApiKey;
    }

    const promessa = (async () => {
      const { clientId, clientSecret } = obterCredenciais();

      if (!clientId || !clientSecret) {
        throw new ErroPluggy(
          "A integração com o Pluggy ainda não está configurada no servidor.",
          { status: 503, codigo: "PLUGGY_NAO_CONFIGURADO" },
        );
      }

      const dados = await requisitar("/auth", {
        metodo: "POST",
        corpo: { clientId, clientSecret },
        autenticada: false,
      });

      if (!dados || typeof dados.apiKey !== "string" || !dados.apiKey) {
        throw new ErroPluggy(
          "O Pluggy devolveu uma credencial inválida.",
          { status: 502, codigo: "PLUGGY_RESPOSTA_INVALIDA" },
        );
      }

      const expiracao = lerExpiracaoJwt(dados.apiKey);
      const expiraEm =
        expiracao !== null ? expiracao : agora() + VALIDADE_RESERVA_API_KEY_MS;

      apiKeyEmCache = {
        valor: dados.apiKey,
        expiraEm: expiraEm - MARGEM_RENOVACAO_API_KEY_MS,
      };

      return apiKeyEmCache;
    })();

    promessaApiKey = promessa;
    promessa.then(
      () => {
        if (promessaApiKey === promessa) {
          promessaApiKey = null;
        }
      },
      () => {
        if (promessaApiKey === promessa) {
          promessaApiKey = null;
        }
      },
    );

    return promessa;
  }

  async function obterApiKey() {
    if (apiKeyEmCache && apiKeyEmCache.expiraEm > agora()) {
      return apiKeyEmCache.valor;
    }

    const registro = await solicitarNovaApiKey();
    return registro.valor;
  }

  async function requisitar(caminho, config = {}) {
    const {
      metodo = "GET",
      corpo,
      autenticada = true,
      tentarNovamente = true,
    } = config;
    const buscar = obterFetch();

    if (typeof buscar !== "function") {
      throw new ErroPluggy(
        "Não consegui falar com o Pluggy agora. Tente novamente em instantes.",
        { status: 502, codigo: "PLUGGY_INDISPONIVEL" },
      );
    }

    const apiKey = autenticada ? await obterApiKey() : null;
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), tempoLimiteRequisicaoMs);

    if (temporizador && typeof temporizador.unref === "function") {
      temporizador.unref();
    }

    const cabecalhos = { Accept: "application/json" };

    if (corpo !== undefined) {
      cabecalhos["Content-Type"] = "application/json";
    }

    if (apiKey) {
      cabecalhos["X-API-KEY"] = apiKey;
    }

    let resposta;

    try {
      resposta = await buscar(`${obterApiUrl()}${caminho}`, {
        method: metodo,
        headers: cabecalhos,
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
        signal: controlador.signal,
      });
    } catch (erro) {
      if (controlador.signal.aborted) {
        throw new ErroPluggy(
          "O Pluggy demorou para responder. Tente novamente em instantes.",
          { status: 504, codigo: "PLUGGY_TEMPO_ESGOTADO" },
        );
      }

      throw new ErroPluggy(
        "Não consegui falar com o Pluggy agora. Tente novamente em instantes.",
        { status: 502, codigo: "PLUGGY_INDISPONIVEL" },
      );
    } finally {
      clearTimeout(temporizador);
    }

    if (!resposta || typeof resposta.status !== "number") {
      throw new ErroPluggy(
        "O Pluggy devolveu uma resposta inválida.",
        { status: 502, codigo: "PLUGGY_RESPOSTA_INVALIDA" },
      );
    }

    if (resposta.status === 401 && autenticada && tentarNovamente) {
      invalidarApiKey(apiKey);
      return requisitar(caminho, {
        metodo,
        corpo,
        autenticada,
        tentarNovamente: false,
      });
    }

    let dados = null;

    try {
      dados = await resposta.json();
    } catch (erro) {
      dados = null;
    }

    if (!resposta.ok) {
      if (resposta.status === 401 || resposta.status === 403) {
        throw new ErroPluggy(
          autenticada
            ? "O Pluggy recusou nossas credenciais. Confira a configuração do servidor."
            : "Não consegui autenticar com o Pluggy. Confira as credenciais configuradas no servidor.",
          {
            status: 502,
            codigo: "PLUGGY_AUTH_FALHOU",
            statusOrigem: resposta.status,
          },
        );
      }

      if (resposta.status === 404) {
        throw new ErroPluggy("Não encontramos o recurso solicitado no Pluggy.", {
          status: 404,
          codigo: "PLUGGY_NAO_ENCONTRADO",
          statusOrigem: 404,
        });
      }

      if (resposta.status === 429) {
        throw new ErroPluggy(
          "O Pluggy está recebendo muitas solicitações agora. Tente novamente em instantes.",
          {
            status: 503,
            codigo: "PLUGGY_LIMITE_EXCEDIDO",
            statusOrigem: 429,
          },
        );
      }

      throw new ErroPluggy(
        "Não consegui concluir a operação no Pluggy agora. Tente novamente em instantes.",
        {
          status: 502,
          codigo: "PLUGGY_ERRO",
          statusOrigem: resposta.status,
        },
      );
    }

    return dados;
  }

  async function criarConnectToken(dadosToken = {}) {
    const {
      clientUserId,
      itemId,
      webhookUrl,
      oauthRedirectUri,
      avoidDuplicates = true,
      produtos,
    } = dadosToken;

    if (typeof clientUserId !== "string" || !clientUserId.trim()) {
      throw new ErroPluggy("Identificação do usuário inválida para a conexão.", {
        status: 400,
        codigo: "PLUGGY_CLIENT_USER_INVALIDO",
      });
    }

    const opcoesToken = {
      clientUserId: clientUserId.trim(),
      avoidDuplicates: Boolean(avoidDuplicates),
    };

    if (webhookUrl) {
      opcoesToken.webhookUrl = webhookUrl;
    }

    if (oauthRedirectUri) {
      opcoesToken.oauthRedirectUri = oauthRedirectUri;
    }

    if (Array.isArray(produtos) && produtos.length > 0) {
      opcoesToken.products = produtos;
    }

    const corpo = { options: opcoesToken };

    if (itemId !== undefined && itemId !== null) {
      if (!ehUuid(itemId)) {
        throw new ErroPluggy("Identificador de conexão inválido.", {
          status: 400,
          codigo: "PLUGGY_ITEM_INVALIDO",
        });
      }

      corpo.itemId = itemId;
    }

    const resposta = await requisitar("/connect_token", {
      metodo: "POST",
      corpo,
    });

    if (
      !resposta ||
      typeof resposta.accessToken !== "string" ||
      !resposta.accessToken
    ) {
      throw new ErroPluggy("O Pluggy não devolveu o token de conexão.", {
        status: 502,
        codigo: "PLUGGY_RESPOSTA_INVALIDA",
      });
    }

    return { accessToken: resposta.accessToken };
  }

  async function obterItem(itemId) {
    if (!ehUuid(itemId)) {
      throw new ErroPluggy("Identificador de conexão inválido.", {
        status: 400,
        codigo: "PLUGGY_ITEM_INVALIDO",
      });
    }

    try {
      const dados = await requisitar(`/items/${encodeURIComponent(itemId)}`);

      if (!dados || typeof dados !== "object") {
        throw new ErroPluggy("O Pluggy devolveu uma resposta inválida.", {
          status: 502,
          codigo: "PLUGGY_RESPOSTA_INVALIDA",
        });
      }

      return dados;
    } catch (erro) {
      if (erro instanceof ErroPluggy && erro.codigo === "PLUGGY_NAO_ENCONTRADO") {
        throw new ErroPluggy("Conexão não encontrada no Pluggy.", {
          status: 404,
          codigo: "PLUGGY_ITEM_NAO_ENCONTRADO",
        });
      }

      throw erro;
    }
  }

  async function listarContas(itemId) {
    if (!ehUuid(itemId)) {
      throw new ErroPluggy("Identificador de conexão inválido.", {
        status: 400,
        codigo: "PLUGGY_ITEM_INVALIDO",
      });
    }

    const contas = [];
    let pagina = 1;
    let totalPaginas = 1;

    do {
      const parametros = new URLSearchParams({
        itemId,
        pageSize: String(TAMANHO_PAGINA_CONTAS),
        page: String(pagina),
      });
      const dados = await requisitar(`/accounts?${parametros.toString()}`);

      if (!dados || !Array.isArray(dados.results)) {
        throw new ErroPluggy(
          "O Pluggy devolveu uma lista de contas inválida.",
          { status: 502, codigo: "PLUGGY_RESPOSTA_INVALIDA" },
        );
      }

      contas.push(...dados.results);

      const informado = Number(dados.totalPages);
      totalPaginas =
        Number.isFinite(informado) && informado > 0
          ? Math.min(Math.floor(informado), LIMITE_PAGINAS_CONTAS)
          : 1;

      if (dados.results.length === 0) {
        break;
      }

      pagina += 1;
    } while (pagina <= totalPaginas);

    return contas;
  }

  async function listarTransacoes(accountId) {
    if (typeof accountId !== "string" || !accountId.trim()) {
      throw new ErroPluggy("Identificador de conta inválido.", {
        status: 400,
        codigo: "PLUGGY_CONTA_INVALIDA",
      });
    }

    const transacoes = [];
    const caminhosVisitados = new Set();
    let caminho = `/v2/transactions?accountId=${encodeURIComponent(accountId)}`;
    let paginas = 0;

    do {
      caminhosVisitados.add(caminho);
      paginas += 1;

      const dados = await requisitar(caminho);

      if (!dados || !Array.isArray(dados.results)) {
        throw new ErroPluggy(
          "O Pluggy devolveu uma lista de transações inválida.",
          { status: 502, codigo: "PLUGGY_RESPOSTA_INVALIDA" },
        );
      }

      transacoes.push(...dados.results);

      const proximo = dados.next;

      if (proximo === null || proximo === undefined || proximo === "") {
        break;
      }

      const proximoCaminho = montarCaminhoProximaPaginaTransacoes(
        proximo,
        accountId,
      );

      if (!proximoCaminho || caminhosVisitados.has(proximoCaminho)) {
        throw new ErroPluggy(
          "O Pluggy devolveu uma paginação de transações inválida.",
          { status: 502, codigo: "PLUGGY_RESPOSTA_INVALIDA" },
        );
      }

      caminho = proximoCaminho;
    } while (paginas < LIMITE_PAGINAS_TRANSACOES);

    return transacoes;
  }

  async function aguardarSincronizacao(itemId, config = {}) {
    const { itemInicial = null, timeoutMs, intervaloMs } = config;
    const limiteMs =
      Number.isFinite(timeoutMs) && timeoutMs >= 0
        ? timeoutMs
        : tempoLimiteSincronizacaoMs;
    const intervalo =
      Number.isFinite(intervaloMs) && intervaloMs >= 0
        ? intervaloMs
        : intervaloSincronizacaoMs;

    const inicio = agora();
    let item = itemInicial || (await obterItem(itemId));
    let classificacao = classificarItem(item);

    while (
      classificacao.situacao === "processando" &&
      agora() - inicio < limiteMs
    ) {
      await aguardar(intervalo);
      item = await obterItem(itemId);
      classificacao = classificarItem(item);
    }

    if (classificacao.situacao === "processando") {
      return {
        situacao: "processando",
        mensagem:
          "A sincronização ainda está em andamento. Toque em “Verificar conexão” em instantes.",
        item,
      };
    }

    return { ...classificacao, item };
  }

  async function sincronizarItem(dadosSincronizacao = {}) {
    const {
      itemId,
      clientUserId,
      timeoutMs,
      intervaloMs,
      itemInicial = null,
    } = dadosSincronizacao;

    if (!ehUuid(itemId)) {
      throw new ErroPluggy("Identificador de conexão inválido.", {
        status: 400,
        codigo: "PLUGGY_ITEM_INVALIDO",
      });
    }

    let item = itemInicial || (await obterItem(itemId));

    if (String(item.clientUserId ?? "") !== String(clientUserId ?? "")) {
      throw new ErroPluggy("Essa conexão não pertence à sua conta.", {
        status: 403,
        codigo: "PLUGGY_ITEM_NAO_PERTENCE",
      });
    }

    const resultado = await aguardarSincronizacao(itemId, {
      itemInicial: item,
      timeoutMs,
      intervaloMs,
    });

    item = resultado.item;
    const itemNormalizado = normalizarItem(item);

    if (resultado.situacao !== "pronto") {
      return {
        situacao: resultado.situacao,
        mensagem: resultado.mensagem,
        item: itemNormalizado,
      };
    }

    const contasBrutas = await listarContas(itemId);
    const contasComTransacoes = await Promise.all(
      contasBrutas.map(async (conta) => {
        if (!conta || conta.id === undefined || conta.id === null) {
          throw new ErroPluggy(
            "O Pluggy devolveu uma conta sem identificador.",
            { status: 502, codigo: "PLUGGY_RESPOSTA_INVALIDA" },
          );
        }

        const transacoes = await listarTransacoes(String(conta.id));
        return { conta, transacoes };
      }),
    );
    const contas = contasComTransacoes.map(({ conta, transacoes }) =>
      normalizarConta(conta, transacoes),
    );

    return {
      situacao: "pronto",
      mensagem: "Conexão sincronizada com sucesso.",
      item: itemNormalizado,
      contas,
      resumo: resumirContas(contas),
      // Dados brutos usados apenas no servidor pela importação; a rota não os
      // devolve ao navegador.
      dadosImportacao: {
        contas: contasComTransacoes,
      },
    };
  }

  return {
    obterApiKey,
    criarConnectToken,
    obterItem,
    listarContas,
    listarTransacoes,
    aguardarSincronizacao,
    sincronizarItem,
  };
}

const servicoPadrao = criarServicoPluggy();

module.exports = Object.assign(servicoPadrao, {
  criarServicoPluggy,
  ErroPluggy,
  ehUuid,
  classificarItem,
  lerExpiracaoJwt,
  montarCaminhoProximaPaginaTransacoes,
  MENSAGENS_EXECUCAO,
  MENSAGEM_ERRO_GENERICA,
  API_URL_PADRAO,
});
