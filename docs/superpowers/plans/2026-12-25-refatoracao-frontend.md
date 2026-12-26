# Refatoração de UX/UI do Frontend — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development ou superpowers:executing-plans para implementar este plano tarefa a tarefa. Passos usam checkbox (`- [x]`).

**Goal:** Transformar o frontend atual (12 páginas HTML, 10 CSS, 13 JS; ~13.175 linhas) em uma interface consistente, acessível e de baixa carga cognitiva, com nova identidade visual conectada ao mascote **Leon** (tigre de terno) e sem quebrar as rotas nem os contratos com o backend.

**Architecture:** Refatoração incremental com nova identidade (tema "caderno de campo do tigre de terno", ver `docs/design/identidade-visual.md`), ancorada em uma fundação única de tokens CSS e componentes compartilhados, com shell de navegação gerado a partir de um único arquivo e módulos JS por página com contrato comum de API, estados de carregamento/erro/vazio e diálogos acessíveis. Mantém HTML/CSS/JS estático servido por `express.static`, sem etapa de build; fontes self-hosted e assets SVG em `frontend/assets/`.

**Tech Stack:** HTML5 semântico, CSS moderno (custom properties, grid, `:focus-visible`, `prefers-reduced-motion`), JavaScript ES2020+ nativo (sem frameworks), `node --test` para verificações estáticas e Playwright para verificação visual/funcional. Opcional: `npx impeccable detect` como gate de anti-padrões.

**Spec / bases metodológicas:**
- `obra/superpowers` — `brainstorming` (intentar antes de construir), `writing-plans` (tarefas com arquivos exatos e verificação), `test-driven-development`, `verification-before-completion`.
- `pbakaus/impeccable` — modo **Operate** (`reference/operate.md`), `shape` (brief antes de código), `critique-rubric.md` (carga cognitiva + heurísticas de Nielsen), `audit.md` (A11y, performance, theming, responsividade), `craft-floor.md`, `document.md` (`DESIGN.md`/`PRODUCT.md`).
- `anthropics/skills` — `frontend-design` (direção visual intencional, token system, tipografia, anti-defaults) e `webapp-testing` (Playwright com `networkidle`, reconhecimento-then-action).

---

## 1. Diagnóstico (evidências do código atual)

Medições feitas sobre `frontend/`:

| Dimensão | Achado | Impacto |
| --- | --- | --- |
| **Design tokens** | Apenas `cartoes.css` (12), `dashboard.css` (15) e `movimentacoes.css` definem variáveis; 7 dos 10 CSS têm **zero** custom properties. Somados, há ~678 usos de hex com ~180 cores únicas, com namespaces concorrentes (`--cartao-*`, `--verde-*`, `--receita`). | Inconsistência cromática entre páginas e impossibilidade de tematizar. |
| **Navegação duplicada** | Sidebar com os mesmos 9 links replicada literalmente em 9 páginas (`dashboard`, `contas`, `movimentacoes`, `cartoes`, `assinaturas`, `investimentos`, `noticias`, `relatorios`, `metas`), com 3 variantes de marcação (2087 / 828 / 740 chars). | Qualquer mudança de menu exige 9 edições; `aria-current="page"` só existe no dashboard. |
| **Diálogos** | 9 `role="dialog"` / `aria-modal="true"` implementados como `<div class="modal-fundo">`, sem `<dialog>`, sem `inert` no fundo, sem armadilha de foco e sem `aria-hidden="false"` ao abrir. `cartoes.js:511` e `fecharModalCompra` só alternam classe. | Usuários de teclado/tela leem o fundo e perdem o foco ao fechar. |
| **Feedback e estados** | `alert()` em 8 arquivos JS (`dashboard.js:108,164`, `cartoes.js:507`, etc.); 0 `role="alert"`, 0 skeletons; textos "Carregando..." em 15 arquivos; indicadores mostram `R$ 0,00` antes de carregar. | Erro interrompe o fluxo e destrói contexto; não há distinção visual entre "zero real" e "carregando". |
| **Acessibilidade** | `focus-visible` só em 6 CSS; `aria-live` em 7 HTML; ícones de navegação são glifos Unicode (`⌂ ▤ ⇄ ▣ ↻ ↗ ▧ ▥ ◎`) sem `aria-hidden`; `sobretitulo` em ALL-CAPS acima de quase todo título; poucos `aria-describedby` para mensagens de erro de campo. | Ruído visual + barreiras para leitores de tela e baixa visão. |
| **Carga cognitiva** | Dashboard repete receitas/despesas em 4 cards e novamente no painel "Balanço mensal"; 9 itens de navegação sem agrupamento semântico real (`<div class="nav-divisor">`); 4 KPIs com mesmo peso visual. | Viola "single focus", "chunking ≤4" e "visual hierarchy" do rubric de critique. |
| **Responsividade** | Breakpoints divergentes por página (480, 400, 430, 550, 600, 650, 700, 750, 850, 900, 1000, 1100, 1150, 1200 px); no mobile (`dashboard.css:901`) a sidebar vira grade de 2 colunas ocupando a dobra inteira. | Páginas não compartilham um sistema de layout; o menu empurra o conteúdo principal para baixo. |
| **Duplicação de lógica JS** | Cada página reimplementa `fetch` com `credentials: "same-origin"`, tratamento de 401, formatação `pt-BR`/BRL, máscaras monetárias e escape HTML (`escaparHTML` existe em 3 arquivos, com Implementações distintas). | Comportamento divergente (ex.: redirecionamento de sessão, mensagens) e risco de XSS em futuras alterações. |

