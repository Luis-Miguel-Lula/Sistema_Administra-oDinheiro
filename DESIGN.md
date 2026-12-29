# DESIGN.md — Sistema de design Leon$

> Consolidado de `docs/design/identidade-visual.md`. Em caso de divergência,
> `docs/design/identidade-visual.md` e `frontend/css/tokens.css` prevalecem.

## Conceito

**"O caderno de campo do tigre de terno"** — papel quente e rabiscos à mão
(leveza, proximidade) + números tabulares, réguas e precisão (confiança,
método). A marca é **Leon$** (mascote + wordmark), sem "Minha Gestão" na
interface. Slogan: *"Instinto e método para o seu dinheiro."*

## Tokens normativos

Definidos em `frontend/css/tokens.css` (`:root`). **Nenhuma cor hard-coded fora
deste arquivo**; módulos usam apenas `var(--...)` e `color-mix()` derivado de
tokens.

### Cores

| Token | Valor | Uso |
| --- | --- | --- |
| `--cor-papel` | `#F4EEE7` | fundo da aplicação |
| `--cor-superficie` | `#FFFDFA` | cartões, campos, diálogos |
| `--cor-papel-profundo` | `#EDE3D9` | faixas e realces suaves |
| `--cor-carvao` | `#2F2524` | sidebar, títulos, texto, contorno |
| `--cor-carvao-suave` | `#3C302E` | superfícies escuras secundárias |
| `--cor-tigre` | `#E58133` | ação primária, foco, listra ativa |
| `--cor-tigre-hover` | `#D5742A` | hover da ação primária |
| `--cor-tigre-ativo` | `#C26724` | pressionado da ação primária |
| `--cor-tigre-escuro` | `#9A4A12` | links/ícones laranja em texto claro |
| `--cor-tigre-claro` | `#F6D9BF` | fundos de destaque quente |
| `--cor-madeira` | `#5F3624` | texto de apoio forte, ícones |
| `--cor-pessego` | `#EDC9A9` | acolhimento, balões do Leon$ |
| `--cor-tinta` | `#2F2524` | texto principal |
| `--cor-tinta-suave` | `#6B5A52` | texto secundário |
| `--cor-tinta-inversa` | `#FFFDFA` | texto sobre carvão |
| `--cor-tinta-sidebar-inativa` | `#D8CCC2` | itens inativos da sidebar |
| `--cor-oliva` | `#657431` | ícones, gráficos, preenchimento de sucesso |
| `--cor-erva` | `#4A5623` | texto de sucesso/receita |
| `--cor-receita` / `--cor-receita-fundo` | `#4A5623` / `#E9EEDC` | entradas, badges positivas |
| `--cor-despesa` / `--cor-despesa-fundo` | `#B3402F` / `#F7E3DC` | saídas, destrutivo, erros |
| `--cor-aviso` / `--cor-aviso-fundo` | `#8A5A10` / `#F7E8CF` | alertas, avisos |
| `--cor-info` / `--cor-info-fundo` | `#5F3624` / `#F3E4D7` | avisos neutros, dicas |
| `--cor-borda` | `#E4D8CC` | divisores e bordas decorativas |
| `--cor-borda-campo` | `#8B7A6D` | borda de inputs/controles (≥3:1) |
| `--cor-foco` | `#E58133` | anel de foco 2 px + offset 2 px |
| `--cor-foco-sobre-laranja` | `#2F2524` | foco sobre superfície laranja |

Regras:
- Texto sobre laranja é sempre carvão (`#2F2524`), nunca branco.
- `--cor-oliva` não é usado em texto pequeno sobre papel; use `--cor-erva`.
- Proporção 60/30/10: papel/superfície · carvão/marrom · laranja + oliva.

### Tipografia

| Token | Valor | Papel |
| --- | --- | --- |
| `--fonte-display` | `"Fraunces", Georgia, serif` | títulos, números-herói, marca |
| `--fonte-ui` | `"Instrument Sans", "Segoe UI", system-ui, sans-serif` | interface, corpo, dados |
| `--fonte-mao` | `"Caveat", "Segoe Script", cursive` | anotações/balões do Leon$ (restrito) |

Escala fixa: `--texto-xs` 12 px · `--texto-sm` 13 px · `--texto-md` 14 px ·
`--texto-base` 16 px · `--texto-lg` 20 px · `--texto-xl` 26 px · `--texto-2xl`
34 px · `--texto-3xl` 44 px.

Regras:
- Valores monetários e datas: `font-variant-numeric: tabular-nums`.
- Sem ALL-CAPS em sobretítulos de seção e sem "eyebrow" repetido.
- Fraunces nunca em labels, botões, tabelas ou navegação.
- Fontes self-hosted em `frontend/assets/fonts/*.woff2` (OFL, `font-display:
  swap`); fallback do sistema em cada token.

### Espaço, raio, sombra e movimento

- Espaço: `--espaco-1` 4 px · `--espaco-2` 8 px · `--espaco-3` 12 px ·
  `--espaco-4` 16 px · `--espaco-5` 24 px · `--espaco-6` 32 px · `--espaco-7`
  48 px.
- Raios: `--raio-sm` 6 px · `--raio-controle` 10 px · `--raio-painel` 16 px ·
  `--raio-dialogo` 20 px · `--raio-balao-menor` 6 px (canto "de fala") ·
  `--raio-pilula` 999 px.
