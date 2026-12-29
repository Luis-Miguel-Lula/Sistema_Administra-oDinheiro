# Identidade Visual — Leon$, o tigre de terno

**Status:** direção aprovada em 25/12/2026 (nome, marca, fontes e produção dos assets); pronta para entrar no plano de refatoração.
**Referência visual:** [`referencias/tigre-mascote.jpeg`](referencias/tigre-mascote.jpeg) (folha de concept do mascote).
**Conecta-se a:** `docs/superpowers/plans/2026-12-25-refatoracao-frontend.md` (Tasks 1–12).
**Metodologias aplicadas:** `pbakaus/impeccable` (*shape*, *Operate*, *craft floor*), `anthropics/skills` (*frontend-design*), `obra/superpowers` (*brainstorming*, *writing-plans*).

**Decisões aprovadas:** nome do mascote e do produto = **Leon$**; marca = **Leon$** com logotipo baseado no mascote no estilo Duolingo (símbolo = rosto do Leon$, wordmark gordo e arredondado); fontes = self-host das três famílias OFL (Fraunces, Instrument Sans, Caveat); produção dos SVGs do mascote e dos ícones incluída no plano (Task 2).

---

## 1. Leitura do mascote

O que a folha mostra, objetivamente:

- **Personagem:** filhote de tigre de pé, cabeça grande e expressiva, pelagem **laranja** (`#E3772C` / `#E58133`), juba e listras em **marrom-escuro** (`#5F3624`, sombra `#42241A`), focinho, orelha interna e barriga em **pêssego-creme** (`#EDC9A9`), olhos e rabiscos em **verde-oliva** (`#657431`).
- **Figurino:** terno completo em **carvão** (`#2F2524`) com camisa branca e gravata — o contraste entre o filhote fofo e o terno formal é o coração do personagem.
- **Poses na folha:** hero confiante (mãos nos bolsos), perfil caminhando, sentado de frente, de costas e dormindo. Expressão base: decidida, um sorriso leve.
- **Estilo de ilustração:** formas arredondadas e robustas, sombreamento chapado com poucos tons, contorno macio, rabiscos de caneta (corações, riscos de movimento, setas), fundo de **papel creme** (`#E3DAD3`–`#EDE7E0`) e o brasão de uma **coruja verde** com a frase *"Aprender também é uma forma de evoluir."*
- **Paleta oficial da folha (swatches):** `#E58133` laranja · `#5F3624` marrom · `#EDC9A9` pêssego · `#2F2524` carvão · `#657431` oliva.

> **Nota sobre a coruja:** o brasão de coruja aparece como elemento de "aprendizado" na folha de referência. Só será incorporado se a autoria for sua/do projeto; caso contrário, usamos apenas a ideia de *"aprender é evoluir"* como tom de voz e reservamos o espaço de marca para o próprio Leon$.

---

## 2. Conceito criativo

### North Star: **"O caderno de campo do tigre de terno"**

O produto é o caderno de planejamento de um consultor que veste terno, mas mantém o instinto de tigre: **papel quente e rabiscos à mão** (leveza, proximidade) + **números tabulares, réguas e precisão** (confiança, método). O mascote **Leon$** é o guia que acompanha o usuário — não é enfeite de tela: ele orienta estados vazios, erros, sucessos e dicas.

### Personalidade (3 palavras)
**Afiado · Caloroso · Destemido.**

### Nome da marca e do mascote
**Leon$** é, ao mesmo tempo, o nome do produto e do mascote — o personagem é a marca, como o Duo é a marca do Duolingo. Não há mais "Minha Gestão" na interface: onde antes aparecia a marca institucional, passa a aparecer **Leon$** com o descritor **Finanças pessoais**.

- **Por que funciona:** curto, internacional, fácil de falar e de lembrar; carrega o som de "leão" (coragem, liderança) e combina com o tigre de terno — um "leão de terno" que cuida do dinheiro com instinto e método.
- **Evitar:** "Tigrinho" — no Brasil o termo é fortemente associado a apostas/jogos de azar; contradiz o posicionamento de saúde financeira.
- **Assinatura de marca:** *"Leon$ — instinto e método para o seu dinheiro."*
- **Descritor:** "Finanças pessoais" (em Instrument Sans 500, ao lado do wordmark).