**Pontos fortes a preservar:** queries parametrizadas no backend, `escaparHTML` e DOM API (`textContent`) já usados na maioria das listagens, `prefers-reduced-motion` em 6 CSS, `lang="pt-BR"` e `<meta viewport>` em todas as páginas, rótulos `<label>` na maioria dos formulários, e a estrutura de páginas/rotas existente, que será re-tematizada com a identidade do mascote (sem reescrita do backend).

---

## 2. Brief de design (confirmar antes de codar)

Baseado em `impeccable:shape` e `superpowers:brainstorming`:

1. **JOB E PÚBLICO:** Pessoa controlando finanças pessoais no dia a dia, geralmente no celular ou no fim do dia no desktop. Modo de visitante: **Operate** (completar tarefas com confiança, não ser persuadido). Precisa responder rápido: "quanto tenho, para onde foi, o que vence e estou no caminho das minhas metas?"
2. **OUTCOME E PROVA:** sucesso = registrar uma movimentação/compra, entender o saldo e pagar uma fatura sem hesitação nem erro. Prova: tarefa crítica concluída em ≤3 interações, com confirmação visível e sem `alert()`.
3. **DIREÇÃO SELECIONADA (atualizada):** **Leon — "O caderno de campo do tigre de terno", marca-personagem no estilo Duolingo.** O produto e o mascote passam a se chamar **Leon** ("Minha Gestão" sai da interface); o logotipo é o rosto do Leon (olhos grandes, contorno grosso arredondado, flat) como símbolo + wordmark "Leon" gordo e arredondado em SVG. Paleta do mascote: papel quente + carvão + laranja como cor-assinatura/listra de acento; Fraunces (display), Instrument Sans (UI) e Caveat (anotações do Leon). Especificação completa de marca, logotipo, tokens, tom de voz, matriz de poses do mascote e regras de uso em **`docs/design/identidade-visual.md`**; arte de referência em `docs/design/referencias/tigre-mascote.jpeg`.
4. **ESCOPO E LIMITES:** 12 páginas HTML, 10 CSS, 13 JS do `frontend/`. **Não alterar** `backend/`, `database.sql`, rotas nem formato das respostas JSON. Manter `express.static` e a CSP atual (`scriptSrc: 'self', https://cdn.jsdelivr.net`; fontes self-hosted em `font-src 'self'`). Sem framework, sem bundler, sem dependências npm novas obrigatórias. **Rebranding textual:** trocar "Minha Gestão"/"CONTROLE FINANCEIRO"/"MF" por "Leon"/"Finanças pessoais" e o símbolo do Leon em `<title>`, sidebar, login, telas de senha e `README.md`; não alterar nomes de tabelas, rotas ou variáveis do backend.
5. **ESTADOS E FAIXAS:** Toda lista e KPI precisa de: carregando (skeleton), vazio (orienta a próxima ação, com o Leon), erro (explica + oferece "Tentar novamente"), preenchido, e success. Faixas reais: 0 registros (usuário novo) até dezenas de lançamentos; valores de R$ 0,00 a R$ 999.999.999.999,99.
6. **INTERAÇÃO E LAYOUT:** Sidebar em carvão (`#2F2524`) com listra laranja no item ativo, logo Leon (símbolo + wordmark) no topo, colapsável em drawer no mobile com botão de menu persistente; navegação com `aria-current="page"`; `<dialog>` nativo com foco preso e retorno ao gatilho; um botão primário laranja por tela (texto carvão, sombra dura estilo adesivo `0 3px 0` que "afunda" no clique); ações destrutivas sempre com confirmação; validação inline no `blur`/`submit` com `aria-describedby`; transições de 150–220 ms só para mudança de estado.
7. **RESTRIÇÕES:** WCAG 2.1 AA (contraste ≥4.5:1, alvos ≥24 px com espaçamento ou ≥44 px, teclado completo), `prefers-reduced-motion`, sem CDN de fontes (CSP não permite `font-src` externo — baixar Fraunces/Instrument Sans/Caveat em `.woff2` e servir localmente), textos em pt-BR, nomes de arquivo em português conforme o padrão existente.

### Direção visual — resumo (detalhamento em `docs/design/identidade-visual.md`)

