# Leon — Finanças pessoais

Sistema web de gestão financeira pessoal com identidade **Leon** (o tigre de terno), autenticação por sessão (JWT em cookie `httpOnly`), backend em Node.js/Express e banco de dados MySQL 8.

> *Instinto e método para o seu dinheiro.*

## Identidade e documentação

- `docs/design/identidade-visual.md` — especificação normativa da marca, paleta, tipografia, mascote e regras de uso.
- `DESIGN.md` — sistema de design consolidado (tokens, componentes, acessibilidade).
- `PRODUCT.md` — propósito, público, voz do Leon e escopo.
- `docs/superpowers/plans/2026-12-25-refatoracao-frontend.md` — plano de refatoração executado.

## Funcionalidades

- Cadastro, login e recuperação de senha por e-mail (Resend)
- Contas bancárias e saldo consolidado
- Conexão bancária via **Pluggy Connect** (Open Finance): o usuário conecta banco ou cartão pelo widget oficial e recebe um resumo de contas, limites e movimentações em Contas e Cartões
- Movimentações (receitas/despesas), categorias e fontes de renda
- Cartões de crédito, compras parceladas, faturas e pagamentos
- Assinaturas recorrentes com cobrança automática em fatura
- Investimentos, movimentações e projeção de rendimentos
- Metas financeiras com histórico de contribuições
- Relatórios com filtros e exportação CSV
- Notícias financeiras (NewsData.io)

## Requisitos

- Node.js 18+ (usa `fetch` nativo)
- MySQL 8+

## Instalação

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Copie `.env.example` para `.env` e preencha as variáveis:

   ```bash
   cp .env.example .env
   ```

   Gere uma `JWT_SECRET` forte e única:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

3. Crie o banco e as tabelas (ou aplique as migrations em um banco já existente):

   ```bash
   mysql -u root -p < database.sql
   # Para bancos existentes:
   mysql -u root -p < migrations/001_assinaturas_tentativas_falha.sql
   mysql -u root -p < migrations/002_pluggy_itens.sql
   ```