### Tom de voz (microcopy)
Fala como um amigo que entende de dinheiro, sem sermão e sem infantilizar:

1. **Direto e prático:** diz o que fazer em uma frase.
2. **Encorajador, sem culpa:** erros são do sistema, não do usuário ("Não consegui carregar suas contas agora. Vamos tentar de novo?").
3. **Leve, mas sóbrio:** um toque de humor ou afeto raro; nunca em erro financeiro, exclusão ou dívida.
4. **Ação explícita:** botões nomeiam o que acontece ("Registrar movimentação", "Pagar fatura"), e o retorno repete o verbo ("Movimentação registrada").

| Situação | Antes (atual) | Depois (tom Leon$) |
| --- | --- | --- |
| Lista vazia | "Nenhuma movimentação registrada." | **"Seu caderno está em branco."** Registre sua primeira movimentação e eu mostro como seu saldo fica. **[Registrar movimentação]** |
| Erro de API | `alert("Erro ao carregar o dashboard. Tente novamente.")` | **"Não consegui abrir seu painel agora."** Verifique sua conexão — seus dados continuam em segurança. **[Tentar novamente]** |
| Sucesso | (sem retorno) | **"Anotado!"** Movimentação registrada e saldo atualizado. |
| Sem cartão ativo | `alert("Cadastre um cartão ativo antes de registrar uma compra.")` | **"Ainda não tem um cartão ativo."** Cadastre um cartão para começar a lançar compras. **[Ir para Cartões]** |
| Dica de educação financeira | — | Balão do Leon$: *"Dica do Leon$: antes de parcelar, some as parcelas do mês e veja se cabe no seu resultado."* |

---

## 3. Paleta e tokens de cor

As cores da folha viram tokens semânticos de UI. Dois ajustes são necessários para acessibilidade: **(a)** o oliva `#657431` não chega a 4,5:1 sobre o papel (fica em 4,45:1), então textos em oliva usam `#4A5623`; **(b)** texto sobre o laranja é sempre `#2F2524` (carvão), nunca branco.

### Cores-base (herdadas do mascote)
| Token | Hex | Origem na folha | Uso |
| --- | --- | --- | --- |
| `--cor-papel` | `#F4EEE7` | papel `#E3DAD3`–`#EDE7E0` clareado | fundo da aplicação |
| `--cor-superficie` | `#FFFDFA` | camisa branca / papel | cartões, campos, diálogos |
| `--cor-carvao` | `#2F2524` | terno e swatch carvão | sidebar, títulos, texto, ação primária em contraste |
| `--cor-tigre` | `#E58133` | swatch laranja / pelagem | ação primária, seleção, foco, "listra" ativa |
| `--cor-tigre-escuro` | `#9A4A12` | pelagem sombreada | links/ícones laranja em texto sobre claro |
| `--cor-tigre-claro` | `#F6D9BF` | pêssego clareado | fundos de destaque suave |
| `--cor-madeira` | `#5F3624` | swatch marrom / juba | texto de apoio forte, títulos secundários |
| `--cor-pessego` | `#EDC9A9` | swatch pêssego / focinho | painéis de acolhimento, avatar, balões do Leon$ |
| `--cor-oliva` | `#657431` | swatch oliva / olhos | ícones, gráficos, preenchimento de sucesso (não texto pequeno) |
| `--cor-erva` | `#4A5623` | oliva aprofundado | texto de sucesso/receita, links de apoio |
| `--cor-borda` | `#E4D8CC` | papel sombreado | divisores e bordas decorativas |
| `--cor-borda-campo` | `#8B7A6D` | marrom acinzentado | borda de inputs/controles (≥3:1) |