- **Paleta (extraída dos swatches do mascote):** papel `#F4EEE7` · superfície `#FFFDFA` · carvão `#2F2524` · laranja tigre `#E58133` (ação/seleção/foco; texto sempre carvão, 5,33:1) · laranja texto `#9A4A12` · pêssego `#EDC9A9` · marrom madeira `#5F3624` · oliva `#657431` (ícones/gráficos) e `#4A5623` (texto de sucesso/receita, 6,89:1) · despesa `#B3402F` · aviso `#8A5A10`. Bloco `:root` pronto em §11 da especificação de identidade.
- **Tipografia:** Fraunces 600/700 (títulos e número-herói do saldo) + Instrument Sans 400–700 (interface e dados, `tabular-nums`) + Caveat 500–600 (somente balões do Leon). O wordmark "Leon" é um SVG próprio, gordo e arredondado (estilo Duolingo), não depende de fonte instalada. Escala fixa 12→44 px; sem ALL-CAPS em toda seção; sem eyebrow acima de título.
- **Marca (estilo Duolingo):** símbolo = rosto frontal do Leon em close, olhos grandes e expressivos, contorno externo grosso arredondado, preenchimento flat laranja com focinho pêssego, listras carvão e íris oliva; container quadrado arredondado laranja para app icon/favicon; wordmark "Leon" em letras gordas e arredondadas em SVG. Regras completas em §7 da identidade. Não copiar elementos do Duo (coruja, verde, bico).
- **Linguagem gráfica:** listra laranja como indicador ativo; rabiscos oliva (coração/seta/riscos) só em ilustrações; balões/diálogos com canto "de fala" (6 px em um canto, 16–20 px nos demais); papel com grão sutil; divisores tracejados; selos/carimbos só em destaques; ícones SVG próprios (traço 2 px arredondado) substituindo glifos Unicode; sombra dura deslocada (adesivo) apenas em botão primário e ícone-herói.
- **Mascote Leon:** máx. 1 pose grande por tela (login, dashboard, estados vazios/erro/sucesso); símbolo/avatar 40–48 px na sidebar; nunca em tabelas densas nem como avatar do usuário; assets produzidos na Task 2 (`frontend/assets/mascote/leon-*.svg`, `frontend/assets/logo/*.svg`).
- **Princípios:** (1) números são o conteúdo principal — o resto é moldura silenciosa; (2) cor só comunica estado ou ação (60/30/10); (3) uma decisão por tela; (4) estados vazios/erro ensinam o próximo passo com a voz do Leon; (5) nenhuma informação duplicada na mesma dobra; (6) o mascote orienta, não decora.
- **Anti-goals / "Refuse":** grid de cards idênticos com ícone+título+texto, hero-metric template, eyebrow/kicker em toda seção, indicadores numerados `01/02/03`, modais para tarefas simples, ícones Unicode em elementos interativos, barra colorida lateral em card, `alert()` como feedback, gradientes decorativos, estética de aposta/"Tigrinho", infantilização com emojis, cópia visual do Duolingo.

---

## 3. Arquitetura-alvo (estrutura de arquivos)

```
frontend/
  index.html, recuperar-senha.html, redefinir-senha.html   # auth (mantidos)
  css/
    tokens.css          # variáveis semânticas de cor, tipo, espaço, raio, sombra, motion
    base.css            # reset, tipografia, foco, seleção, scrollbar, reduced-motion
    layout.css          # .layout, sidebar/drawer, topo, conteúdo, breakpoints únicos
    components.css      # botões, campos, tabelas, badges, estados, skeletons, diálogos
  js/
    api.js              # requisicao(url, {method, body}) → 401 redirect "/", erro padronizado
    formatacao.js       # moedaBRL(), dataBR(), escaparHTML(), numeroMonetario()
    shell.js            # renderiza sidebar/topo a partir de data-pagina, aria-current, menu mobile
    dialogos.js         # abreDialogo/fechaDialogo sobre <dialog> com retorno de foco
    estados.js          # skeleton(), estadoVazio(), estadoErro() com ação "Tentar novamente"
    modulos/
      dashboard.js, contas.js, movimentacoes.js, cartoes.js,
      assinaturas.js, investimentos.js, metas.js, noticias.js, relatorios.js
  assets/
    fonts/              # Fraunces, Instrument Sans, Caveat (.woff2 OFL, self-hosted)
    logo/               # leon-wordmark.svg, leon-favicon.svg
    icones/             # SVGs traço 2px (navegação e ações)
    mascote/            # leon-logo.svg, leon-avatar.svg, leon-hero.svg, leon-vazio.svg, leon-erro.svg, ...
  dashboard.html, contas.html, ...   # HTML enxuto: <shell>, <main>, <dialog>
PRODUCT.md                           # impeccable: init — verdade do produto
DESIGN.md                            # impeccable: document — tokens normativos
docs/design/identidade-visual.md     # especificação da marca/mascote (fonte da direção visual)
```

**Contratos estáveis (definidos antes dos módulos):**
- `requisicao(caminho, opcoes = {})`: sempre `credentials: "same-origin"`; em 401 faz `window.location.replace("/")`; lança `ErroApi` com `.mensagem` vinda de `erro`/`mensagem` do JSON.
- `moedaBRL(valor)`, `dataBR(valor)`, `escaparHTML(valor)`, `numeroMonetario(texto)`: funções puras, testáveis em Node.
- `abrirDialogo(dialogo, {focoInicial})` / `fecharDialogo(dialogo)`: usam `dialog.showModal()`/`close()`, com fallback para navegadores sem `<dialog>` e restauração de foco no gatilho.
- `estadoVazio(container, {titulo, descricao, acao})`, `estadoErro(container, {mensagem, aoTentar})`, `skeleton(container, linhas)`.
- `montarShell(paginaAtiva, nomeUsuario)`: gera `<aside>` + `<header>` com `aria-current="page"` e botão de menu no mobile.

