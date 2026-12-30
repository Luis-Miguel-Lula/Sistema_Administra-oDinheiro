# Segurança do Leon$

Este documento descreve as camadas ativas de proteção contra vazamento de
dados, segredos e informações financeiras.

## Agente de segurança em execução (runtime)

O middleware `backend/middleware/agente-seguranca.js` é aplicado globalmente em
`backend/app.js`, antes das rotas, dos arquivos estáticos e do parser de JSON.
Ele atua em três frentes:

1. **Bloqueio de varreduras e ataques comuns** — rejeita métodos não previstos
   (`TRACE`, `CONNECT` etc.), traversal de diretórios (inclusive dupla
   codificação), dotfiles (`.env`, `.git`), diretórios internos (`backend`,
   `migrations`, `test`, `scripts`, `docs`, `node_modules`), arquivos de
   backup/configuração/chaves, painéis comuns (WordPress, phpMyAdmin etc.) e
   agentes de varredura conhecidos (`sqlmap`, `nikto`, `nmap`, entre outros).
   URLs com assinaturas de SQLi/XSS também são bloqueadas.
2. **Proteção contra vazamento em respostas** — todas as respostas JSON passam
   por uma redação que remove campos sensíveis (`senha`, `senha_hash`,
   `password`, `token`, `secret`, `api_key`, `authorization`, `cookie`,
   `credential`, `jwt` etc.) e substitui valores de variáveis de ambiente
   secretas por `[conteúdo sensível removido]`. Respostas em texto/binário que
   contenham um segredo do ambiente são bloqueadas com erro 500 genérico.
3. **Registro seguro de eventos** — eventos como `varredura_bloqueada`,
   `traversal_bloqueado`, `agente_suspeito`, `assinatura_ataque`,
   `resposta_redigida` e `vazamento_bloqueado` são registrados em log sem
   incluir o valor do segredo, apenas método, rota e nome do campo.

O tratamento global de erros (`backend/middleware/tratamento-erros.js`) também
redige segredos e evita registrar o objeto de erro bruto.

## Agente de segurança do OpenCode

O arquivo `.opencode/agents/seguranca.md` define o agente revisor de segurança
do repositório (somente leitura, sem acesso a `.env`, sem rede e sem edição).
Ele audita o diff e o código em busca de vazamentos, revisa o middleware de
runtime, executa `node scripts/verificar-seguranca.js` e `npm test` quando
permitido e entrega os achados por severidade, com arquivo e linha.

Para acionar pelo OpenCode, peça ao agente principal para usar o subagente
`seguranca` (por exemplo: "use o subagente seguranca para revisar este diff").

## Verificação estática de vazamentos

O comando abaixo percorre os arquivos versionados/de texto do projeto e falha
com código de saída 1 se encontrar:

- `.env` ou chaves/certificados privados versionados;
- bloco de chave privada, chaves AWS, Google, Stripe, Resend, GitHub ou Slack;
- URL de banco com usuário e senha embutidos;
- atribuição literal de segredos conhecidos (`JWT_SECRET`, `DB_PASSWORD` etc.);
- `.gitignore`/`.dockerignore` sem regra para ignorar `.env`.

O script nunca imprime o conteúdo encontrado, apenas arquivo, linha e tipo do
achado.

```bash
npm run security:check
```

Esse comando também é executado dentro dos testes automatizados.

## Autenticação e proteção de contas

- **Senha forte:** cadastro e redefinição exigem mínimo de 12 caracteres,
  máximo de 72 bytes UTF-8, combinação de letras e números, sem repetição de um
  único caractere e sem senhas comuns. O login continua aceitando senhas
  legadas curtas de contas antigas.
- **Verificação de e-mail:** novos cadastros recebem um token aleatório de 64
  caracteres hexadecimais (armazenado apenas como hash SHA-256, validade de 24
  horas) enviado por e-mail via Resend. Contas anteriores à migração são
  marcadas como verificadas. Rotas protegidas respondem `403
  EMAIL_NAO_VERIFICADO` enquanto o e-mail não for confirmado.
