const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const assets = path.join(raiz, "frontend", "assets");

const MASCOTE = [
  "leon-logo.svg",
  "leon-avatar.svg",
  "leon-hero.svg",
  "leon-boas-vindas.svg",
  "leon-vazio.svg",
  "leon-erro.svg",
  "leon-sucesso.svg",
  "leon-carregando.svg",
  "leon-dica.svg",
];

const LOGO = ["leon-wordmark.svg", "leon-favicon.svg"];

const BANDEIRAS = [
  "visa.svg",
  "mastercard.svg",
  "elo.svg",
  "american-express.svg",
  "hipercard.svg",
  "outra.svg",
];

const ICONES = [
  "inicio.svg",
  "contas.svg",
  "movimentacoes.svg",
  "cartoes.svg",
  "assinaturas.svg",
  "investimentos.svg",
  "noticias.svg",
  "relatorios.svg",
  "metas.svg",
  "adicionar.svg",
  "editar.svg",
  "excluir.svg",
  "fechar.svg",
  "check.svg",
  "alerta.svg",
  "seta.svg",
  "importar.svg",
];

function ler(caminhoRelativo) {
  return fs.readFileSync(path.join(assets, caminhoRelativo), "utf8");
}

function validarSvg(caminhoRelativo) {
  const svg = ler(caminhoRelativo);

  assert.match(svg, /^\s*<svg[\s>]/, `${caminhoRelativo} deve começar com <svg>`);
  assert.match(svg, /viewBox="[^"]+"/, `${caminhoRelativo} deve ter viewBox`);
  assert.doesNotMatch(svg, /<script/i, `${caminhoRelativo} não pode conter script`);
  assert.doesNotMatch(svg, /\son\w+=/i, `${caminhoRelativo} não pode conter eventos inline`);
  assert.doesNotMatch(
    svg,
    /href="https?:/i,
    `${caminhoRelativo} não pode buscar recursos externos`,
  );

  return svg;
}

test("assets do mascote Leon$ existem e são SVGs válidos", () => {
  for (const arquivo of MASCOTE) {
    assert.ok(
      fs.existsSync(path.join(assets, "mascote", arquivo)),
      `Asset ausente: mascote/${arquivo}`,
    );
    validarSvg(path.join("mascote", arquivo));
  }
});

test("logotipo, símbolo e favicon da marca Leon$ usam a paleta aprovada", () => {
  for (const arquivo of LOGO) {
    const caminho = path.join("logo", arquivo);
    assert.ok(fs.existsSync(path.join(assets, caminho)), `Asset ausente: logo/${arquivo}`);
    validarSvg(caminho);
  }

  for (const caminho of [
    path.join("mascote", "leon-logo.svg"),
    path.join("logo", "leon-favicon.svg"),
  ]) {
    const svg = ler(caminho);

    for (const cor of ["#E98232", "#2F2524", "#F6D2B4", "#6D8B3D"]) {
      assert.ok(
        svg.toUpperCase().includes(cor),
        `${caminho} deve usar a cor da paleta ${cor}`,
      );
    }
  }
});

test("símbolos das bandeiras de cartão existem em SVG", () => {
  for (const arquivo of BANDEIRAS) {
    const caminho = path.join("bandeiras", arquivo);
    assert.ok(fs.existsSync(path.join(assets, caminho)), `Asset ausente: ${caminho}`);
    validarSvg(caminho);
  }
});

test("wordmark Leon$ é vetorial, identifica a marca e não depende de fonte instalada", () => {
  for (const arquivo of ["leon-wordmark.svg", "leon-wordmark-claro.svg"]) {
    const svg = validarSvg(path.join("logo", arquivo));

    assert.match(svg, /<path[\s>]/, "wordmark deve ser desenhado com paths");
    assert.doesNotMatch(svg, /<text[\s>]/, "wordmark não deve depender de <text>");
    assert.match(svg, /aria-label="Leon\$"/, "wordmark deve identificar a marca Leon$");
  }
});

test("conjunto de ícones de navegação e ação existe em SVG", () => {
  for (const arquivo of ICONES) {
    const caminho = path.join("icones", arquivo);
    assert.ok(fs.existsSync(path.join(assets, caminho)), `Ícone ausente: icones/${arquivo}`);
    const svg = validarSvg(caminho);

    assert.match(svg, /stroke="currentColor"/, `icones/${arquivo} deve usar currentColor`);
    assert.match(svg, /stroke-linecap="round"/, `icones/${arquivo} deve ter traço arredondado`);
  }
});

test("folha de assets para inspeção visual existe", () => {
  const folha = path.join(raiz, "docs", "design", "folha-de-assets.html");
  assert.ok(fs.existsSync(folha));

  const html = fs.readFileSync(folha, "utf8");
  for (const arquivo of [...MASCOTE, ...LOGO]) {
    assert.ok(html.includes(arquivo), `Folha de assets deve exibir ${arquivo}`);
  }
});