---

## 4. Plano de execução (tarefas)

> Ordem deliberada: fundação → assets da marca → shell → componentes → módulos por risco/valor → verificação. Cada tarefa deixa a aplicação executável e testável.

### Global Constraints
- Sem mudanças em `backend/`, `database.sql` ou contratos JSON.
- Sem dependências npm de runtime; única devDependency nova aprovada: `@playwright/test` para os testes E2E (`npm run test:e2e`). CSP existente permanece (`scriptSrc` `'self'` + jsDelivr; `imgSrc` `'self'`, `data:`, `https:`; fontes self-hosted em `font-src 'self'`).
- Direção visual obrigatória: `docs/design/identidade-visual.md` (paleta do mascote, Fraunces/Instrument Sans/Caveat self-hosted, ícones SVG próprios, Leon como guia). Nenhuma cor hard-coded fora de `tokens.css`.
- Todos os textos em pt-BR; nomes de identificadores e arquivos seguem o padrão atual em português.
- Contraste WCAG AA ≥4.5:1 para texto normal; `prefers-reduced-motion` respeitado.
- Zero `alert()` no código final; zero `login.html`; toda requisição usa `credentials: "same-origin"`.
- Assets do mascote e logotipo: produzidos na **Task 2** (`frontend/assets/{mascote,logo,icones}/`), sem recortes improvisados na entrega final; as tasks seguintes consomem esses SVGs.

### Review Focus (5 modos de falha mais prováveis, com teste designado)
1. **Sessão expirada em qualquer página** → teste: `api.js` com 401 redireciona para `/` (Task 1).
2. **Foco preso/perdido ao abrir e fechar diálogos, incluindo Escape** → teste Playwright de teclado (Task 4).
3. **Tela estreita (360 px) com tabela larga ou sidebar intrusiva** → teste Playwright de overflow horizontal e alvos ≥24 px (Tasks 5 e 6–11).
4. **Dados do usuário com caracteres especiais (`<script>`, `&`, aspas) em descrições/nomes** → teste de `escaparHTML()` com payload (Task 1) + verificação de que nenhum módulo injeta texto sem escape (Task 12).
5. **Estados de carregamento, vazio e erro sem "R$ 0,00" enganoso nem botão travado** → teste Playwright interceptando `/api/*` com delay, `[]` e 500 (Tasks 5 e 12).

---

### Task 1: Fundação de utilitários e design tokens
**Files:**
- Create: `frontend/css/tokens.css` (bloco `:root` de §11 de `docs/design/identidade-visual.md`), `frontend/js/formatacao.js`, `frontend/js/api.js`, `test/frontend-utils.test.js`
- Create (assets estáticos, se aprovados): `frontend/assets/fonts/{fraunces-600,instrument-sans-400,instrument-sans-600,caveat-600}.woff2` + declarações `@font-face` em `base.css` (Task 3)
- Modify: `package.json` (incluir `frontend/js/*.js` no `npm test` se necessário)

**Interfaces:**
- Produces: `moedaBRL`, `dataBR`, `escaparHTML`, `numeroMonetario` (em `formatacao.js`, exportados em `globalThis.MF` para compatibilidade com `<script>` clássico); `requisicao(caminho, opcoes)` (em `api.js`, `globalThis.MF.requisicao`); variáveis de `tokens.css` (`--cor-papel`, `--cor-carvao`, `--cor-tigre`, `--cor-erva`, `--cor-despesa`, `--cor-foco`, `--fonte-display`, `--fonte-ui`, `--fonte-mao`, `--espaco-*`, `--raio-*`, `--sombra-*`, `--duracao-*`).

- [x] **Step 1: Escrever testes failing** em `test/frontend-utils.test.js` cobrindo: `escaparHTML('<img src=x onerror=alert(1)>')`, `moedaBRL(1234.5) === "R$ 1.234,50"`, `numeroMonetario("1.234,50") === 1234.5`, `requisicao` com resposta 401 chamando `location.replace("/")`, e presença dos tokens obrigatórios (`--cor-tigre: #E58133`, `--cor-carvao: #2F2524`, `--fonte-display` contendo `Fraunces`).
- [x] **Step 2: Rodar `npm test` e confirmar FAIL** por funções/tokens inexistentes.
- [x] **Step 3: Implementar `formatacao.js`, `api.js` e `tokens.css`** conforme `docs/design/identidade-visual.md`; `api.js` usa `credentials: "same-origin"` e lê `erro ?? mensagem` do JSON; baixar as fontes OFL em `.woff2` para `frontend/assets/fonts/` e conferir `@font-face` com fallbacks.
- [x] **Step 4: Rodar `npm test` e confirmar PASS** + `node --check` nos arquivos novos + validar os pares de contraste da tabela de §3 da identidade.
- [x] **Step 5: Commit** `refactor(front): adiciona tokens do mascote e utilitários compartilhados`.