### Semânticas
| Token | Hex | Fundo | Uso |
| --- | --- | --- | --- |
| `--cor-receita` | `#4A5623` | `--cor-receita-fundo: #E9EEDC` | entradas, sucesso, badges positivas |
| `--cor-despesa` | `#B3402F` | `--cor-despesa-fundo: #F7E3DC` | saídas, destrutivo, erro de formulário |
| `--cor-aviso` | `#8A5A10` | `--cor-aviso-fundo: #F7E8CF` | alertas, assinatura pausada por falha |
| `--cor-foco` | `#E58133` | — | anel de foco `2px` + `offset 2px` sobre qualquer superfície |
| `--cor-info` | `#5F3624` | `--cor-info-fundo: #F3E4D7` | avisos neutros, dicas |

### Regra de proporção (60/30/10)
**60%** papel/superfície · **30%** carvão/marrom (sidebar, títulos, texto) · **10%** laranja + oliva (ações, estados, listras). Laranja nunca é fundo de página nem preenche painéis; é **listra de tigre**: acento cirúrgico.

### Contrastes verificados (WCAG 2.1)
| Combinação | Razão | Nível |
| --- | --- | --- |
| `#2F2524` sobre `#FFFDFA` | 14,66:1 | AAA |
| `#2F2524` sobre `#F4EEE7` | 12,92:1 | AAA |
| `#F4EEE7` sobre `#2F2524` (sidebar) | 12,92:1 | AAA |
| `#2F2524` sobre botão `#E58133` | 5,33:1 | AA |
| `#E58133` como texto/ícone sobre `#2F2524` | 5,33:1 | AA |
| `#9A4A12` sobre `#F4EEE7` | 5,42:1 | AA |
| `#4A5623` sobre `#F4EEE7` | 6,89:1 | AA |
| `#B3402F` sobre `#F4EEE7` | 4,94:1 | AA |
| `#4A5623` sobre `#E9EEDC` | 6,70:1 | AA |
| `#B3402F` sobre `#F7E3DC` | 4,60:1 | AA |
| `#8A5A10` sobre `#F7E8CF` | 4,90:1 | AA |
| `#6B5A52` (texto suave) sobre `#F4EEE7` | 5,68:1 | AA |
| `#8B7A6D` (borda de campo) sobre `#FFFDFA` | 4,05:1 | ≥3:1 (não-texto) |

> O oliva original `#657431` **não** é usado em texto pequeno sobre papel (4,45:1). Branco sobre laranja jamais é usado (~2,7:1).

---

## 4. Tipografia

Três papéis, no máximo três famílias — todas **SIL OFL**, baixadas em `.woff2` e **self-hosted** em `frontend/assets/fonts/` (a CSP atual só permite fontes do próprio domínio):

| Papel | Família | Por quê | Fallback |
| --- | --- | --- | --- |
| Display / títulos e números de destaque | **Fraunces** (opsz, 600–700, *soft* ativado) | serifa expressiva e calorosa, com personalidade "editorial/caderno"; contrasta com a precisão do terno | Georgia, serif |
| Interface / corpo / dados | **Instrument Sans** (400–700) | sans humanista sóbria, com algarismos tabulares; não é a fonte-padrão "Inter" | "Segoe UI", system-ui, sans-serif |
| Anotação / balões do Leon$ | **Caveat** (500–600) | escrita à mão dos rabiscos da folha; uso restrito | "Comic Sans MS", cursive |

**Regras:**
- Valores monetários e datas: sempre `font-variant-numeric: tabular-nums`, peso 600 no valor principal, 400/500 em tabelas.
- Escala fixa (sem `clamp` fluido): 12 / 13 / 14 / 16 / 20 / 26 / 34 / 44 px. Títulos usam Fraunces 600/700 com `letter-spacing: -0.01em`; corpo 14–16 px / 1.55.
- **Sem** ALL-CAPS em sobretítulos de toda seção; sem "eyebrow" repetido acima de títulos.
- Fraunces só em títulos de página, números-herói (saldo) e nome da marca. Nunca em labels, botões, tabelas ou navegação.
- Alinhamento à esquerda; medida de texto corrido 60–75 caracteres. Números em tabelas alinhados à direita.
- `font-display: swap`, `<link rel="preload">` apenas para Fraunces 600 e Instrument Sans 400/600; `font-src 'self'` permanece.

---

## 5. Linguagem gráfica