4. Inicie o servidor:

   ```bash
   npm start
   ```

   Acesse `http://localhost:3000`. Para desenvolvimento com recarregamento automático, use `npm run dev`.

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm start` | Inicia o servidor (`backend/server.js`) |
| `npm run dev` | Inicia com `nodemon` |
| `npm test` | Executa os testes automatizados (`node --test`) |
| `npm run test:e2e` | Executa os testes E2E com Playwright (rodar com `--workers=2` para evitar contenção) |

## Estrutura

- `backend/server.js` — configuração do Express, Helmet/CSP, rotas e tratamento global de erros
- `backend/database.js` — pool MySQL (`mysql2/promise`)
- `backend/routes/` — rotas da API REST (`/api/...`)
- `backend/services/processar-assinaturas.js` — job periódico de cobrança de assinaturas
- `backend/services/pluggy.js` — cliente da API do Pluggy (troca de credenciais por `apiKey`, Connect Token, contas, transações `/v2` com cursor e sincronização de item)
- `backend/routes/pluggy.js` — rotas `/api/pluggy/*` autenticadas por sessão
- `backend/middleware/rate-limit.js` — limitador de requisições por IP (uma janela independente por limitador)
- `backend/config/seguranca.js` — validação da chave JWT
- `frontend/` — páginas estáticas, assets e scripts servidos por `express.static` (sem build/framework):
  - `index.html` — landing pública; `entrar.html` — login/cadastro; `recuperar-senha.html`, `redefinir-senha.html` — fluxo de senha
  - `dashboard.html`, `contas.html`, `movimentacoes.html`, `cartoes.html`, `assinaturas.html`, `investimentos.html`, `metas.html`, `relatorios.html`, `noticias.html` — telas internas com shell único (`js/shell.js`) e logout via `/api/auth/logout` → `/entrar.html`
  - `css/tokens.css` — tokens da identidade Leon (fonte da verdade; nenhuma cor hard-coded fora dele); `css/base.css`, `css/components.css`, `css/layout.css` — fundação, componentes e shell; `css/pluggy.css` — painel de conexão Pluggy
  - `<modulo>.css` — estilos escopados em `body.pagina-<nome>`; `landing.css` e `style.css` — landing e autenticação
  - `js/` — utilitários UMD `formatacao.js`, `api.js` (`MF.requisicao`), `estados.js`, `dialogos.js`, `shell.js`, `pluggy.js` (`MF.pluggy`, carrega o widget sob demanda e controla o resumo); módulos `<modulo>.js` por página (sem `alert()`/`confirm()`/`prompt()`)
  - `assets/` — fontes OFL self-hosted (`fonts/`), logo/wordmark/favicon (`logo/`), poses do Leon (`mascote/`) e ícones SVG próprios (`icones/`)
- `test/` — testes unitários/estáticos (`node --test`)
- `tests-e2e/` — testes Playwright em 3 viewports (360×780, 768×1024, 1440×900)
- `database.sql` — definição completa do schema
- `migrations/` — ajustes incrementais para bancos já existentes

## Integração Pluggy (Open Finance)

O botão **Conectar banco ou cartão** em `contas.html` e `cartoes.html` inicia o fluxo:

1. `POST /api/pluggy/connect-token` (sessão obrigatória) gera um **Connect Token** temporário (30 min) para o usuário da sessão (`clientUserId = String(id_usuario)`). O backend troca `PLUGGY_CLIENT_ID` + `PLUGGY_CLIENT_SECRET` por uma `apiKey` em `POST https://api.pluggy.ai/auth`, mantida apenas em memória, renovada perto do `exp` do JWT e nunca enviada ao navegador.
2. O frontend carrega sob demanda o widget oficial fixado em `https://cdn.pluggy.ai/pluggy-connect/v2.10.1/pluggy-connect.js` e abre `PluggyConnect` com `connectToken`, `language: "pt"` e `theme: "light"`.
3. Em `onSuccess`, o frontend captura `item.id` e chama `POST /api/pluggy/sincronizar` com `{ itemId }`. O backend valida o UUID, busca `GET /items/:id` e só continua se `item.clientUserId` for o usuário da sessão.
4. Se o item ainda estiver processando, o backend aguarda (até ~40 s) e responde `202` (`processando` ou `aguardando_autorizacao`); o frontend mostra o aviso e o botão **Verificar conexão** para reconsultar. Se o usuário precisar confirmar algo no app do banco (`WAITING_USER_INPUT`/`WAITING_USER_ACTION`), responde `409`; falhas de conexão respondem `422` com mensagem amigável em pt-BR.
5. Quando o item está `UPDATED`/`SUCCESS` (ou `PARTIAL_SUCCESS`), o backend lista contas paginadas (`GET /accounts?itemId=...`) e transações com cursor (`GET /v2/transactions?accountId=...`), devolve contas/cartões normalizados com contagem de movimentações e salva apenas metadados do item em `pluggy_itens`. O frontend exibe o resumo e recarrega a lista da página. **A importação automática para `contas`/`cartoes`/`lancamentos` ainda não é feita.**

### Endpoints

| Método e rota | Resposta |
| --- | --- |
| `POST /api/pluggy/connect-token` | `200 { accessToken, includeSandbox }` — `Cache-Control: no-store`; nunca devolve `apiKey` |
| `POST /api/pluggy/sincronizar` (`{ itemId }`) | `200` resumo pronto; `202 { situacao, mensagem, item }`; `400` UUID inválido; `403` item de outro usuário; `404` item inexistente; `409` aguardando usuário; `422` conexão falhou; `502/503/504` erros do Pluggy |
| `GET /api/pluggy/conexoes` | `200 { conexoes: [...] }` do usuário da sessão a partir de `pluggy_itens` |

Limites por IP: `connect-token` 10/5 min, `sincronizar` 30/5 min, `conexoes` 60/min.

### Configuração e sandbox

- Preencha `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` (Dashboard Pluggy → Applications) no `.env`; nunca versione o `.env`.
- `PLUGGY_INCLUDE_SANDBOX=true` exibe os conectores Sandbox no widget **apenas** quando `NODE_ENV !== "production"` (em produção a flag é ignorada).
- `PLUGGY_API_URL` é opcional (padrão `https://api.pluggy.ai`).
- Em Sandbox use as credenciais de teste da Pluggy (`user-ok` / `password-ok`; MFA `123456`).
- No Dashboard, inclua em **Allowed Connect domains** os domínios de `APP_URL` (ex.: `http://localhost:3000` e o domínio de produção). O backend envia `Referrer-Policy: strict-origin-when-cross-origin` porque o padrão `no-referrer` do Helmet faz o widget falhar no Firefox; a CSP libera `cdn.pluggy.ai` (script), `connect.pluggy.ai` (iframe/conexão) e `api.pluggy.ai` (conexão).
- Alguns fluxos OAuth retornam `USER_AUTHORIZATION_PENDING` pelo `onError` do widget, sem `onSuccess`. O frontend trata como pendência e oferece **Verificar conexão**; para produção recomenda-se configurar `webhookUrl` no Connect Token e receber atualizações de item por webhook, já que o polling depende do Connect Token temporário.

## Segurança

- Sessão em cookie `httpOnly`, `sameSite=strict` e `secure` em produção
- Senhas com `bcrypt` (custo 12); tokens de recuperação armazenados apenas como hash SHA-256, com expiração e uso único
- Consultas parametrizadas e isolamento de dados por `id_usuario`
- Helmet com CSP e limitador de requisições em rotas sensíveis
- Integração Pluggy: `PLUGGY_CLIENT_ID`/`PLUGGY_CLIENT_SECRET` e `apiKey` ficam só no servidor; o navegador recebe apenas o Connect Token temporário; respostas `/api/pluggy/*` usam `Cache-Control: no-store`; o item é validado contra o usuário da sessão antes de buscar contas/transações; o cursor `next` de transações só é seguido na própria API do Pluggy
- Nunca versione o arquivo `.env` (já listado no `.gitignore`); rotacione chaves que tenham sido expostas