### Task 2: Assets da marca Leon (mascote, logotipo e ícones em SVG)
**Files:**
- Create: `frontend/assets/mascote/leon-logo.svg`, `leon-avatar.svg`, `leon-hero.svg`, `leon-boas-vindas.svg`, `leon-vazio.svg`, `leon-erro.svg`, `leon-sucesso.svg`, `leon-carregando.svg`, `leon-dica.svg`
- Create: `frontend/assets/logo/leon-wordmark.svg`, `leon-favicon.svg`
- Create: `frontend/assets/icones/*.svg` (9 ícones de navegação + ícones de ação: adicionar, editar, excluir, fechar, check, alerta, seta)
- Create: `test/frontend-assets.test.js`, `docs/design/folha-de-assets.html` (galeria temporária para inspeção visual)
- Referência obrigatória: `docs/design/identidade-visual.md` §6, §7 e §8; arte-base `docs/design/referencias/tigre-mascote.jpeg`.

**Interfaces:**
- Produces: SVGs otimizados com `viewBox`, sem `<script>`, sem estilos externos; `leon-logo.svg` e `leon-avatar.svg` legíveis em 16/32/48/180 px; `leon-wordmark.svg` (wordmark "Leon" gordo e arredondado, carvão ou `currentColor`); ícones com traço arredondado 2 px e `currentColor`.

- [x] **Step 1: Teste failing** em `test/frontend-assets.test.js` verificando que todos os arquivos listados existem, são `<svg` com `viewBox`, não contêm `<script`/`onload=`, e que o símbolo/favicon usam a paleta aprovada (`#E58133`, `#2F2524`, `#EDC9A9`, `#657431`).
- [x] **Step 2: Rodar `npm test` → FAIL** por arquivos ausentes.
- [x] **Step 3: Produzir os SVGs** a partir da folha do mascote: (a) **símbolo/logotipo estilo Duolingo** — rosto frontal do Leon com olhos grandes, listras, contorno externo grosso e arredondado, preenchimento flat; gravata/camisa apenas em tamanhos ≥64 px; versão simplificada para 16–32 px; container quadrado arredondado laranja no favicon; (b) **wordmark "Leon"** desenhado em vetor (letras gordas, geométricas, arredondadas, sem depender de fonte instalada); (c) **8 poses** (`hero`, `boas-vindas`, `vazio`, `erro`, `sucesso`, `carregando`, `dica`, `avatar`) no mesmo modelo-base, com traço flat e contorno arredondado; (d) **ícones** de navegação/ação com traço 2 px `round`; otimizar os SVGs (sem metadados, coordenadas com 2 casas no máximo).
- [x] **Step 4: Conferir visualmente** abrindo `docs/design/folha-de-assets.html` em 16/32/48/180/280 px, em fundo papel e em fundo carvão; rodar `npm test` → PASS e `node --check` dos scripts de teste. Verificar que nenhum traço usa cor fora dos tokens (exceto `#FFFDFA`).
- [x] **Step 5: Commit** `feat(front): produz assets da marca Leon e icones`.

### Task 3: Shell único (sidebar + topo + menu mobile)
**Files:**
- Create: `frontend/js/shell.js`, `frontend/css/layout.css`
- Modify: `frontend/css/base.css` (já criado com `@font-face` na Task 1; adicionar reset, tipografia base, foco, seleção, scrollbar e reduced-motion)
- Modify: as 9 páginas internas `.html` (substituir `<aside>` e `<header>` por `<div id="shell"></div>` + `data-pagina="..."`), remover duplicação dos `<link>` específicos em favor de `tokens.css` + `base.css` + `layout.css` + CSS do módulo.
- Test: `test/frontend-shell.test.js`

**Interfaces:**
- Consumes: `globalThis.MF.requisicao` (Task 1), tokens/`@font-face` (Task 1) e assets da marca (Task 2).
- Produces: `montarShell({pagina, titulo, subtitulo, usuario})`, `data-pagina` por página, `<button id="btnMenu" aria-expanded aria-controls="menuPrincipal">`, `<nav id="menuPrincipal" aria-label="Menu principal">`, `aria-current="page"` no link ativo, ícones SVG inline com `aria-hidden="true"`, logo Leon (símbolo + wordmark em SVG) na sidebar, rebranding de `<title>` e cabeçalhos para "Leon · Finanças pessoais".

- [x] **Step 1: Teste failing** verificando que o HTML gerado por `montarShell` contém exatamente 9 links, `aria-current="page"` no item correto, nenhum glifo Unicode de navegação, classes da sidebar em carvão com indicador laranja, logo `leon-logo.svg`/`leon-wordmark.svg`, e nenhuma ocorrência de "Minha Gestão"/"CONTROLE FINANCEIRO" no HTML.
- [x] **Step 2: Rodar `npm test` → FAIL.**
- [x] **Step 3: Implementar `shell.js`, `base.css`, `layout.css`** (sidebar carvão `#2F2524` com listra laranja `#E58133` no ativo, 232 px; ≤900 px vira drawer com overlay, `aria-expanded`, Escape fecha, foco retorna ao botão; fontes Fraunces/Instrument Sans/Caveat self-hosted; foco laranja visível em todos os interativos; `:root` com tokens da identidade; logo Leon com símbolo + wordmark e descritor "Finanças pessoais" oculto em telas estreitas).
- [x] **Step 4: Aplicar nas 9 páginas HTML** preservando `<main>` e os `<script>`/`<dialog>` de cada módulo; atualizar `<title>` (ex.: "Dashboard | Leon"), `theme-color` para `#2F2524` e favicon `leon-favicon.svg`; rodar `npm test` → PASS e `node --check`.
- [x] **Step 5: Commit** `refactor(front): marca Leon e navegacao unificada`.