Elementos tirados diretamente do traço do mascote, usados com disciplina (um ou dois por tela):

1. **A listra de tigre:** o indicador de item ativo (sidebar e abas) é uma faixa laranja de ponta arredondada, como uma listra, não um retângulo de fundo. Também marca o foco de seções e o topo de métricas em destaque.
2. **Rabiscos de caneta (oliva `#657431`):** coração, estrela, seta curva, riscos de movimento e brilhos. Aparecem somente em ilustrações e balões do Leon$, nunca em botões ou como ícones funcionais.
3. **Formas "de balão":** cantos arredondados generosos (16 px em painéis, 20 px em diálogos) com um canto propositalmente menor (6 px) em balões/dicas do Leon$, criando a sensação de fala.
4. **Papel como superfície:** fundo `--cor-papel` com textura de grão sutil (`feTurbulence`/SVG data-URI em opacidade ≤0,04) ou simples variação de tom; cartões `--cor-superficie` com **uma** borda de 1 px ou **uma** sombra suave, nunca ambas.
5. **A trena/linha do caderno:** divisores finos tracejados (`dashed 4 4`) em `--cor-borda`, como margem de caderno, para separar grupos de conteúdo (não entre cada linha de tabela).
6. **Selos/carimbos:** badges de status em formato de ticket/carimbo levemente inclinados (–2°) apenas em destaques (ex.: "Meta concluída!"), nunca em todos os cards.
7. **Sombra dura de adesivo (energia Duolingo):** em botões primários e no ícone-herói, usar `box-shadow: 0 3px 0 <tom mais escuro>` em vez de sombra difusa; no clique o botão desce (`translateY(2px)`) e a sombra encolhe. Em cartões/painéis, continua valendo a regra de uma borda fina **ou** uma sombra suave — nunca as duas.

**Anti-goals (o que a identidade não é):** verde corporativo genérico + papel neutro sem personagem; "fintech neon" (gradientes roxo/azul, glassmorphism); card grid idêntico com ícone+título+texto; mascote em excesso ou em CPF/dado sensível; infantilização com emojis, fontes *Comic* no corpo ou cores pastel em todo lugar; "Tigrinho"/estética de aposta.

---

## 6. Sistema de ícones

- Conjunto próprio de **SVG inline** com traço arredondado de **2 px** (2,5 px em 24 px), cantos `linecap/linejoin: round`, geometria levemente orgânica (assimetrias pequenas, como o traço à mão do mascote), cor `currentColor`.
- Grade 24×24, tamanhos 16/20/24/32 px. Traço em `--cor-madeira` ou `--cor-carvao`; item ativo pode herdar `--cor-tigre`.
- **Substituir** os glifos Unicode atuais (`⌂ ▤ ⇄ ▣ ↻ ↗ ▧ ▥ ◎`) por esses SVGs, todos com `aria-hidden="true"` e texto visível ao lado.
- Ícones de navegação: Início (caderno), Contas (carteira), Movimentações (setas duplas), Cartões (cartão), Assinaturas (recorrência), Investimentos (broto/seta), Notícias (jornal), Relatórios (gráfico), Metas (alvo).
- Ações destrutivas usam despesa `#B3402F`; sucesso/entrada usa `--cor-erva`.

---

## 7. Marca e assinatura (logotipo estilo Duolingo)

A marca abandona o lockup institucional "MG / Minha Gestão" e adota o modelo de **marca-personagem** (como Duolingo faz com o Duo): o rosto do Leon$ funciona como símbolo, o nome "Leon$" aparece em wordmark gordo e arredondado, e o conjunto tem energia **amigável, ousada e imediatamente reconhecível** — sem perder a sobriedade de um app de finanças.

