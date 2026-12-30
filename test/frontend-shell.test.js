const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const frontend = path.join(raiz, "frontend");

const { montarShell, NAVEGACAO } = require("../frontend/js/shell.js");

const PAGINAS = [
  "dashboard",
  "contas",
  "movimentacoes",
  "cartoes",
  "assinaturas",
  "investimentos",
  "noticias",
  "relatorios",
  "metas",
  "conta",
];

function ler(arquivo) {
  return fs.readFileSync(path.join(raiz, arquivo), "utf8");
}

const GLIFOS_ANTIGOS = ["⌂", "▤", "⇄", "▣", "↻", "↗", "▧", "▥", "◎", "＋", "↪"];

test("montarShell gera exatamente 10 links de navegação e marca a página ativa", () => {
  const html = montarShell({
    pagina: "movimentacoes",
    titulo: "Movimentações",
    subtitulo: "Controle suas receitas e despesas.",
    usuario: true,
  });

  assert.equal(NAVEGACAO.length, 10);
  assert.equal((html.match(/<a\s/g) || []).length, 10);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);

  const linkAtivo = html.match(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?<\/a>/);
  assert.ok(linkAtivo, "deve existir um link com aria-current=page");
  assert.match(linkAtivo[0], /href="movimentacoes\.html"/);

  assert.equal(
    (html.match(/<nav[^>]*id="menuPrincipal"[^>]*aria-label="Menu principal"/) || [])
      .length,
    1,
  );
});

test("montarShell usa a marca Leon$, sem glifos antigos nem textos legados", () => {
  const html = montarShell({ pagina: "dashboard", titulo: "Dashboard" });

  assert.match(html, /assets\/mascote\/leon-logo\.svg/);
  assert.match(html, /assets\/logo\/leon-wordmark(-claro)?\.svg/);
  assert.match(html, /alt="Leon\$"/);
  assert.match(html, /Finanças pessoais/);

  for (const glifo of GLIFOS_ANTIGOS) {
    assert.ok(!html.includes(glifo), `glifo antigo ainda presente: ${glifo}`);
  }

  for (const texto of ["Minha Gestão", "CONTROLE FINANCEIRO", ">MF<"]) {
    assert.ok(!html.includes(texto), `texto legado ainda presente: ${texto}`);
  }

  for (const texto of ["Dashboard", "Minhas contas", "Movimentações", "Cartões", "Assinaturas", "Investimentos", "Notícias do Mercado", "Relatórios", "Metas financeiras", "Minha conta"]) {
    assert.ok(html.includes(texto), `item de navegação ausente: ${texto}`);
  }
});

test("montarShell inclui menu mobile acessível, topo, usuário e botão de sair", () => {
  const html = montarShell({
    pagina: "dashboard",
    titulo: "Dashboard",
    subtitulo: "Acompanhe sua vida financeira em um só lugar.",
    usuario: true,
  });

  assert.match(html, /<button[^>]*id="btnMenu"[^>]*aria-expanded="false"[^>]*aria-controls="menuPrincipal"/);
  assert.match(html, /aria-label="Abrir menu/);
  assert.match(html, /<header class="shell-topo">/);
  assert.match(html, /<h1>Dashboard<\/h1>/);
  assert.match(html, /Acompanhe sua vida financeira em um só lugar\./);
  assert.match(html, /id="nomeUsuario"/);
  assert.match(html, /id="avatarUsuario"/);
  assert.match(html, /id="btnSair"/);
  assert.match(html, /Sair da conta/);

  const semUsuario = montarShell({ pagina: "noticias", titulo: "Notícias" });
  assert.doesNotMatch(semUsuario, /id="nomeUsuario"/);
});

test("shell.js não escapa HTML ao interpolar título e subtítulo controlados", () => {
  const html = montarShell({
    pagina: "dashboard",
    titulo: "Finanças & <b>Metas</b>",
    subtitulo: "Contas <i>e</i> cartões",
  });

  assert.ok(html.includes("Finanças &amp; &lt;b&gt;Metas&lt;/b&gt;"));
  assert.ok(html.includes("Contas &lt;i&gt;e&lt;/i&gt; cartões"));
  assert.match(html, /data-pagina="dashboard"|class="layout-pagina"|shell-topo/);
});

test("layout.css define sidebar carvão de 232px com indicador laranja e drawer acessível", () => {
  const css = ler("frontend/css/layout.css");

  assert.match(css, /\.shell-sidebar\s*\{[^}]*width:\s*232px;[^}]*background:\s*var\(--cor-carvao\)/s);
  assert.match(css, /\.shell-nav-link\[aria-current="page"\][^{]*\{[^}]*var\(--cor-tigre\)/s);
  assert.match(css, /@media\s*\(max-width:\s*900px\)/);
  assert.match(css, /position:\s*fixed/);
  assert.match(css, /prefers-reduced-motion/);
});

test("base.css define reset, tipografia, foco visível e reduced-motion", () => {
  const css = ler("frontend/css/base.css");

  assert.match(css, /box-sizing:\s*border-box/);
  assert.match(css, /body\s*\{[^}]*font-family:\s*var\(--fonte-ui\)/s);
  assert.match(css, /h1[^{]*\{[^}]*font-family:\s*var\(--fonte-display\)/s);
  assert.match(css, /:focus-visible\s*\{[^}]*outline:[^;]*var\(--cor-foco\)/s);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("as 10 páginas internas usam o shell único, tokens e assets da marca Leon$", () => {
  for (const pagina of PAGINAS) {
    const arquivo = `frontend/${pagina}.html`;
    const html = ler(arquivo);

    assert.ok(html.includes('id="shell"'), `${arquivo}: falta #shell`);
    assert.ok(
      html.includes(`data-pagina="${pagina}"`),
      `${arquivo}: falta data-pagina="${pagina}"`,
    );
    assert.ok(!/<aside[\s>]/.test(html), `${arquivo}: ainda contém <aside>`);
    assert.ok(
      !/<header[^>]*class="(topo|cabecalho-pagina)"/.test(html),
      `${arquivo}: ainda contém cabeçalho legado`,
    );
    assert.ok(
      html.includes('meta name="theme-color" content="#2F2524"'),
      `${arquivo}: theme-color deveria ser carvão`,
    );
    assert.match(html, /<title>[^<]*\|\s*Leon\$<\/title>/, `${arquivo}: título sem a marca Leon$`);

    for (const css of ["css/tokens.css", "css/base.css", "css/components.css", "css/layout.css"]) {
      assert.ok(html.includes(css), `${arquivo}: falta ${css}`);
    }

    assert.match(html, /<script src="js\/shell\.js"><\/script>/, `${arquivo}: falta js/shell.js`);
    assert.ok(
      html.includes('rel="icon"') && html.includes("leon-favicon.svg"),
      `${arquivo}: falta favicon da marca`,
    );

    for (const legado of ["Minha Gestão", "CONTROLE FINANCEIRO", "Gestão Financeira", ">MF<"]) {
      assert.ok(!html.includes(legado), `${arquivo}: texto legado "${legado}"`);
    }
  }
});