### Task 4: Componentes compartilhados + diálogos acessíveis
**Files:**
- Create: `frontend/js/dialogos.js`, `frontend/js/estados.js`, `frontend/css/components.css`, `frontend/assets/icones/*.svg` (ou registro SVG inline em `shell.js`)
- Test: `test/frontend-dialogos.test.js` (jsdom-free, simulando `showModal`/`close`), `tests-e2e/dialogos.spec.js` (Playwright)

**Interfaces:**
- Produces: `abrirDialogo(dialogo, {focoInicial})`, `fecharDialogo(dialogo)`, `estadoVazio`, `estadoErro`, `skeleton`, `confirmarAcao({titulo, descricao, rotuloConfirmar})`.
- Consumes: tokens (Task 1), slot de ilustração do Leon (`<img src="assets/mascote/leon-*.svg" alt="" aria-hidden="true">`).

- [x] **Step 1: Escrever testes unitários e Playwright** para: abrir diálogo move foco ao primeiro campo, Tab permanece dentro, Escape fecha e devolve foco ao botão de origem; `estadoErro` renderiza botão "Tentar novamente" que dispara callback e usa o tom de voz do Leon ("Não consegui carregar seus dados agora.").
- [x] **Step 2: Rodar testes → FAIL.**
- [x] **Step 3: Implementar `dialogos.js` e `estados.js`** usando `<dialog>.showModal()` com fallback; `components.css` define `.btn-primario` (laranja com texto carvão), `.btn-secundario/.btn-perigo`, `.campo` (borda `#8B7A6D`), `.tabela`, `.badge`, `.skeleton`, `.estado-vazio/.estado-erro` (com espaço de ilustração do Leon), diálogo com raio 20 px e canto 6 px "de balão", todos com estados hover/focus/disabled/loading/error.
- [x] **Step 4: Rodar testes → PASS.**
- [x] **Step 5: Commit** `refactor(front): componentes e dialogos acessiveis`.

### Task 5: Dashboard — hierarquia e eliminação de duplicidade
**Files:**
- Modify: `frontend/dashboard.html`, `frontend/modulos/dashboard.js`, `frontend/css/modulos/dashboard.css`
- Test: `tests-e2e/dashboard.spec.js`
- Depende de: assets `leon-boas-vindas.svg`/`leon-vazio.svg` (ou placeholder recortado da folha) e fontes (Task 1).

- [x] **Step 1: Teste Playwright failing:** com `/api/dashboard` retardado, não deve exibir `R$ 0,00` enquanto carrega; após responder `{saldo_total: 0, receitas_mes: 0, despesas_mes: 0, ...}` com lista vazia, receitas/despesas não aparecem duplicadas na mesma dobra; `alert` nunca é chamado em erro 500 (mostra `estadoErro` + "Tentar novamente").
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar dashboard:** saudação com slot do Leon (`leon-boas-vindas`, 1 por tela); saldo como número-herói em Fraunces tabular com listra laranja + 3 indicadores secundários; remover "Resumo financeiro" redundante; substituir "Últimas movimentações" por lista com skeleton/estado vazio no tom do Leon ("Seu caderno está em branco." + link para `movimentacoes.html`); substituir `alert()` por `estadoErro`; `formatarDinheiro` → `MF.moedaBRL`; `carregarDashboard` → `MF.requisicao`.
- [x] **Step 4: Verificar em 1440 px, 768 px e 360 px (screenshot + console sem erros) → PASS.**
- [x] **Step 5: Commit** `refactor(front): dashboard com hierarquia e estados`.

### Task 6: Contas e Movimentações (fluxo principal de registro)
**Files:**
- Modify: `frontend/contas.html`, `frontend/contas.js`, `frontend/contas.css`, `frontend/movimentacoes.html`, `frontend/movimentacoes.js`, `frontend/movimentacoes.css`
- Test: `tests-e2e/movimentacoes.spec.js`

- [x] **Step 1: Teste Playwright failing:** abrir "Nova movimentação", submeter sem descrição/valor → mensagem inline associada por `aria-describedby`, sem `alert`; com API 500 → mensagem de erro recuperável e formulário preservado; tabela em 360 px sem rolagem horizontal.
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar:** `MF.requisicao`, `MF.moedaBRL`, `MF.estados`, `MF.dialogos`; validação inline; `aria-live="polite"` único para status; responsividade estrutural da tabela (cartões empilhados ≤600 px); estados vazios com ação.
- [x] **Step 4: Verificar fluxo completo (criar → listar → editar → excluir com confirmação) → PASS.**
- [x] **Step 5: Commit** `refactor(front): contas e movimentacoes`.

