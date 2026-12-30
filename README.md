# Leon$ — Finanças pessoais

Sistema web de gestão financeira pessoal com identidade **Leon$** (o tigre de terno), autenticação por sessão (JWT em cookie `httpOnly`), backend em Node.js/Express e banco de dados MySQL 8.

> *Instinto e método para o seu dinheiro.*

## Identidade e documentação

- `docs/design/identidade-visual.md` — especificação normativa da marca, paleta, tipografia, mascote e regras de uso.
- `DESIGN.md` — sistema de design consolidado (tokens, componentes, acessibilidade).
- `PRODUCT.md` — propósito, público, voz do Leon$ e escopo.
- `docs/superpowers/plans/2026-12-25-refatoracao-frontend.md` — plano de refatoração executado.
- `docs/seguranca.md` — agente de segurança (runtime e OpenCode), verificação de vazamentos e rotina de deploy.
- `docs/operacao.md` — backup/restauração, monitoramento, TLS do banco, rotação de credenciais e itens operacionais pendentes.

## Funcionalidades

- Cadastro, login e recuperação de senha por e-mail (Resend), com aceite obrigatório e registrado de Termos de Uso e Política de Privacidade (versão vigente)
- Verificação de e-mail por link temporário (24 h), senha forte no cadastro/redefinição e autenticação em dois fatores (TOTP) opcional com códigos de recuperação
- Página “Minha conta” (`conta.html`) com status de segurança, ativação/desativação de 2FA, exportação JSON dos dados (LGPD) e exclusão definitiva da conta
- Páginas públicas `termos.html` e `privacidade.html` (LGPD) e tela de reaceite para contas existentes
- Contas bancárias e saldo consolidado
- Movimentações (receitas/despesas), categorias e fontes de renda
- Importação de extratos bancários OFX e CSV com deduplicação automática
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
   mysql -u root -p < migrations/002_importacao_extratos.sql
   mysql -u root -p < migrations/003_termos_privacidade.sql
   mysql -u root -p < migrations/004_seguranca_avancada.sql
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
| `npm run security:check` | Verifica segredos/vazamentos versionados sem imprimir valores sensíveis |

## Estrutura

- `backend/server.js` — inicialização, validação de ambiente, shutdown gracioso e job de assinaturas
- `backend/app.js` — configuração do Express, Helmet/CSP, proxy confiável, rotas e tratamento global de erros
- `backend/database.js` — pool MySQL (`mysql2/promise`), validação de variáveis e suporte a TLS (`DB_SSL`)
- `backend/routes/` — rotas da API REST (`/api/...`)
- `backend/services/processar-assinaturas.js` — job periódico de cobrança de assinaturas
- `backend/services/importacao-extrato.js` — leitura e normalização de extratos OFX/CSV (datas, valores, encoding e hash de deduplicação)
- `backend/routes/importacao.js` — rota `POST /api/importacao/extrato` (corpo binário, limite de 2 MB, até 2.000 lançamentos por arquivo)
- `backend/middleware/rate-limit.js` — limitador de requisições por IP (persistente no MySQL em produção, fallback em memória)
- `backend/utils/totp.js` — TOTP (RFC 6238), criptografia AES-256-GCM do segredo e códigos de recuperação
- `backend/utils/logger.js` — logs sanitizados sem segredos
- `backend/services/monitoramento.js` — contagem de 5xx/403/429 e alertas via webhook
- `backend/services/proxy-imagem.js` — proxy de imagens com proteção SSRF para notícias
- `backend/middleware/agente-seguranca.js` — agente de segurança em runtime: bloqueia varreduras/ataques e redige/bloqueia respostas com campos ou segredos sensíveis
- `.opencode/agents/seguranca.md` — agente revisor de segurança do OpenCode (somente leitura, focado em vazamentos)
- `scripts/verificar-seguranca.js` — verificação estática de segredos/vazamentos versionados
- `backend/config/seguranca.js` — validação da chave JWT
- `frontend/` — páginas estáticas, assets e scripts servidos por `express.static` (sem build/framework):
  - `index.html` — landing pública; `entrar.html` — login/cadastro com 2FA; `recuperar-senha.html`, `redefinir-senha.html` — fluxo de senha; `verificar-email.html` — confirmação/reenvio de e-mail
  - `dashboard.html`, `contas.html`, `movimentacoes.html`, `cartoes.html`, `assinaturas.html`, `investimentos.html`, `metas.html`, `relatorios.html`, `noticias.html`, `conta.html` — telas internas com shell único (`js/shell.js`) e logout via `/api/auth/logout` → `/entrar.html`
  - `css/tokens.css` — tokens da identidade Leon$ (fonte da verdade; nenhuma cor hard-coded fora dele); `css/base.css`, `css/components.css`, `css/layout.css` — fundação, componentes e shell
  - `<modulo>.css` — estilos escopados em `body.pagina-<nome>`; `landing.css` e `style.css` — landing e autenticação
  - `js/` — utilitários UMD `formatacao.js`, `api.js` (`MF.requisicao`), `estados.js`, `dialogos.js`, `shell.js`; módulos `<modulo>.js` por página (sem `alert()`/`confirm()`/`prompt()`)
  - `assets/` — fontes OFL self-hosted (`fonts/`), logo/wordmark/favicon (`logo/`), poses do Leon$ (`mascote/`) e ícones SVG próprios (`icones/`)
