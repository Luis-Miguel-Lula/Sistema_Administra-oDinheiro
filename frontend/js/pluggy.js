/* =========================================================
   Leon — Conexão bancária pelo Pluggy Connect
   - Pede um Connect Token temporário ao backend (nunca vê apiKey).
   - Carrega o widget oficial do Pluggy sob demanda (CDN).
   - Ao conectar, captura o item.id em onSuccess e sincroniza no backend.
   - Expõe globalThis.MF.pluggy no navegador e module.exports no Node.
   ========================================================= */

(function (raiz, fabrica) {
  const api = fabrica(raiz);

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    raiz.MF = raiz.MF || {};
    raiz.MF.pluggy = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (raiz) {
  "use strict";

  const URL_SCRIPT_WIDGET =
    "https://cdn.pluggy.ai/pluggy-connect/v2.10.1/pluggy-connect.js";
  const TEMPO_LIMITE_CARREGAMENTO_MS = 15000;
  const URL_CONNECT_TOKEN = "/api/pluggy/connect-token";
  const URL_SINCRONIZAR = "/api/pluggy/sincronizar";

  const MENSAGEM_ERRO_GENERICA =
    "Não foi possível concluir a conexão. Tente novamente em instantes.";

  const MENSAGENS_EXECUCAO = {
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
  };

  function criarErroWidget(mensagem, codigo = "PLUGGY_WIDGET_INDISPONIVEL") {
    const erro = new Error(mensagem);
    erro.name = "ErroPluggyWidget";
    erro.mensagem = mensagem;
    erro.codigo = codigo;
    return erro;
  }

  function obterCodigoErro(erro) {
    if (!erro || typeof erro !== "object") {
      return "";
    }

    return (
      erro.code ||
      erro.codigo ||
      (erro.dados && (erro.dados.codigo || erro.dados.code)) ||
      ""
    );
  }

  /**
   * Traduz erros do widget/backend para uma mensagem amigável em pt-BR.
   * @param {any} erro
   * @returns {string}
   */
  function mensagemErroPluggy(erro) {
    if (!erro || typeof erro !== "object") {
      return MENSAGEM_ERRO_GENERICA;
    }

    const codigo = obterCodigoErro(erro);

    if (codigo === "CONNECT_EMBED_ORIGIN_NOT_ALLOWED") {
      return "A conexão segura não está liberada para este endereço. Confira os domínios autorizados no painel do Pluggy.";
    }

    if (codigo === "CONNECT_CONFIG_UNAVAILABLE") {
      return "Não consegui validar a conexão segura agora. Tente novamente em instantes.";
    }

    const item =
      erro.data && erro.data.item && typeof erro.data.item === "object"
        ? erro.data.item
        : null;
    const execucao =
      item && typeof item.executionStatus === "string"
        ? item.executionStatus
        : "";

    if (execucao && MENSAGENS_EXECUCAO[execucao]) {
      return MENSAGENS_EXECUCAO[execucao];
    }

    if (typeof erro.mensagem === "string" && erro.mensagem.trim()) {
      return erro.mensagem;
    }

    return MENSAGEM_ERRO_GENERICA;
  }

  /**
   * Monta a frase de resumo da sincronização (pt-BR, com plural).
   * @param {{ quantidadeContas?: number, quantidadeCartoes?: number, quantidadeTransacoes?: number }} [resumo]
   * @returns {string}
   */
  function descreverResumo(resumo = {}) {
    const contas = Math.max(0, Number(resumo.quantidadeContas) || 0);
    const cartoes = Math.max(0, Number(resumo.quantidadeCartoes) || 0);
    const transacoes = Math.max(0, Number(resumo.quantidadeTransacoes) || 0);
    const partes = [];

    if (contas > 0 || cartoes === 0) {
      partes.push(`${contas} ${contas === 1 ? "conta" : "contas"}`);
    }

    if (cartoes > 0) {
      partes.push(`${cartoes} ${cartoes === 1 ? "cartão" : "cartões"}`);
    }

    partes.push(
      `${transacoes} ${transacoes === 1 ? "movimentação" : "movimentações"}`,
    );

    if (partes.length === 1) {
      return `Encontrei ${partes[0]}.`;
    }

    return `Encontrei ${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}.`;
  }

  /**
   * @param {any} conta
   * @returns {string}
   */
  function rotuloConta(conta = {}) {
    const porSubtipo = {
      CHECKING_ACCOUNT: "Conta corrente",
      SAVINGS_ACCOUNT: "Conta poupança",
      CREDIT_CARD: "Cartão de crédito",
    };

    if (conta && conta.tipo === "CARTAO") {
      return porSubtipo[conta.subtipo] || "Cartão de crédito";
    }

    return porSubtipo[conta && conta.subtipo] || "Conta bancária";
  }

  function formatarMoedaPadrao(valor) {
    const numero = Number(valor);
    const seguro = Number.isFinite(numero) ? numero : 0;

    if (raiz.MF && typeof raiz.MF.moedaBRL === "function") {
      return raiz.MF.moedaBRL(seguro);
    }

    try {
      return seguro.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      });
    } catch (erro) {
      return `R$ ${seguro.toFixed(2)}`;
    }
  }

  const promessasPorJanela = new WeakMap();

  /**
   * Carrega o script oficial do Pluggy Connect sob demanda e devolve a classe
   * `PluggyConnect`. Reaproveita o carregamento em andamento na mesma janela.
   * @param {{ janela?: any, urlScript?: string, tempoLimiteMs?: number }} [opcoes]
   * @returns {Promise<any>}
   */
  function carregarWidget(opcoes = {}) {
    const janela = opcoes.janela || raiz;

    if (typeof janela.PluggyConnect === "function") {
      return Promise.resolve(janela.PluggyConnect);
    }

    if (promessasPorJanela.has(janela)) {
      return promessasPorJanela.get(janela);
    }

    const doc = janela.document || (raiz && raiz.document);

    if (!doc || typeof doc.createElement !== "function") {
      return Promise.reject(
        criarErroWidget(
          "Não consegui carregar a conexão segura neste navegador.",
        ),
      );
    }

    const tempoLimiteMs = Number.isFinite(opcoes.tempoLimiteMs)
      ? opcoes.tempoLimiteMs
      : TEMPO_LIMITE_CARREGAMENTO_MS;
    const urlScript = opcoes.urlScript || URL_SCRIPT_WIDGET;

    const promessa = new Promise((resolver, rejeitar) => {
      let finalizado = false;
      let temporizador = null;
      const script = doc.createElement("script");
      script.src = urlScript;
      script.async = true;

      if (typeof script.setAttribute === "function") {
        script.setAttribute("data-leon-pluggy", "true");
      }

      function removerScript() {
        if (script.parentNode && typeof script.parentNode.removeChild === "function") {
          script.parentNode.removeChild(script);
        }
      }

      function finalizar(erro) {
        if (finalizado) {
          return;
        }

        finalizado = true;

        if (temporizador) {
          const limpar = janela.clearTimeout || clearTimeout;
          if (typeof limpar === "function") {
            limpar(temporizador);
          }
          temporizador = null;
        }

        if (erro) {
          removerScript();
          rejeitar(erro);
          return;
        }

        if (typeof janela.PluggyConnect !== "function") {
          removerScript();
          rejeitar(
            criarErroWidget(
              "A conexão segura não carregou corretamente. Tente novamente.",
            ),
          );
          return;
        }

        resolver(janela.PluggyConnect);
      }

      script.onload = () => finalizar(null);
      script.onerror = () =>
        finalizar(
          criarErroWidget(
            "Não consegui carregar a conexão segura. Verifique sua internet e tente novamente.",
          ),
        );

      const destino = doc.head || doc.body || doc.documentElement;

      if (!destino || typeof destino.appendChild !== "function") {
        finalizar(
          criarErroWidget(
            "Não consegui carregar a conexão segura neste navegador.",
          ),
        );
        return;
      }

      destino.appendChild(script);

      const agendar = janela.setTimeout || setTimeout;

      if (tempoLimiteMs > 0 && typeof agendar === "function") {
        temporizador = agendar(() => {
          finalizar(
            criarErroWidget(
              "A conexão segura demorou para carregar. Verifique sua internet e tente novamente.",
            ),
          );
        }, tempoLimiteMs);

        if (temporizador && typeof temporizador.unref === "function") {
          temporizador.unref();
        }
      }
    });

    promessasPorJanela.set(janela, promessa);
    promessa.catch(() => {
      promessasPorJanela.delete(janela);
    });

    return promessa;
  }

  function requisicaoPadrao(caminho, config) {
    if (raiz.MF && typeof raiz.MF.requisicao === "function") {
      return raiz.MF.requisicao(caminho, config);
    }

    return Promise.reject(
      criarErroWidget(
        "Não consegui falar com o servidor agora. Recarregue a página e tente novamente.",
        "PLUGGY_SEM_CLIENTE_HTTP",
      ),
    );
  }

  /**
   * Cria o controlador da experiência de conexão (botão + região de status).
   * Todas as dependências são injetáveis para testes.
   * @param {any} [opcoes]
   */
  function criarControlador(opcoes = {}) {
    const janela = opcoes.janela || raiz;
    const doc =
      opcoes.documento || janela.document || (raiz && raiz.document) || null;
    const botao = opcoes.botao || null;
    const regiao = opcoes.regiao || null;
    const aoFinalizar =
      typeof opcoes.aoFinalizar === "function" ? opcoes.aoFinalizar : null;
    const aoStatus =
      typeof opcoes.aoStatus === "function" ? opcoes.aoStatus : null;
    const carregar =
      typeof opcoes.carregar === "function"
        ? opcoes.carregar
        : () => carregarWidget({ janela, urlScript });
    const formatarMoeda =
      typeof opcoes.formatarMoeda === "function"
        ? opcoes.formatarMoeda
        : formatarMoedaPadrao;
    const requisicao =
      typeof opcoes.requisicao === "function"
        ? opcoes.requisicao
        : requisicaoPadrao;
    const urlToken = opcoes.urlToken || URL_CONNECT_TOKEN;
    const urlSincronizar = opcoes.urlSincronizar || URL_SINCRONIZAR;
    const urlScript = opcoes.urlScript || URL_SCRIPT_WIDGET;

    let estado = { tipo: "ocioso" };
    let abrindo = false;
    let sincronizando = false;
    let sucessoRecebido = false;
    let widgetAtual = null;

    function atualizarBotao() {
      if (!botao) {
        return;
      }

      const ocupado = abrindo || sincronizando;
      botao.disabled = ocupado;

      if (ocupado) {
        botao.setAttribute("aria-busy", "true");
      } else {
        botao.removeAttribute("aria-busy");
      }
    }

    function criarBotaoAcao(rotulo, classe, aoClicar) {
      const elemento = doc.createElement("button");
      elemento.type = "button";
      elemento.className = classe || "btn btn-secundario";
      elemento.textContent = rotulo;
      elemento.addEventListener("click", aoClicar);
      return elemento;
    }

    function criarListaContas(contas) {
      const lista = doc.createElement("ul");
      lista.className = "pluggy-contas";

      for (const conta of contas) {
        const item = doc.createElement("li");
        item.className = "pluggy-conta";

        const identidade = doc.createElement("div");
        identidade.className = "pluggy-conta-identidade";

        const nome = doc.createElement("strong");
        nome.className = "pluggy-conta-nome";
        nome.textContent = conta.nome || "Conta sem nome";
        identidade.appendChild(nome);

        const tipo = doc.createElement("span");
        tipo.className = "pluggy-conta-tipo";
        tipo.textContent = rotuloConta(conta);
        identidade.appendChild(tipo);

        const detalhes = doc.createElement("div");
        detalhes.className = "pluggy-conta-detalhes";

        const saldo = doc.createElement("span");
        if (conta.tipo === "CARTAO") {
          saldo.textContent = `Fatura atual: ${formatarMoeda(conta.saldo)}`;
          detalhes.appendChild(saldo);

          if (conta.limite !== null && conta.limite !== undefined) {
            const limite = doc.createElement("span");
            const temDisponivel =
              conta.limiteDisponivel !== null &&
              conta.limiteDisponivel !== undefined;
            limite.textContent = temDisponivel
              ? `Limite: ${formatarMoeda(conta.limite)} (disponível: ${formatarMoeda(conta.limiteDisponivel)})`
              : `Limite: ${formatarMoeda(conta.limite)}`;
            detalhes.appendChild(limite);
          }
        } else {
          saldo.textContent = `Saldo: ${formatarMoeda(conta.saldo)}`;
          detalhes.appendChild(saldo);
        }

        const movimentacoes = doc.createElement("span");
        const quantidade = Math.max(
          0,
          Number(conta.quantidadeTransacoes) || 0,
        );
        movimentacoes.textContent = `${quantidade} ${
          quantidade === 1 ? "movimentação" : "movimentações"
        }`;
        detalhes.appendChild(movimentacoes);

        item.appendChild(identidade);
        item.appendChild(detalhes);
        lista.appendChild(item);
      }

      return lista;
    }

    function renderizar(novoEstado) {
      estado = novoEstado;

      if (!regiao || !doc) {
        return;
      }

      const painel = doc.createElement("div");
      painel.className = `pluggy-painel pluggy-painel-${novoEstado.tipo}`;

      const cabecalho = doc.createElement("div");
      cabecalho.className = "pluggy-cabecalho";

      if (novoEstado.tipo === "carregando") {
        const spinner = doc.createElement("span");
        spinner.className = "pluggy-spinner";
        spinner.setAttribute("aria-hidden", "true");
        cabecalho.appendChild(spinner);
      }

      const blocoTexto = doc.createElement("div");
      blocoTexto.className = "pluggy-cabecalho-texto";

      if (novoEstado.titulo) {
        const titulo = doc.createElement("h3");
        titulo.className = "pluggy-titulo";
        titulo.textContent = novoEstado.titulo;
        blocoTexto.appendChild(titulo);
      }

      if (novoEstado.texto) {
        const texto = doc.createElement("p");
        texto.className = "pluggy-texto";
        texto.textContent = novoEstado.texto;
        blocoTexto.appendChild(texto);
      }

      cabecalho.appendChild(blocoTexto);
      painel.appendChild(cabecalho);

      if (Array.isArray(novoEstado.contas) && novoEstado.contas.length > 0) {
        painel.appendChild(criarListaContas(novoEstado.contas));
      }

      if (Array.isArray(novoEstado.acoes) && novoEstado.acoes.length > 0) {
        const acoes = doc.createElement("div");
        acoes.className = "pluggy-acoes";

        for (const acao of novoEstado.acoes) {
          acoes.appendChild(
            criarBotaoAcao(
              acao.rotulo,
              acao.classe || "btn btn-secundario",
              acao.aoClicar,
            ),
          );
        }

        painel.appendChild(acoes);
      }

      regiao.hidden = false;
      regiao.replaceChildren(painel);
    }

    function acoesFechar() {
      return [
        {
          rotulo: "Fechar aviso",
          classe: "btn btn-secundario",
          aoClicar: limparRegiao,
        },
      ];
    }

    function limparRegiao() {
      estado = { tipo: "ocioso" };

      if (!regiao) {
        return;
      }

      if (typeof regiao.replaceChildren === "function") {
        regiao.replaceChildren();
      } else {
        regiao.textContent = "";
      }

      regiao.hidden = true;
    }

    function mostrarCarregando(titulo, texto) {
      renderizar({ tipo: "carregando", titulo, texto, acoes: [] });
    }

    function mostrarErro(mensagem, origem) {
      const codigo = obterCodigoErro(origem);
      const semRetentativa =
        codigo === "CONNECT_EMBED_ORIGIN_NOT_ALLOWED" ||
        codigo === "PLUGGY_NAO_CONFIGURADO" ||
        codigo === "PLUGGY_ITEM_NAO_PERTENCE";
      const acoes = [];

      if (!semRetentativa) {
        acoes.push({
          rotulo: "Tentar novamente",
          classe: "btn btn-primario",
          aoClicar: iniciarConexao,
        });
      }

      acoes.push(...acoesFechar());

      renderizar({
        tipo: "erro",
        titulo: "Não foi possível conectar agora",
        texto: mensagem,
        acoes,
      });
    }

    function mostrarPendente(itemId, situacao, mensagem) {
      const ehAutorizacao = situacao === "aguardando_autorizacao";
      const texto =
        mensagem ||
        (ehAutorizacao
          ? MENSAGENS_EXECUCAO.USER_AUTHORIZATION_PENDING
          : "A sincronização ainda está em andamento. Toque em “Verificar conexão” em instantes.");

      renderizar({
        tipo: "atencao",
        titulo: ehAutorizacao
          ? "Falta autorizar sua instituição"
          : "Sincronização em andamento",
        texto,
        acoes: [
          {
            rotulo: "Verificar conexão",
            classe: "btn btn-primario",
            aoClicar: () => {
              if (!abrindo && !sincronizando) {
                sincronizar(itemId);
              }
            },
          },
          ...acoesFechar(),
        ],
      });
    }

    function mostrarSucesso(resultado) {
      const resumo =
        resultado && resultado.resumo && typeof resultado.resumo === "object"
          ? resultado.resumo
          : {};
      const item =
        resultado && resultado.item && typeof resultado.item === "object"
          ? resultado.item
          : {};
      const nomeInstituicao =
        item.connector && typeof item.connector.nome === "string"
          ? item.connector.nome.trim()
          : "";
      const contas =
        resultado && Array.isArray(resultado.contas) ? resultado.contas : [];
      const importou =
        resultado &&
        resultado.importacao &&
        typeof resultado.importacao === "object";
      const avisoImportacao = importou
        ? " Tudo já foi importado para o seu Leon."
        : "";
      const titulo = nomeInstituicao
        ? `Conexão com ${nomeInstituicao} concluída`
        : "Conexão concluída";
      const texto =
        contas.length > 0
          ? `${descreverResumo(resumo)}${avisoImportacao} Confira o resumo abaixo.`
          : `${descreverResumo(resumo)}${avisoImportacao} A conexão foi sincronizada, mas ainda não há contas ou cartões para mostrar.`;

      renderizar({
        tipo: "sucesso",
        titulo,
        texto,
        contas,
        acoes: acoesFechar(),
      });
    }

    function mostrarAvisoFechado() {
      renderizar({
        tipo: "atencao",
        titulo: "Conexão não concluída",
        texto:
          "Você fechou a janela antes de terminar. Quando quiser, toque em “Conectar banco ou cartão” para tentar de novo.",
        acoes: acoesFechar(),
      });
    }

    async function sincronizar(itemId) {
      if (sincronizando) {
        return;
      }

      if (typeof itemId !== "string" || !itemId) {
        return;
      }

      sincronizando = true;
      atualizarBotao();
      mostrarCarregando(
        "Sincronizando sua conexão",
        "Buscando suas contas, cartões e movimentações no Pluggy. Isso pode levar alguns segundos.",
      );

      try {
        const resultado = await requisicao(urlSincronizar, {
          method: "POST",
          body: { itemId },
        });
        const situacao = resultado && resultado.situacao;

        if (situacao === "pronto") {
          mostrarSucesso(resultado);

          if (aoStatus) {
            try {
              aoStatus("Conexão concluída com sucesso!");
            } catch (erroStatus) {
              /* feedback opcional da página não deve quebrar o fluxo */
            }
          }

          if (aoFinalizar) {
            try {
              await aoFinalizar(resultado);
            } catch (erroFinalizar) {
              /* a página já trata os próprios erros de recarga */
            }
          }
        } else if (
          situacao === "processando" ||
          situacao === "aguardando_autorizacao"
        ) {
          mostrarPendente(itemId, situacao, resultado && resultado.mensagem);
        } else {
          mostrarErro(
            "Não consegui confirmar a sincronização da sua conexão. Tente novamente em instantes.",
            { codigo: "PLUGGY_RESPOSTA_INVALIDA" },
          );
        }
      } catch (erro) {
        const dados = erro && erro.dados ? erro.dados : null;

        if (
          dados &&
          (dados.situacao === "processando" ||
            dados.situacao === "aguardando_autorizacao")
        ) {
          mostrarPendente(
            itemId,
            dados.situacao,
            dados.mensagem || dados.erro,
          );
        } else {
          mostrarErro(mensagemErroPluggy(erro), erro);
        }
      } finally {
        sincronizando = false;
        atualizarBotao();
      }
    }

    async function iniciarConexao() {
      if (abrindo || sincronizando) {
        return;
      }

      abrindo = true;
      sucessoRecebido = false;
      atualizarBotao();
      mostrarCarregando(
        "Abrindo a conexão segura",
        "Estamos preparando o ambiente seguro do Pluggy para você conectar seu banco ou cartão.",
      );

      try {
        const resposta = await requisicao(urlToken, { method: "POST" });
        const accessToken =
          resposta && typeof resposta.accessToken === "string"
            ? resposta.accessToken
            : "";

        if (!accessToken) {
          throw criarErroWidget(
            "Não recebi o token de conexão segura. Tente novamente em instantes.",
            "PLUGGY_TOKEN_INVALIDO",
          );
        }

        const includeSandbox = Boolean(resposta && resposta.includeSandbox === true);
        const PluggyConnect = await carregar();

        if (typeof PluggyConnect !== "function") {
          throw criarErroWidget(
            "A conexão segura não está disponível neste momento. Tente novamente em instantes.",
          );
        }

        abrirWidget(PluggyConnect, accessToken, includeSandbox);
      } catch (erro) {
        abrindo = false;
        atualizarBotao();
        mostrarErro(mensagemErroPluggy(erro), erro);
      }
    }

    function abrirWidget(PluggyConnect, accessToken, includeSandbox) {
      try {
        const widget = new PluggyConnect({
          connectToken: accessToken,
          includeSandbox,
          language: "pt",
          theme: "light",
          onSuccess: (dados) => {
            sucessoRecebido = true;
            abrindo = false;
            const item = dados && dados.item ? dados.item : null;
            const itemId =
              item && typeof item.id === "string" ? item.id : "";

            if (!itemId) {
              atualizarBotao();
              mostrarErro(
                "A conexão foi concluída, mas não recebi o identificador dela. Tente novamente.",
                null,
              );
              return;
            }

            sincronizar(itemId);
          },
          onError: (erroWidget) => {
            abrindo = false;
            const item =
              erroWidget && erroWidget.data && erroWidget.data.item
                ? erroWidget.data.item
                : null;

            if (
              item &&
              item.executionStatus === "USER_AUTHORIZATION_PENDING" &&
              typeof item.id === "string" &&
              item.id
            ) {
              atualizarBotao();
              mostrarPendente(item.id, "aguardando_autorizacao");
              return;
            }

            atualizarBotao();
            mostrarErro(mensagemErroPluggy(erroWidget), erroWidget);
          },
          onClose: () => {
            if (sincronizando) {
              return;
            }

            if (sucessoRecebido) {
              return;
            }

            if (abrindo) {
              abrindo = false;
              atualizarBotao();
              mostrarAvisoFechado();
            }
          },
        });

        widgetAtual = widget;
        mostrarCarregando(
          "Janela de conexão aberta",
          "Conecte seu banco ou cartão na janela segura do Pluggy. Assim que terminar, sincronizamos os dados aqui.",
        );

        const retorno = widget.init();

        if (retorno && typeof retorno.catch === "function") {
          retorno.catch((erroInit) => {
            abrindo = false;
            atualizarBotao();
            mostrarErro(mensagemErroPluggy(erroInit), erroInit);
          });
        }
      } catch (erro) {
        abrindo = false;
        atualizarBotao();
        mostrarErro(mensagemErroPluggy(erro), erro);
      }
    }

    return {
      iniciarConexao,
      sincronizar,
      limparRegiao,
      obterEstado: () => estado,
      estaOcupado: () => abrindo || sincronizando,
      obterWidget: () => widgetAtual,
    };
  }

  /**
   * Liga o botão à região de status na página.
   * @param {any} opcoes
   */
  function configurar(opcoes = {}) {
    const controlador = criarControlador(opcoes);
    const botao = opcoes.botao;

    if (botao && typeof botao.addEventListener === "function") {
      botao.addEventListener("click", () => {
        controlador.iniciarConexao();
      });
    }

    return controlador;
  }

  return {
    URL_SCRIPT_WIDGET,
    URL_CONNECT_TOKEN,
    URL_SINCRONIZAR,
    MENSAGENS_EXECUCAO,
    MENSAGEM_ERRO_GENERICA,
    criarErroWidget,
    mensagemErroPluggy,
    descreverResumo,
    rotuloConta,
    carregarWidget,
    criarControlador,
    configurar,
  };
});