- Sombras: `--sombra-1` (suave) e `--sombra-2` (diálogos). Botões primários usam
  sombra dura `0 3px 0 var(--cor-carvao)` que "afunda" no clique
  (`translateY(2px)`).
- Movimento: `--duracao-rapida` 150 ms · `--duracao-media` 220 ms ·
  `--easing-padrao` `cubic-bezier(0.2, 0.8, 0.2, 1)`. Em
  `prefers-reduced-motion: reduce`, animações e transições são desligadas.

## Arquitetura de CSS

Ordem de carregamento nas páginas internas:

1. `css/tokens.css` — variáveis (fonte da verdade).
2. `css/base.css` — `@font-face`, reset, foco visível, seleção, scrollbar,
   `[hidden]`, reduced-motion.
3. `css/components.css` — botões, campos, tabelas, badges, alertas, estados,
   skeletons, diálogos `<dialog>`, avisos.
4. `<modulo>.css` — estilos escopados em `body.pagina-<nome>`.
5. `css/layout.css` — shell, sidebar carvão 232 px, drawer ≤900 px, topo.

Páginas de autenticação usam `style.css`; a landing usa `landing.css`.

## Componentes e padrões

- **Shell único** (`js/shell.js`): monta sidebar, topo e drawer a partir de
  `data-pagina`, `data-titulo`, `data-subtitulo`. Sem sobretítulos/eyebrows
  em caixa alta acima de títulos. Sidebar
  carvão, item ativo com listra laranja e `aria-current="page"`, botão de menu
  no mobile (`aria-expanded`, Escape fecha, foco retorna).
- **Botões:** primário laranja com texto carvão e sombra dura; secundário
  superfície com borda; fantasma sem borda; perigo `--cor-despesa` com texto
  inverso.
- **Campos:** superfície, borda `--cor-borda-campo`, foco borda carvão + anel
  laranja; erro inline com `aria-invalid` e `aria-describedby`.
- **Tabelas:** cabeçalho 12 px Instrument Sans 600 em madeira, divisores
  tracejados, valores à direita e tabulares; rolagem horizontal controlada em
  `.tabela-rolagem`.
- **Badges:** fundo semântico suave + texto correspondente (`.badge-sucesso`,
  `.badge-despesa`, `.badge-aviso`, `.badge-info`).
- **Diálogos:** `<dialog class="dialogo">` via `MF.abrirDialogo` /
  `MF.fecharDialogo` (foco preso, Escape fecha, foco retorna ao gatilho).
  Confirmações destrutivas usam `MF.confirmarAcao`/`.dialogo-confirmacao`.
- **Estados:** `MF.skeleton`, `MF.estadoVazio`, `MF.estadoErro` — sempre com
  texto (o Leon$ nunca é a única indicação de estado).
- **Alertas:** `.alerta` (`role="status"` ou `role="alert"`) e `#alertaPagina`
  no topo de cada módulo.

## Mascote e marca

- Símbolo = rosto frontal do Leon$ (olhos grandes, contorno grosso arredondado,
  laranja flat) + wordmark "Leon$" em SVG (`assets/logo/`).
- Poses em `frontend/assets/mascote/`: `leon-logo.svg`, `leon-avatar.svg`,
  `leon-hero.svg`, `leon-boas-vindas.svg`, `leon-vazio.svg`, `leon-erro.svg`,
  `leon-sucesso.svg`, `leon-carregando.svg`, `leon-dica.svg`.
- Uso: hero 180–280 px; estado vazio 120–160 px; símbolo/avatar 40–48 px;
  favicon 16/32 px. No máximo um Leon$ grande por tela/dobra.
- Ilustrações decorativas: `alt=""` + `aria-hidden="true"`.
- Não fazer: recolorir terno/olhos, distorcer proporção, rotacionar além de
  ±8°, recortar orelhas/cauda, aplicar sombra/3D/gradiente, usar em aviso de
  risco com semblante divertido, imitar elementos do Duo (coruja/verde/bico).

## Ícones

SVG próprios em `frontend/assets/icones/` (traço arredondado 2 px, grade
24×24, `currentColor`), consumidos via `mask` ou `<img>`/inline, sempre
decorativos (`aria-hidden="true"`) com texto ou rótulo acessível adjacente.

## Acessibilidade

- WCAG 2.1 AA: texto ≥4,5:1; controles/bordas ≥3:1.
- Foco visível (`:focus-visible`) com anel laranja; sobre laranja, anel carvão.
- Navegação completa por teclado; `Tab` preso em diálogos; Escape fecha.
- `prefers-reduced-motion` desliga animações/transições.
- Loading com `aria-busy`; mensagens em regiões `aria-live`/`role="alert"`.
- Alternativa textual/tabela para gráficos (Chart.js) e fallback de imagem
  quebrada nas notícias.

## Anti-padrões (não fazer)

- Cores hard-coded fora de `tokens.css`; `color-mix()` só a partir de tokens.
- `alert()`/`confirm()`/`prompt()`; referências a `login.html`.
- Grid de cards idênticos com ícone+título+texto; hero-metric template;
  eyebrows/ALL-CAPS repetidos; gradientes decorativos; estética de aposta
  ("Tigrinho").
- Copiar a coruja/verde/bico do Duolingo.
- Mascote como avatar do usuário ou dentro de tabelas densas/gráficos.