### Anatomia do logotipo
| Peça | Descrição | Regras |
| --- | --- | --- |
| **Símbolo (rosto do Leon$)** | Cabeça frontal em close, olhos grandes com íris oliva `#657431`, pupilas carvão com brilho, listras marcadas na testa/bochecha, sorriso confiante; contorno externo grosso e arredondado em `#2F2524` (~3% da largura); preenchimento chapado laranja `#E58133` com focinho/pêssego `#EDC9A9`. | Vai dentro de um **container quadrado arredondado** (`border-radius: 26%`) laranja `#E58133` (app icon/favicon) ou direto sobre papel. A gravata/camisa só aparece a partir de 64 px; em 16–32 px, priorizar olhos + listras + contorno. |
| **Wordmark "Leon$"** | Letras gordas, geométricas e arredondadas (terminações arredondadas, "e" e "o" quase circulares, "L" com base larga), desenhadas sob medida em **SVG** (não depende de fonte instalada). Cor carvão `#2F2524` sobre papel ou papel `#FFFDFA` sobre carvão/laranja. | Sem itálico, sem sombra, sem gradiente, sem outline decorativo. O "L" pode ganhar uma listra laranja integrada na base como acento de marca. |
| **Descritor** | "Finanças pessoais" em Instrument Sans 500, `--cor-madeira`, caixa alta apenas na inicial. | Nunca maior que 40% da altura do wordmark; acompanha o wordmark no login e no material externo. |
| **Lockup horizontal** | `[símbolo 36–40 px] Leon$ · Finanças pessoais` | Respiro mínimo ao redor = 1/4 da altura do símbolo. Usado na sidebar (sobre carvão, wordmark em papel), login e README. |
| **Lockup vertical** | Símbolo grande acima do wordmark centralizados | Somente no login mobile, splash e materiais de divulgação. |

### Regras de estilo (o que faz parecer "estilo Duolingo", sem copiar o Duolingo)
- **Formas gordas e arredondadas:** tudo tem cantos generosos; nada de pontas finas ou ângulos retos no logo.
- **Flat com contraste forte:** cor sólida + contorno escuro grosso; sem 3D, textura, gradiente ou glassmorphism. A profundidade vem de sombra dura deslocada (tipo adesivo), ex.: `box-shadow: 0 4px 0 #2F2524` em botões/ícone de login.
- **Personagem expressivo:** olhos grandes são o ponto focal; emoções mudam sobrancelha, pálpebra e boca — mantendo o mesmo rosto base.
- **Uma cor-assinatura:** laranja `#E58133` é o "verde Duolingo" do Leon$; aparece no ícone, na ação primária e no indicador ativo.
- **Originalidade:** não usar coruja, penas, bico, verde-limão nem a silhueta do Duo; o nosso é tigre, laranja, de terno e gravata.

### Aplicações
- **App icon / favicon:** `frontend/assets/logo/leon-favicon.svg` — rosto em container laranja arredondado; PNGs 16/32/180/512 px quando necessário. Em 16 px, usar a versão simplificada (só olhos/listras/contorno).
- **Sidebar:** `leon-avatar.svg` (40 px) + wordmark SVG `leon-wordmark.svg` em `--cor-papel` sobre carvão; descritor oculto em larguras pequenas.
- **Login:** `leon-hero.svg` à direita (desktop) + lockup vertical com slogan; em mobile, símbolo + wordmark no topo do cartão.
- **Slogan:** "Instinto e método para o seu dinheiro." (principal) · "Seu dinheiro em boas mãos — e de terno." (login).
- **Coruja da folha:** pendente de confirmação de autoria — **padrão: não usar** como logotipo nem selo; o conceito "Aprender também é uma forma de evoluir" pode virar texto de dicas do Leon$ sem a coruja.

---

## 8. O mascote dentro do produto

