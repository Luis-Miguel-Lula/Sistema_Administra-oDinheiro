# PRODUCT.md — Leon$

> Fonte: consolidação de `docs/design/identidade-visual.md` e do plano
> `docs/superpowers/plans/2026-12-25-refatoracao-frontend.md`.

## Propósito

**Leon$** é um aplicativo web de finanças pessoais que ajuda uma pessoa a
responder, em poucos segundos, quatro perguntas: quanto tenho, para onde foi
meu dinheiro, o que vence e estou no caminho das minhas metas.

O produto e o mascote têm o mesmo nome. O Leon$ — um tigre de terno — é o guia
que orienta estados vazios, erros, sucessos e dicas com voz própria.

## Público e contexto

- Pessoa controlando o orçamento doméstico no dia a dia, geralmente pelo
  celular ou no fim do dia no desktop.
- Modo **Operate**: o usuário quer concluir tarefas com confiança, não ser
  persuadido.
- Tarefas críticas: registrar movimentação/compra, entender o saldo, pagar
  fatura e acompanhar metas.

## Promessa e princípios

- **Clareza acima de densidade:** números são o conteúdo principal; tudo ao
  redor é moldura silenciosa.
- **Cor só comunica estado ou ação:** 60% papel/superfície, 30% carvão/marrom,
  10% laranja + oliva.
- **Uma decisão por tela:** um botão primário laranja por tela, ações
  destrutivas sempre com confirmação em `<dialog>`.
- **Estados ensinam:** toda lista/KPI tem carregando (skeleton), vazio (com o
  Leon$ e próxima ação), erro (sem culpa + "Tentar novamente") e sucesso.
- **Personagem orienta, não decora:** no máximo um Leon$ grande por tela/dobra;
  o resto é símbolo/avatar pequeno.
- **Zero interrupção:** sem `alert()`/`confirm()`/`prompt()`; validação inline
  e diálogos acessíveis.

## Voz do Leon$

Personalidade: **Afiado · Caloroso · Destemido**. Fala como um amigo que
entende de dinheiro, sem sermão e sem infantilizar.

1. **Direto e prático:** diz o que fazer em uma frase.
2. **Encorajador, sem culpa:** o erro é do sistema, não do usuário ("Não
   consegui carregar suas contas agora. Vamos tentar de novo?").
3. **Leve, mas sóbrio:** humor/afeto raro; nunca em erro financeiro, exclusão
   ou dívida.
4. **Ação explícita:** botões nomeiam o que acontece ("Registrar movimentação")
   e o retorno repete o verbo ("Movimentação registrada").

| Situação | Exemplo |
| --- | --- |
| Lista vazia | "Seu caderno está em branco." + próxima ação |
| Erro de API | "Não consegui abrir seu painel agora." + "Tentar novamente" |
| Sucesso | "Anotado! Movimentação registrada e saldo atualizado." |
| Dica | Balão do Leon$ com orientação prática de educação financeira |

## Escopo funcional

- Landing pública em `/` (`frontend/index.html`).
- Entrar, cadastrar, recuperar e redefinir senha (`entrar.html`,
  `recuperar-senha.html`, `redefinir-senha.html`); sessão em cookie `httpOnly`.
- Painel (`dashboard.html`) com saldo, resumo do mês e últimas movimentações.
- Contas, movimentações (receitas/despesas), cartões e compras parceladas,
  assinaturas recorrentes, investimentos, metas financeiras, relatórios com
  exportação CSV/impressão em PDF e notícias de mercado.
- Saída da sessão sempre confirmada em diálogo e redirecionando para
  `/entrar.html`.

## Fora de escopo / invariantes técnicos

- Backend, `database.sql`, rotas e formato das respostas JSON permanecem
  inalterados.
- Sem framework, bundler ou dependência npm de runtime; HTML/CSS/JS estáticos
  servidos por `express.static`.
- CSP preservada (scripts próprios + Chart.js via `cdn.jsdelivr.net`; fontes
  self-hosted).
- Todo texto em pt-BR; WCAG 2.1 AA; `prefers-reduced-motion` respeitado.

## Como rodar e verificar

- `npm start` — servidor Express em `http://localhost:3000`.
- `npm test` — verificações unitárias/estáticas (`node --test`).
- `npm run test:e2e` — Playwright em 3 viewports (360×780, 768×1024,
  1440×900).
- `npx impeccable detect frontend/` — gate de anti-padrões de design, quando o
  CLI estiver disponível.
