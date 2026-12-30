# Operação, backup, monitoramento e credenciais

Guia operacional do Leon$ para produção (Railway ou outro provedor MySQL).
Nenhum comando aqui deve ser executado com segredos colados no terminal, em
arquivos versionados ou em logs compartilhados.

## 1. Backup e restauração do MySQL

### O que precisa existir

- Backup automático diário do banco de produção, com retenção mínima de 7 a 30
  dias e armazenamento fora do servidor da aplicação (criptografado).
- Pelo menos um teste de restauração por mês em um banco separado.
- registro de data, responsável e resultado do teste.

> **Situação atual no Railway:** o backup automático do plugin MySQL precisa
> ser confirmado/ativado no painel do projeto (plano e snapshot do provedor) ou
> por rotina externa agendada. Enquanto isso não for confirmado, o backup não
> pode ser considerado garantido.

### Dump lógico (opção portátil)

Use um cliente MySQL com credenciais fornecidas por variáveis de ambiente ou
arquivo de opções protegido (`--defaults-extra-file`, permissão restrita), nunca
na linha de comando:

```bash
mysqldump \
  --defaults-extra-file=/caminho/seguro/minha.cnf \
  --single-transaction --routines --triggers --set-gtid-purged=OFF \
  railway > leon-$(date +%F).sql
```

Depois criptografe e envie para o armazenamento seguro (ex.: cofre/object
storage com criptografia e acesso restrito), removendo a cópia local após a
confirmação. Teste a integridade do arquivo antes de descartá-lo.

### Restauração (teste ou recuperação)

1. Crie um banco vazio separado (nunca teste restauração sobre produção).
2. Restaure o dump e aplique as migrações pendentes em ordem

   ```bash
   mysql --defaults-extra-file=/caminho/seguro/minha.cnf banco_teste < dump.sql
   for migracao in migrations/00*.sql; do
     mysql --defaults-extra-file=/caminho/seguro/minha.cnf banco_teste < "$migracao"
   done
   ```

3. Valide tabelas e contagens principais (`usuarios`, `contas`,
   `lancamentos`, `cartoes`, `assinaturas`, `metas`, `investimentos`) e faça
   login com uma conta de teste.
4. Em recuperação real: pare o tráfego ou entre em modo de manutenção, faça um
   dump do estado atual antes de restaurar, restaure o dump validado, aplique
   migrações/grants e só então libere o tráfego.
5. Nunca restaure por cima de produção sem ter um backup imediatamente
   anterior.

## 2. Monitoramento e alertas

O backend expõe:

- `GET /api/status` — healthcheck simples (use em monitor externo de
  disponibilidade, ex.: UptimeRobot/Better Stack ou o healthcheck do provedor).
- Logs sanitizados via `backend/utils/logger.js` (nunca incluem senhas, tokens
  ou segredos de ambiente).
- `backend/services/monitoramento.js` — conta respostas 5xx e 403/429 em janela
  deslizante de 5 minutos e envia POST para `ALERT_WEBHOOK_URL` (Slack, Discord
  ou webhook genérico), com cooldown por tipo de evento.
- Falha de inicialização do servidor (ex.: banco indisponível) também dispara
  alerta quando o webhook está configurado.

Variáveis:

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `ALERT_WEBHOOK_URL` | vazio | URL HTTP(S) sem credenciais embutidas. Sem ela, só há logs. |
| `ALERT_5XX_THRESHOLD` | `5` | Total de 5xx na janela para alertar. |
| `ALERT_BLOCK_THRESHOLD` | `50` | Total de 403/429 na janela para alertar. |
| `ALERT_COOLDOWN_MS` | `600000` | Cooldown entre alertas do mesmo tipo (10 min). |

> **Situação atual:** o código de alerta está pronto, mas o destino
> (`ALERT_WEBHOOK_URL`) e um monitor externo de disponibilidade precisam ser
> configurados e testados no provedor. O webhook escolhido deve ser tratado
> como segredo.

## 3. TLS do banco e CA

- Produção deve usar `DB_SSL=true`.
- O padrão de `DB_SSL_REJECT_UNAUTHORIZED` é `true` (valida o certificado do
  servidor).