### Matriz de emoções (a produzir a partir do concept — Task 2 do plano)
| Papel | Pose/expressão | Onde aparece |
| --- | --- | --- |
| `leon-logo` / `leon-avatar` | Rosto frontal em close, olhos grandes e expressivos, contorno grosso arredondado (estilo Duolingo); gravata/camisa só a partir de 64 px | Símbolo da marca, app icon, favicon, sidebar (40 px), login mobile |
| `leon-wordmark` | Wordmark "Leon$" gordo e arredondado em SVG (carvão ou papel) | Sidebar, login, README |
| `leon-hero` | Hero confiante, mãos nos bolsos (pose da folha) | Login/cadastro (ao lado do formulário em ≥1024 px) e onboarding inicial |
| `leon-boas-vindas` | Sentado de frente, acenando ou segurando um caderno | Cabeçalho do dashboard na primeira visita do dia (área da saudação, não ocupando dados) |
| `leon-vazio` | Pensativo com lupa, coçando a cabeça | Estados vazios (contas, movimentações, cartões, metas, assinaturas) |
| `leon-sucesso` | Polegar para cima / segurando um "pago" ou aspirando um café | Confirmação de cadastro, pagamento de fatura, meta concluída |
| `leon-erro` | Ajustando a gravata com expressão séria/curiosa | Erro de API/estado de falha (sempre com botão "Tentar novamente") |
| `leon-carregando` | Caminhando em ritmo (perfil da folha) | Skeleton/loading inicial do dashboard (estático ou ciclo curto de 3 quadros) |
| `leon-dica` | Apontando/segurando uma lâmpada | Cartão "Dica do Leon$" (máx. 1 por página, dispensável) |

### Regras de uso
- **Estilo de traço (herdado do Duolingo):** ilustração flat, contornos externos grossos e arredondados (`stroke-linecap/linejoin: round`), olhos grandes como ponto focal, paleta fechada da folha, sem gradientes/3D/texturas. As poses são construídas sobre o mesmo modelo-base para o Leon$ ser reconhecível em qualquer uma.
- **Dosagem:** no máximo **um** Leon$ grande por tela/dobra; nos demais pontos, apenas avatar/ícone pequeno. Tabelas densas, formulários e gráficos **não** recebem o mascote no meio.
- **Tamanhos:** hero 180–280 px; estado vazio 120–160 px; símbolo/avatar 40–48 px; favicon 16/32 px. **Área de respiro:** 1 largura média de listra (~24 px em 1024 px de arte) ao redor.
- **Não fazer:** recolorir o terno ou os olhos; mudar a proporção cabeça/corpo; rotacionar além de ±8°; recortar orelhas ou cauda; aplicar sombra/3D/gradiente; colocar sobre foto ou cor de baixo contraste; usar em avisos de risco/dívida com semblante divertido; imitar elementos do Duo (coruja/verde/bico).
- **Acessibilidade:** ilustrações decorativas levam `alt=""` + `aria-hidden="true"`; quando o estado depende do texto, o texto vem sempre junto (o mascote nunca é a única indicação de erro/vazio/sucesso). Balões de fala usam `role="note"` ou texto visível com contraste AA. Em `prefers-reduced-motion`, nenhum quadro de animação.
- **Assets e nomes:** `frontend/assets/mascote/leon-logo.svg`, `leon-avatar.svg`, `leon-hero.svg`, `leon-boas-vindas.svg`, `leon-vazio.svg`, `leon-erro.svg`, `leon-sucesso.svg`, `leon-carregando.svg`, `leon-dica.svg`; `frontend/assets/logo/leon-wordmark.svg`, `leon-favicon.svg`; `frontend/assets/icones/*.svg`. A produção faz parte do plano (**Task 2**); o símbolo e o wordmark devem ser desenhados em vetor a partir da folha, mantendo o personagem reconhecível.

---

## 9. Componentes-chave (reskin)

