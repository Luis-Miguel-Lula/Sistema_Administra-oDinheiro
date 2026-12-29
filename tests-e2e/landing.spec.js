const { test, expect } = require("@playwright/test");
const { iniciarServidorEstatico } = require("./helpers");

let servidor;

test.beforeAll(async () => {
  servidor = await iniciarServidorEstatico();
});

test.afterAll(async () => {
  await servidor.fechar();
});

test("landing pública em / apresenta identidade Leon$ e CTAs para entrar", async ({
  page,
}) => {
  const erros = [];
  page.on("pageerror", (erro) => erros.push(erro.message));

  await page.goto(`${servidor.url}/`);

  await expect(page).toHaveTitle(/Leon\$/);
  await expect(page.locator("h1")).toContainText("Seu dinheiro em boas mãos");
  await expect(page.locator("header")).toBeVisible();
  await expect(page.locator("main")).toBeVisible();
  await expect(page.locator("footer")).toBeVisible();

  const ctaCadastro = page.locator('main a[href="entrar.html?aba=cadastro"]').first();
  await expect(ctaCadastro).toBeVisible();
  await expect(page.locator('header a[href="entrar.html"]')).toBeVisible();
  await expect(page.locator('header a[href="entrar.html?aba=cadastro"]')).toBeVisible();

  const heroImg = page.locator('.landing-hero img[src*="leon-hero.svg"]');
  await expect(heroImg).toHaveAttribute("alt", "");
  await expect(page.locator('.landing-marca img[src*="leon-wordmark.svg"]')).toBeVisible();

  const imagens = await page.evaluate(() =>
    Array.from(document.querySelectorAll("img")).map((img) => ({
      src: img.getAttribute("src"),
      carregou: img.complete && img.naturalWidth > 0,
    })),
  );
  for (const imagem of imagens) {
    expect(imagem.carregou, `imagem não carregou: ${imagem.src}`).toBe(true);
  }

  expect(erros).toEqual([]);

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
});

test("landing tem navegação por âncoras com seções existentes e um único h1", async ({
  page,
}) => {
  await page.goto(`${servidor.url}/`);

  await expect(page.locator("h1")).toHaveCount(1);

  for (const id of ["como-funciona", "recursos", "dicas"]) {
    await expect(page.locator(`#${id}`)).toBeAttached();
    await expect(page.locator(`.landing-rodape-nav a[href="#${id}"]`)).toBeVisible();
  }

  await page.locator('.landing-rodape-nav a[href="#recursos"]').click();
  await expect(page.locator("#recursos")).toBeInViewport();
});

test("menu mobile da landing abre e fecha com aria-expanded, Escape e clique", async ({
  page,
}, info) => {
  await page.goto(`${servidor.url}/`);

  const botao = page.locator("#btnMenuLanding");
  const menu = page.locator("#menuLanding");

  if (info.project.use.viewport.width > 860) {
    await expect(botao).toBeHidden();
    await expect(menu).toBeVisible();
    return;
  }

  await expect(botao).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(botao).toHaveAttribute("aria-expanded", "false");

  await botao.click();
  await expect(botao).toHaveAttribute("aria-expanded", "true");
  await expect(menu).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(botao).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeHidden();
  await expect(botao).toBeFocused();

  await botao.click();
  await menu.locator('a[href="#dicas"]').click();
  await expect(botao).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeHidden();
});