- `test/` — testes unitários/estáticos (`node --test`)
- `tests-e2e/` — testes Playwright em 3 viewports (360×780, 768×1024, 1440×900)
- `database.sql` — definição completa do schema
- `migrations/` — ajustes incrementais para bancos já existentes
- `Dockerfile`, `docker-compose.yml`, `.dockerignore` — execução em container (Node 22 + MySQL 8)
- `docs/deploy.md` — guia de produção, variáveis de ambiente e opções de hospedagem
- `.github/workflows/ci.yml` e `.github/dependabot.yml` — integração contínua e atualização de dependências

## Segurança

- Sessão em cookie `httpOnly`, `sameSite=strict` e `secure` em produção; logout revoga o token no servidor e páginas/rotas protegidas exigem aceite da versão vigente dos termos (`403 TERMOS_PENDENTES`) e e-mail verificado (`403 EMAIL_NAO_VERIFICADO`)
- Senha forte no cadastro e na redefinição (12–72 caracteres, letras e números, sem senhas comuns); login preserva senhas legadas curtas
- Verificação de e-mail por token com hash SHA-256 e validade de 24 h; 2FA TOTP (RFC 6238) com segredo cifrado AES-256-GCM, códigos de recuperação hasheados e desafio de login de 5 minutos
- Exportação e exclusão de conta (LGPD) na página `conta.html`, com reautenticação por senha, código 2FA quando ativo e lista explícita de dados exportados
- Limite de login por IP e por conta, rate limit persistente no MySQL em produção e limite geral de requisições por IP na API
- Imagens de notícias carregadas por proxy autenticado com bloqueio de SSRF e CSP restritiva (`img-src 'self' data:`)
- Alertas de monitoramento (5xx e 403/429) via webhook, logs sanitizados e verificação estática de segredos (`npm run security:check`)
- Cabeçalhos de segurança restritivos (CSP, `Permissions-Policy`, `X-Powered-By` removido) e cookie de sessão sem acesso por JavaScript
- Senhas com `bcrypt` (custo 12), validadas em bytes UTF-8 para respeitar o limite de 72 bytes do bcrypt; tokens de recuperação armazenados apenas como hash SHA-256, com expiração e uso único
- Consultas parametrizadas e isolamento de dados por `id_usuario`
- Helmet com CSP restritiva (scripts e estilos apenas locais, `frame-ancestors 'none'`, `X-Powered-By` desativado) e limitador de requisições em rotas sensíveis
- Origem validada em requisições que alteram estado (CSRF) e `TRUST_PROXY` configurável para proxy reverso
- Suporte a TLS na conexão MySQL (`DB_SSL`, `DB_SSL_CA`) e validação de variáveis obrigatórias na inicialização
- Encerramento gracioso em `SIGTERM`/`SIGINT` (para HTTP, processador de assinaturas e pool)
- Agente de segurança em runtime bloqueia dotfiles, diretórios internos, traversal, agentes de varredura e assinaturas de SQLi/XSS, além de redigir campos sensíveis e segredos de ambiente em qualquer resposta JSON/texto/binária
- `npm run security:check` e os testes automatizados verificam vazamentos acidentais no repositório; o subagente OpenCode `seguranca` (`.opencode/agents/seguranca.md`) revisa mudanças sem acesso a `.env` ou rede
- Nunca versione o arquivo `.env` (já listado no `.gitignore`); rotacione chaves que tenham sido expostas

## Produção

Deploy atual (Railway): <https://web-production-9f1ddcd3.up.railway.app>

Consulte `docs/deploy.md` para o checklist de produção, variáveis de ambiente,
migrações e deploy via Docker/PaaS, e `docs/operacao.md` para backup,
monitoramento, TLS e rotação de credenciais. Resumo das variáveis novas:

- `TRUST_PROXY` — configure atrás de proxy reverso (ex.: `1`) para que IP e protocolo reais sejam usados no rate limit e na validação de origem.
- `DB_SSL`, `DB_SSL_CA`, `DB_SSL_REJECT_UNAUTHORIZED` — habilitam TLS na conexão com o MySQL.
- `NODE_ENV=production` — ativa cookie `Secure`, exige `DB_PASSWORD` e usa rate limit persistente no MySQL.
- `RATE_LIMIT_STORE` — `mysql` (padrão em produção) ou `memoria` (desenvolvimento/testes).
- `TOTP_ENCRYPTION_KEY` — chave dedicada para cifrar segredos 2FA (fallback: `JWT_SECRET`).
- `ALERT_WEBHOOK_URL`, `ALERT_5XX_THRESHOLD`, `ALERT_BLOCK_THRESHOLD`, `ALERT_COOLDOWN_MS` — monitoramento e alertas.
- Antes do primeiro deploy com estas mudanças, aplique `migrations/004_seguranca_avancada.sql` e confira os grants de `leon_app`.