- **Autenticação em dois fatores (2FA):** TOTP (RFC 6238) opcional por
  aplicativo autenticador, com janela de ±1 passo de 30 s e bloqueio de replay
  pelo último passo aceito. O segredo TOTP é cifrado com AES-256-GCM usando
  chave derivada de `TOTP_ENCRYPTION_KEY` (ou `JWT_SECRET` como fallback). Os
  códigos de recuperação (10 códigos, uso único) são armazenados apenas como
  hash SHA-256. Ativar ou desativar o 2FA incrementa `sessao_versao` e revoga
  as sessões existentes.
- **Desafio de 2FA:** o login com 2FA ativo devolve um JWT de curta duração
  (`finalidade: "2fa"`, 5 minutos) e só emite o cookie de sessão após a
  validação do código em `POST /api/auth/2fa/verificar`.
- **Rate limit persistente:** em produção (ou `RATE_LIMIT_STORE=mysql`), os
  contadores ficam na tabela `rate_limits`, com chave anonimizada SHA-256 e
  fallback em memória se o banco falhar.
- **LGPD:** `POST /api/auth/exportar` exige sessão com e-mail verificado e
  termos aceitos, além de senha e código 2FA (quando ativo); retorna JSON com
  lista explícita de colunas por tabela, sem senha, segredo 2FA ou códigos de
  recuperação, com `Cache-Control: no-store`. `DELETE /api/auth/conta` exige
  senha, `confirmacao: "EXCLUIR"` e código 2FA quando ativo, apagando os dados
  do usuário em transação e limpando o cookie.
- **Proxy de imagens:** `GET /api/noticias/imagem?url=...` autenticado busca
  imagens externas no servidor com proteção SSRF: apenas HTTP(S), sem
  credenciais, portas 80/443, bloqueio de hosts/IPs privados, loopback,
  metadata e documentação, validação de DNS público, até 2 redirecionamentos
  revalidados, limite de 2 MB, timeout de 6 s e tipos de imagem permitidos. A
  CSP permite imagens apenas de `'self'` e `data:`.
- **Monitoramento:** `backend/services/monitoramento.js` acompanha 5xx e
  403/429 em janela deslizante de 5 minutos e envia alertas via
  `ALERT_WEBHOOK_URL` com cooldown; falhas de inicialização também geram
  alerta quando o webhook está configurado.
- **Logs sanitizados:** o backend usa `backend/utils/logger.js`, que redige
  segredos de ambiente (incluindo `TOTP_ENCRYPTION_KEY` e `ALERT_WEBHOOK_URL`),
  remove quebras de linha e trunca mensagens antes de gravar no console; o
  agente de segurança também sanitiza os detalhes registrados em eventos.
- **Finalidade do token:** o JWT de sessão carrega `finalidade: "sessao"` e o
  desafio de 2FA carrega `finalidade: "2fa"`; a validação de sessão recusa
  qualquer outro valor, impedindo que um desafio de 2FA seja usado como cookie
  de sessão.
- **CI e dependências:** `.github/workflows/ci.yml` executa
  `security:check`, testes unitários, `npm audit --omit=dev` e Playwright;
  `.github/dependabot.yml` monitora dependências npm e GitHub Actions.

## Rotina recomendada antes do deploy

1. `npm run security:check`
2. `npm test`
3. `npm audit --omit=dev`
4. `npx playwright test --workers=3` (quando houver mudança de frontend/fluxo)
5. Revisar o diff com o subagente `seguranca`
6. Confirmar que `.env` não foi versionado e que segredos expostos foram
   rotacionados
7. Aplicar as migrações pendentes antes do redeploy
8. Validar apenas endpoints públicos, sem imprimir variáveis de ambiente

## Limitações

Nenhum sistema é 100% invulnerável. O agente cobre vazamentos comuns e reduz o
risco de exposição acidental, mas não substitui revisão jurídica/LGPD, teste de
penetração profissional, monitoramento contínuo com alertas realmente
configurados, backup automático testado, rotação periódica de credenciais e
princípio do menor privilégio no banco (produção usa o usuário MySQL restrito
`leon_app`). Operação de backup, monitoramento, TLS e rotação: veja
`docs/operacao.md`.