### Task 7: Cartões e compras parceladas
**Files:**
- Modify: `frontend/cartoes.html`, `frontend/cartoes.js`, `frontend/cartoes.css`
- Test: `tests-e2e/cartoes.spec.js`

- [x] **Step 1: Teste Playwright failing:** "Nova compra" sem cartão ativo não usa `alert()`, exibe estado orientador inline com link para cadastro; diálogo de compra prende foco; prévia de parcela atualiza sem recarregar; fatura vazia mostra estado vazio.
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar** para `MF.*`, auditar os 15 pontos de `innerHTML` e garantir escape de todo dado do usuário (`MF.escaparHTML` ou DOM API), unificar abertura/fechamento dos 4 modais em `MF.abrirDialogo`/`fecharDialogo`, aplicar tokens e `components.css`.
- [x] **Step 4: Verificar fluxos cartão/compra/fatura/pagamento em desktop e mobile → PASS.**
- [x] **Step 5: Commit** `refactor(front): cartoes e compras`.

### Task 8: Assinaturas
**Files:**
- Modify: `frontend/assinaturas.html`, `frontend/assinaturas.js`, `frontend/assinaturas.css`
- Test: `tests-e2e/assinaturas.spec.js`

- [x] **Step 1: Teste Playwright failing:** assinatura pausada por falha exibe `ultimo_erro` com contraste AA e texto de recuperação; criar/editar/pausar/reativar mantêm foco e confirmam por status `aria-live`; diálogo prende foco.
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar** para `MF.*`, escapar `ultimo_erro` e `nome`/`descricao`, substituir `alert()` por `MF.estados.estadoErro`, aplicar tokens e badges de estado padronizados.
- [x] **Step 4: Rodar → PASS.**
- [x] **Step 5: Commit** `refactor(front): assinaturas`.

### Task 9: Investimentos e Metas
**Files:**
- Modify: `frontend/investimentos.html`, `frontend/investimentos.js`, `frontend/investimentos.css`, `frontend/metas.html`, `frontend/metas.js`, `frontend/metas.css`
- Test: `tests-e2e/investimentos-metas.spec.js`

- [x] **Step 1: Teste Playwright failing:** formulário com valor acima do permitido mostra erro inline; barra de progresso de meta tem `role="progressbar"` + `aria-valuenow/min/max`; metas concluídas e vazias têm estados distintos com próxima ação.
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar** para `MF.*`, substituir os 4 modais de metas e os de investimentos por `<dialog>` via `MF.dialogos`, escapar todos os dados injetados, tokens + componentes de progresso.
- [x] **Step 4: Rodar em 3 viewports → PASS.**
- [x] **Step 5: Commit** `refactor(front): investimentos e metas`.

### Task 10: Relatórios e Notícias
**Files:**
- Modify: `frontend/relatorios.html`, `frontend/relatorios.js`, `frontend/relatorios.css`, `frontend/noticias.html`, `frontend/noticias.js`, `frontend/noticias.css`
- Test: `tests-e2e/relatorios-noticias.spec.js`

- [x] **Step 1: Teste Playwright failing:** gráfico Chart.js possui alternativa textual / tabela de dados; filtros com zero resultado mostram estado vazio; falha na API de notícias mostra erro recuperável sem `alert`; imagens quebradas têm fallback sem quebrar o layout.
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar** para `MF.*`, manter CDN do Chart.js permitido pela CSP, aplicar tokens, estados e `aria-live`.
- [x] **Step 4: Rodar → PASS.**
- [x] **Step 5: Commit** `refactor(front): relatorios e noticias`.

### Task 11: Autenticação e recuperação de senha
**Files:**
- Modify: `frontend/index.html`, `frontend/script.js`, `frontend/style.css`, `frontend/recuperar-senha.html`, `frontend/recuperar-senha.js`, `frontend/redefinir-senha.html`, `frontend/redefinir-senha.js`
- Test: `tests-e2e/auth.spec.js`
- Depende de: `leon-hero.svg` (ou recorte da folha como placeholder), `tokens.css`/`base.css`/`components.css`, fontes self-hosted.
- Referência de design: `docs/design/identidade-visual.md` §7 e §8.

- [x] **Step 1: Teste Playwright failing:** alternar Login/Cadastro por teclado mantém foco e `aria-selected`; senha curta / e-mail inválido mostram validação inline; mensagens de status usam `role="status"` / `role="alert"`; `style.css` consome `tokens.css` e `components.css`; em ≥1024 px a tela é dividida com o `leon-hero` (decorativo, `alt=""`) e wordmark "Leon" com slogan "Instinto e método para o seu dinheiro."; em <1024 px o hero é ocultado e o formulário ocupa a largura.
- [x] **Step 2: Rodar → FAIL.**
- [x] **Step 3: Refatorar** mantendo os fluxos e endpoints existentes; `MF.requisicao` e tokens da identidade; aplicar o sprite de ícones, campos/styles de §9 e os textos de marca de §7.
- [x] **Step 4: Rodar → PASS.**
- [x] **Step 5: Commit** `refactor(front): identidade Leon nas telas de autenticacao`.

