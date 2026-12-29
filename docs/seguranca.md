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

## Rotina recomendada antes do deploy

1. `npm run security:check`
2. `npm test`
3. `npx playwright test --workers=3` (quando houver mudança de frontend/fluxo)
4. Revisar o diff com o subagente `seguranca`
5. Confirmar que `.env` não foi versionado e que segredos expostos foram
   rotacionados
6. Aplicar o redeploy e validar apenas endpoints públicos, sem imprimir
   variáveis de ambiente

## Limitações

Nenhum sistema é 100% invulnerável. O agente cobre vazamentos comuns e reduz o
risco de exposição acidental, mas não substitui revisão jurídica/LGPD, teste de
penetração profissional, monitoramento contínuo, rotação periódica de
credenciais e princípio do menor privilégio no banco (produção usa o usuário
MySQL restrito `leon_app`).
