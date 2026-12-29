# Leon$ — Finanças pessoais

Sistema web de gestão financeira pessoal com identidade **Leon$** (o tigre de terno), autenticação por sessão (JWT em cookie `httpOnly`), backend em Node.js/Express e banco de dados MySQL 8.

> *Instinto e método para o seu dinheiro.*

## Identidade e documentação

- `docs/design/identidade-visual.md` — especificação normativa da marca, paleta, tipografia, mascote e regras de uso.
- `DESIGN.md` — sistema de design consolidado (tokens, componentes, acessibilidade).
- `PRODUCT.md` — propósito, público, voz do Leon$ e escopo.
- `docs/superpowers/plans/2026-12-25-refatoracao-frontend.md` — plano de refatoração executado.

## Funcionalidades

- Cadastro, login e recuperação de senha por e-mail (Resend)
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
- `backend/services/importacao-extrato.js` — leitura e normalização de extratos OFX/CSV (datas, valores, encoding e hash de deduplicação)
- `backend/routes/importacao.js` — rota `POST /api/importacao/extrato` (corpo binário, limite de 2 MB, até 2.000 lançamentos por arquivo)
- `backend/middleware/rate-limit.js` — limitador de requisições por IP
- `backend/config/seguranca.js` — validação da chave JWT
- `frontend/` — páginas estáticas, assets e scripts servidos por `express.static` (sem build/framework):
  - `index.html` — landing pública; `entrar.html` — login/cadastro; `recuperar-senha.html`, `redefinir-senha.html` — fluxo de senha
  - `dashboard.html`, `contas.html`, `movimentacoes.html`, `cartoes.html`, `assinaturas.html`, `investimentos.html`, `metas.html`, `relatorios.html`, `noticias.html` — telas internas com shell único (`js/shell.js`) e logout via `/api/auth/logout` → `/entrar.html`
  - `css/tokens.css` — tokens da identidade Leon$ (fonte da verdade; nenhuma cor hard-coded fora dele); `css/base.css`, `css/components.css`, `css/layout.css` — fundação, componentes e shell
  - `<modulo>.css` — estilos escopados em `body.pagina-<nome>`; `landing.css` e `style.css` — landing e autenticação
  - `js/` — utilitários UMD `formatacao.js`, `api.js` (`MF.requisicao`), `estados.js`, `dialogos.js`, `shell.js`; módulos `<modulo>.js` por página (sem `alert()`/`confirm()`/`prompt()`)
  - `assets/` — fontes OFL self-hosted (`fonts/`), logo/wordmark/favicon (`logo/`), poses do Leon$ (`mascote/`) e ícones SVG próprios (`icones/`)
- `test/` — testes unitários/estáticos (`node --test`)
- `tests-e2e/` — testes Playwright em 3 viewports (360×780, 768×1024, 1440×900)
- `database.sql` — definição completa do schema
- `migrations/` — ajustes incrementais para bancos já existentes

## Segurança

- Sessão em cookie `httpOnly`, `sameSite=strict` e `secure` em produção
- Senhas com `bcrypt` (custo 12); tokens de recuperação armazenados apenas como hash SHA-256, com expiração e uso único
- Consultas parametrizadas e isolamento de dados por `id_usuario`
- Helmet com CSP e limitador de requisições em rotas sensíveis
- Nunca versione o arquivo `.env` (já listado no `.gitignore`); rotacione chaves que tenham sido expostas