### Task 12: Limpeza final, documentação e gates de qualidade
**Files:**
- Create: `PRODUCT.md`, `DESIGN.md`, `tests-e2e/helpers.js`, `.github/workflows/frontend-checks.yml` (opcional)
- Modify: `README.md`, `package.json` (`scripts: test:e2e`, `lint:design`)

- [x] **Step 1: Remover CSS órfão e atualizar `README.md`** com a nova estrutura, a identidade Leon e como rodar os testes.
- [x] **Step 2: Escrever `PRODUCT.md` e `DESIGN.md`** (`impeccable:init` / `document`) consolidando `docs/design/identidade-visual.md`: propósito, voz do Leon, tokens normativos, regras de uso do mascote, escala tipográfica e padrões de componentes.
- [x] **Step 3: Rodar gates:** `npm test`, `npm run test:e2e`, `npx impeccable detect frontend/` e `npx impeccable detect http://localhost:3000` (quando o servidor estiver rodando); corrigir achados P0/P1.
- [x] **Step 4: Auditoria final** contra o `critique-rubric.md` (carga cognitiva + 10 heurísticas) e `audit.md` (A11y, performance, theming, responsividade), registrando pontuação antes/depois, e revisar a paleta/uso do mascote contra `diagnose`/`colorize` do Impeccable.
- [x] **Step 5: Commit** `docs(front): produto, design system e gates de qualidade`.

---

## 4.1 Registro de execução (26/12/2026)

- **Tasks 1–11 concluídas e commitadas** (fundação, assets, shell, componentes, dashboard, contas/movimentações, cartões/compras, assinaturas, investimentos/metas, relatórios/notícias, landing/auth).
- **Task 12:** CSS órfão removido (`dashboard.css` escopado em `.pagina-dashboard`; variáveis/hard-coded substituídos por tokens e `color-mix`), sobretítulos/eyebrows ALL-CAPS removidos de HTML/shell, criados `PRODUCT.md` e `DESIGN.md`, atualizado `README.md`.
- **Gates executados:**
  - `npm test` — 37/37 passando.
  - `npm run test:e2e` (Playwright, 3 viewports, `--workers=2`) — 126/126 passando.
  - `npx impeccable detect frontend/` — 0 achados P0/P1; restam apenas `warning`/`advisory` deliberados da identidade aprovada (paleta creme/papel e fontes Fraunces/Instrument Sans definidas em `identidade-visual.md`, listra laranja de marca em métricas/cartões, sombra dura de adesivo).
- **Auditoria final (antes → depois):**
  - Cores hard-coded fora de `tokens.css`: ~678 usos de hex / ~180 cores → 0.
  - Sidebar duplicada em 9 HTMLs → 1 shell único (`frontend/js/shell.js`).
  - Diálogos `<div class="modal-fundo">` sem foco preso → `<dialog>` via `MF.dialogos`.
  - `alert()` em 8 JS → 0; estados de carregando/vazio/erro/sucesso em todos os módulos.
  - Navegação mobile: sidebar que ocupava a dobra → drawer com overlay, Escape e retorno de foco.

---

## 5. Verificação e definição de pronto

- `npm test` (unitários de utilitários, shell, diálogos + testes existentes de schema/segurança) — 100% passando.
- `npm run test:e2e` (Playwright Chromium headless, 3 viewports: 360×780, 768×1024, 1440×900) — fluxos críticos e estados de erro/vazio sem `alert()`.
- `npx impeccable detect frontend/` e `detect http://localhost:3000` — sem achados P0/P1.
- Manual: navegação 100% por teclado (Tab/Shift+Tab/Escape), leitor de tela nos diálogos, contraste verificado, `prefers-reduced-motion: reduce`.
- Zero regressão funcional: todas as chamadas `/api/*` e respostas permanecem idênticas às atuais.

## 6. Decisões aprovadas

**Marca e identidade (25/12/2026):**
1. **Nome:** **Leon** é o nome único do produto e do mascote; "Minha Gestão" sai da interface.
2. **Logotipo:** marca baseada no mascote no **estilo Duolingo** — símbolo do rosto do Leon (olhos grandes, contorno grosso arredondado, flat laranja) + wordmark "Leon" gordo e arredondado em SVG (`docs/design/identidade-visual.md` §7).
3. **Fontes:** self-host das três famílias OFL — Fraunces, Instrument Sans, Caveat.
4. **Assets do mascote:** produção dos SVGs (símbolo, wordmark, favicon, 8 poses) e ícones incluída no plano como **Task 2**.
5. **Coruja da folha:** **não usar**; fica apenas a frase *"Aprender também é uma forma de evoluir"* nas dicas do Leon.

**Execução e ferramental:**
6. **Execução:** incremental (fundação → assets → shell → componentes → módulos → gates), com commit e verificação por tarefa.
7. **Testes E2E:** adicionar `@playwright/test` como devDependency (`npm run test:e2e`) em Chromium headless, 360×780 / 768×1024 / 1440×900.
