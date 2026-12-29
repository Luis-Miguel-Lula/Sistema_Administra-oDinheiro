# Deploy e operação em produção

O Leon$ é uma aplicação Node.js/Express + MySQL 8. O frontend é estático e
servido pelo próprio Express, então **não é possível hospedar apenas no GitHub
Pages**: é necessário um serviço que execute o processo Node e um banco MySQL
gerenciado (ou container MySQL em VPS).

## Variáveis de ambiente obrigatórias

| Variável | Exemplo | Observações |
| --- | --- | --- |
| `NODE_ENV` | `production` | Ativa cookie `Secure`, valida senha do banco etc. |
| `PORT` | `3000` | Porta HTTP interna (a plataforma pode definir). |
| `JWT_SECRET` | 48+ bytes aleatórios | Mínimo 32 caracteres; gere com `crypto.randomBytes(48).toString("hex")`. |
| `APP_URL` | `https://financas.exemplo.com` | Origem pública HTTPS, usada em links de recuperação e CSRF. |
| `DB_HOST` | `mysql.exemplo.com` | Obrigatória. |
| `DB_PORT` | `3306` | Obrigatória (padrão 3306). |
| `DB_USER` | `leon` | Obrigatória. |
| `DB_PASSWORD` | senha forte | Obrigatória em produção. |
| `DB_NAME` | `gestao_financeira_pessoal` | Obrigatória. |
| `DB_SSL` | `true` | Recomendado quando o banco é externo/gerenciado. Valida o certificado do servidor. |
| `DB_SSL_CA` | `/etc/ssl/mysql-ca.pem` | Opcional: CA personalizada em PEM. |
| `DB_SSL_REJECT_UNAUTHORIZED` | `true` | Só use `false` em último caso. |
| `TRUST_PROXY` | `1` | Defina quando houver proxy reverso confiável (Render/Railway/Fly/Nginx). Sem isso, `req.ip` e `req.protocol` veem o proxy. |
| `RESEND_API_KEY` | `re_...` | Necessária para recuperação de senha por e-mail. |
| `RESEND_FROM` | `Leon$ <nao-responda@seudominio.com>` | Remetente verificado no Resend. |
| `NEWSDATA_API_KEY` | chave | Necessária para a tela de notícias. |

Nunca envie `.env` ao Git nem para imagens Docker. Use os segredos da própria
plataforma de hospedagem.

## Banco de dados

- Em instalação nova, aplique `database.sql` (cria banco e tabelas).
- Em banco já existente, aplique as migrações idempotentes:

  ```bash
  mysql -u usuario -p banco < migrations/001_assinaturas_tentativas_falha.sql
  mysql -u usuario -p banco < migrations/002_importacao_extratos.sql
  mysql -u usuario -p banco < migrations/003_termos_privacidade.sql
  ```

- Use um usuário MySQL com privilégios apenas no banco da aplicação (não use
  `root` em produção).
- Habilite TLS na conexão (`DB_SSL=true`) quando suportado pelo provedor.
  O MySQL 9 do Railway usa `caching_sha2_password`; na rede privada, use
  `DB_SSL=true` e `DB_SSL_REJECT_UNAUTHORIZED=false` (conexão criptografada sem
  validação do certificado interno do provedor). Se o banco fornecer uma CA
  própria, prefira `DB_SSL_CA` com validação habilitada.
- Faça backup regular do banco.

## Opção 1 — Docker / Docker Compose em VPS

1. Copie o projeto para o servidor e crie `.env` com as variáveis acima.
2. No `.env`, adicione também `MYSQL_ROOT_PASSWORD` para o container MySQL.
3. Suba os containers:

   ```bash
   docker compose up -d --build
   ```

4. Coloque um proxy reverso (Caddy, Nginx ou Traefik) com TLS na frente da porta
   `3000`, defina `APP_URL=https://seu-dominio` e `TRUST_PROXY=1` (ou o valor
   adequado ao proxy) no `.env`, e recrie o container da aplicação.
5. Para atualizar o schema de um volume já criado, aplique as migrações:

   ```bash
   docker compose exec -T mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" gestao_financeira_pessoal < migrations/001_assinaturas_tentativas_falha.sql
   ```

## Opção 2 — Plataforma PaaS (Render, Railway, Fly.io etc.)

1. Crie um banco MySQL gerenciado na plataforma (ou externo, ex.: Aiven).
2. Crie o serviço web apontando para o repositório; o `Dockerfile` já define
   build e start (`node backend/server.js`).
3. Configure as variáveis de ambiente listadas acima. O `PORT` costuma ser
   injetado pela plataforma; `APP_URL` deve ser a URL HTTPS pública.
4. Defina `TRUST_PROXY=1` (a maioria das plataformas usa um único proxy
   reverso) para que o rate limit use o IP real do cliente.
5. Aplique `database.sql` (instalação nova) ou as migrações no banco.
6. Configure o domínio personalizado e verifique o healthcheck em
   `GET /api/status` (retorna `{"sistema":"Leon$","status":"online"}`).

## Verificação pós-deploy

- Antes do deploy: `npm run security:check` e `npm test` passam; revisar o diff
  com o subagente OpenCode `seguranca` quando houver mudanças de risco.
- `https://SEU_DOMINIO/api/status` responde 200 com JSON.
- `/.env`, `/.git/config`, `/backend/app.js` e `/database.sql` respondem 404, e
  uma URL com assinatura de ataque (`union select`, por exemplo) responde 403.
- Cookie de sessão possui `HttpOnly`, `Secure`, `SameSite=Strict`.
- Página de login carrega sem erros de CSP no console do navegador.
- Recuperação de senha envia link com o domínio de `APP_URL`.
- Logs do processo não exibem segredos; erros internos retornam apenas
  mensagens genéricas ao cliente. Mais detalhes em `docs/seguranca.md`.