- **Sidebar:** fundo `--cor-carvao`, texto `--cor-papel` (itens inativos em `#D8CCC2`, 8,9:1), ícones SVG traço 2 px, item ativo com listra laranja à esquerda + texto branco; topo com logo Leon$ (`leon-avatar.svg` + `leon-wordmark.svg` em `--cor-papel` + descritor "Finanças pessoais" oculto em telas estreitas); rodapé com botão "Sair" discreto. No mobile vira drawer (mesma paleta).
- **Topo:** título em Fraunces 600 (26–34 px) sobre papel, subtítulo 14 px `#6B5A52`, saudação do usuário com avatar/iniciais (não usar o Leon$ como avatar do usuário).
- **KPIs:** saldo como número-herói em Fraunces 600 tabular (34–44 px), sem card ou em painel de papel com listra laranja no topo; receitas/despesas/resultado em 3 blocos secundários com ponto de cor (oliva/despesa/neutro) e texto.
- **Botões:** primário laranja `#E58133` com texto carvão `#2F2524`, raio 12 px, peso 700 e sombra dura `0 3px 0 #B65E1E` (hover `#D5742A`, active desce 2 px e some a sombra), ecoando o botão "empurrável" do Duolingo; secundário papel/superfície com borda `#8B7A6D` e texto carvão; destrutivo `#B3402F` com texto branco; foco sempre anel laranja `2 px` + offset `2 px` (sobre laranja, anel carvão).
- **Campos:** fundo `#FFFDFA`, borda `#8B7A6D`, raio 10 px; foco borda carvão + anel laranja; erro borda `#B3402F` + mensagem com ícone e `aria-describedby`; `::placeholder` em `#6B5A52` (não mais claro).
- **Tabelas:** cabeçalho sem fundo pesado, texto 12 px Instrument Sans 600 `#5F3624`, divisores tracejados; linhas com hover `#F9F4EE`; valores à direita com tabular; ≤600 px viram cartões empilhados (sem scroll horizontal).
- **Badges:** pílula/retângulo 6 px com fundo semântico suave (`--cor-*-fundo`) e texto correspondente; status de assinatura/cartão/meta sempre com o mesmo vocabulário de cor.
- **Diálogos:** `<dialog>` nativo, fundo `#FFFDFA`, raio 20 px (canto superior esquerdo 6 px "de balão"), título Fraunces 20 px, ações à direita; fundo escurecido em `rgba(47,37,36,.55)`.
- **Estados:** skeleton em `#EDE3D9` com shimmer discreto (desligado em reduced-motion); vazio = Leon$ + título Fraunces + 1 frase + botão primário; erro = Leon$ sério + mensagem sem culpa + "Tentar novamente"; sucesso = toast carvão com listra oliva ou laranja e ícone de check.

---

## 10. Movimento

- **Duração:** 150–220 ms para hover/foco/abertura de estados; `cubic-bezier(.2,.8,.2,1)`.
- **Momento autoral único:** no login e na primeira carga do dashboard, os rabiscos de caneta (seta/coração) e a listra laranja se desenham uma vez (`stroke-dashoffset` / `scaleX`), duração ≤500 ms. Nunca repetir em cada seção.
- **Feedback:** botões mudam pressionando (`translateY(2px)`, sombra dura encolhe), skeleton pulsa, o Leon$ de carregamento dá 2–3 passos e para. Sem animação em loop infinito em tabelas.
- **Micro-interações de marca:** o ícone-herói e o avatar do Leon$ podem fazer um "quique" curto (≈180 ms, `scale 1 → 1.04 → 1`) em sucesso; nunca em erro, dívida ou exclusão.
- **`prefers-reduced-motion: reduce`:** remove desenho, pulso e transições não essenciais; estados continuam legíveis.

---

## 11. Handoff técnico — tokens CSS