- Se o provedor fornecer a CA do MySQL, configure `DB_SSL_CA` com o caminho de
  um arquivo PEM montado no container ou com o próprio PEM em variável de
  ambiente (o backend aceita os dois formatos). A CA é pública, mas evite
  versioná-la se contiver informações específicas do provedor.
- **Situação atual no Railway:** o MySQL gerencia certificado interno e a CA do
  serviço ainda não foi obtida/configurada; por isso o ambiente usa
  `DB_SSL=true` com `DB_SSL_REJECT_UNAUTHORIZED=false` (tráfego cifrado, sem
  validação de identidade do servidor). Isso protege contra interceptação
  passiva, mas é vulnerável a MITM ativo na rede. Ação pendente: obter a CA do
  MySQL no Railway, configurar `DB_SSL_CA` e voltar
  `DB_SSL_REJECT_UNAUTHORIZED=true`.
- Na rede privada do provedor, restrinja o acesso ao banco apenas ao serviço
  web (sem exposição pública quando possível) usando o usuário restrito
  `leon_app`.

## 4. Rotação de credenciais

Princípios: gerar a nova credencial no provedor, atualizar a variável de
ambiente no painel (nunca em ticket/chat/log), fazer redeploy, validar e só
depois revogar a credencial antiga. Se houver suspeita de vazamento, revogue a
antiga imediatamente após a troca e revise logs/auditoria.

| Credencial | Procedimento específico |
| --- | --- |
| `JWT_SECRET` | Gerar nova chave aleatória (48+ bytes). **Invalida todas as sessões ativas** (usuários precisam entrar novamente). |
| `TOTP_ENCRYPTION_KEY` | Trocar a chave torna ilegíveis os segredos TOTP existentes. Só rotacione com plano de reconfiguração de 2FA para os usuários afetados; se ausente, o backend usa `JWT_SECRET` (rotacionar `JWT_SECRET` também afeta o 2FA). Guarde a chave em backup seguro. |
| `DB_PASSWORD` / `DB_USER` | Criar/alterar usuário no MySQL com privilégios mínimos (`SELECT, INSERT, UPDATE, DELETE` nas tabelas da aplicação), atualizar `DB_PASSWORD`, redeploy e validar conexão/TLS antes de remover o acesso antigo. |
| `RESEND_API_KEY` | Criar nova chave no Resend, atualizar o ambiente, testar recuperação de senha/verificação de e-mail e revogar a antiga. |
| `NEWSDATA_API_KEY` | Criar nova chave no NewsData.io, atualizar o ambiente, testar `/api/noticias` e revogar a antiga. |
| `ALERT_WEBHOOK_URL` | Recriar o webhook no destino (Slack/Discord etc.), atualizar o ambiente e invalidar a URL antiga. |
| Credenciais do provedor/Railway | Ativar 2FA na conta do provedor, revisar membros com acesso, rotacionar tokens de API/CLI e chaves de deploy. |

### Verificação de vazamentos

- `npm run security:check` detecta segredos/chaves versionados sem imprimir
  valores.
- Revise periodicamente o histórico do repositório e os logs do provedor.
- Nunca cole `.env` ou variáveis do Railway em issues, prints ou mensagens.

## 5. Migração 004 (segurança avançada) antes do deploy

A aplicação nova depende de:

- colunas em `usuarios`: `email_verificado_em`, `totp_segredo`,
  `totp_ativo`, `totp_codigos_recuperacao`, `totp_ultimo_passo`;
- tabelas `tokens_verificacao_email` e `rate_limits`.

Aplique `migrations/004_seguranca_avancada.sql` (idempotente) antes de
publicar o código novo e confirme os grants de `leon_app` nas tabelas novas.
Contas existentes são marcadas como verificadas pela migração para não
bloquear usuários atuais; novos cadastros precisam confirmar o e-mail.

## 6. Itens que dependem de ação externa

- Confirmar/ativar backup automático e executar teste real de restauração no
  Railway.
- Configurar `ALERT_WEBHOOK_URL` e monitor externo de `/api/status`.
- Obter a CA do MySQL do Railway e reativar a validação TLS.
- Realizar teste de penetração independente.
- Revisão jurídica definitiva dos Termos de Uso e Política de Privacidade por
  advogado.
- Aplicar a migração 004 e revisar/rotacionar credenciais no Railway.