```css
:root {
  /* Cores da marca (extraídas do mascote) */
  --cor-papel: #F4EEE7;
  --cor-superficie: #FFFDFA;
  --cor-papel-profundo: #EDE3D9;
  --cor-carvao: #2F2524;
  --cor-carvao-suave: #3C302E;
  --cor-tigre: #E58133;
  --cor-tigre-hover: #D5742A;
  --cor-tigre-ativo: #C26724;
  --cor-tigre-escuro: #9A4A12;
  --cor-tigre-claro: #F6D9BF;
  --cor-madeira: #5F3624;
  --cor-pessego: #EDC9A9;

  /* Texto */
  --cor-tinta: #2F2524;
  --cor-tinta-suave: #6B5A52;
  --cor-tinta-inversa: #FFFDFA;
  --cor-tinta-sidebar-inativa: #D8CCC2;

  /* Semânticas */
  --cor-oliva: #657431;
  --cor-erva: #4A5623;
  --cor-receita: #4A5623;
  --cor-receita-fundo: #E9EEDC;
  --cor-despesa: #B3402F;
  --cor-despesa-fundo: #F7E3DC;
  --cor-aviso: #8A5A10;
  --cor-aviso-fundo: #F7E8CF;
  --cor-info: #5F3624;
  --cor-info-fundo: #F3E4D7;

  /* Superfícies e traço */
  --cor-borda: #E4D8CC;
  --cor-borda-campo: #8B7A6D;
  --cor-foco: #E58133;
  --cor-foco-sobre-laranja: #2F2524;

  /* Tipografia */
  --fonte-display: "Fraunces", Georgia, serif;
  --fonte-ui: "Instrument Sans", "Segoe UI", system-ui, sans-serif;
  --fonte-mao: "Caveat", "Segoe Script", cursive;
  --texto-xs: 0.75rem;  --texto-sm: 0.8125rem; --texto-md: 0.875rem;
  --texto-base: 1rem;   --texto-lg: 1.25rem;   --texto-xl: 1.625rem;
  --texto-2xl: 2.125rem; --texto-3xl: 2.75rem;

  /* Espaço, raio, sombra, movimento */
  --espaco-1: 4px;  --espaco-2: 8px;  --espaco-3: 12px; --espaco-4: 16px;
  --espaco-5: 24px; --espaco-6: 32px; --espaco-7: 48px;
  --raio-sm: 6px; --raio-controle: 10px; --raio-painel: 16px;
  --raio-dialogo: 20px; --raio-balao-menor: 6px; --raio-pilula: 999px;

  --sombra-1: 0 1px 2px rgba(47, 37, 36, 0.06), 0 6px 16px rgba(47, 37, 36, 0.05);
  --sombra-2: 0 2px 4px rgba(47, 37, 36, 0.08), 0 16px 32px rgba(47, 37, 36, 0.10);

  --duracao-rapida: 150ms;
  --duracao-media: 220ms;
  --easing-padrao: cubic-bezier(0.2, 0.8, 0.2, 1);
}
```

### O que muda no plano de refatoração
- **Task 1** cria `tokens.css` com este bloco e `formatacao.js`, e baixa as fontes Fraunces/Instrument Sans/Caveat `.woff2` para `frontend/assets/fonts/`.
- **Task 2** (nova) produz os SVGs da marca Leon$: símbolo/logotipo estilo Duolingo (§7), wordmark, favicon, 8 poses do mascote (§8) e o conjunto de ícones (§6), com teste de assets e folha de inspeção visual.
- **Task 3** (shell): sidebar carvão, indicador em listra laranja, logo Leon$ (símbolo + wordmark), ícones SVG próprios, fontes self-hosted e `font-src 'self'` preservado na CSP.
- **Task 4** (componentes/diálogos): raio de balão nos diálogos, novos tokens semânticos e estados com ilustrações do Leon$.
- **Task 5** (dashboard): saudação + Leon$ de boas-vindas no topo; número-herói do saldo em Fraunces; remoção de duplicidades conforme já planejado.
- **Task 11** (auth): tela dividida com `leon-hero` à direita em desktop e lockup símbolo+wordmark à esquerda; slogan conforme §7.
- **Tasks 6–10**: apenas consumir tokens/componentes/assets; nenhuma cor hard-coded nova.
- **Pré-requisito de assets:** resolvido pela Task 2; a fundação (Tasks 1–4) não depende dos assets finais para começar.

---

## 12. Decisões (situação)

**Aprovadas em 25/12/2026:**
1. **Nome:** Leon$ — nome único do produto e do mascote; "Minha Gestão" sai da interface.
2. **Logotipo:** marca-baseada-no-mascote no estilo Duolingo — símbolo do rosto do Leon$ + wordmark gordo e arredondado "Leon$" (§7).
3. **Fontes:** self-host das três famílias OFL (Fraunces, Instrument Sans, Caveat).
4. **Assets:** produção dos SVGs do mascote, logotipo, favicon e ícones incluída no plano (Task 2).

**Pendente:** nada — todas as decisões de identidade foram aprovadas em 25/12/2026.
- **Coruja da folha:** decisão = **não usar**. Fica apenas o texto *"Aprender também é uma forma de evoluir"* nas dicas do Leon$.
- **Execução:** incremental, com commit e verificação por tarefa.
- **E2E:** `@playwright/test` como devDependency (`npm run test:e2e`).
