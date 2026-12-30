const { test, expect } = require("@playwright/test");
const { iniciarServidorEstatico } = require("./helpers");

let servidor;

test.beforeAll(async () => {
  servidor = await iniciarServidorEstatico();
});

test.afterAll(async () => {
  await servidor.fechar();
});

for (const pagina of [
  {
    arquivo: "termos.html",
    titulo: "Termos de Uso do Leon$",
    outro: "privacidade.html",
  },
  {
    arquivo: "privacidade.html",
    titulo: "Política de Privacidade do Leon$",
    outro: "termos.html",
  },
  {
    arquivo: "cookies.html",
    titulo: "Política de Cookies do Leon$",
    outro: "privacidade.html",
  },
  {
    arquivo: "reembolso.html",
    titulo: "Política de Reembolso do Leon$",
    outro: "termos.html",
  },
  {
    arquivo: "acessibilidade.html",
    titulo: "Acessibilidade do Leon$",
    outro: "cookies.html",
  },
  {
    arquivo: "transparencia.html",
    titulo: "Transparência do Leon$",
    outro: "privacidade.html",
  },
]) {
  test(`${pagina.arquivo} exibe conteúdo legal acessível e sem transbordo`, async ({
    page,
  }) => {
    await page.goto(`${servidor.url}/${pagina.arquivo}`);

    await expect(
      page.getByRole("heading", { level: 1, name: pagina.titulo }),
    ).toBeVisible();
    await expect(page.locator(`a[href="${pagina.outro}"]`).first()).toBeVisible();
    await expect(page.locator('a[href="entrar.html"]').first()).toBeVisible();
    await expect(page.locator("main h2").first()).toBeVisible();

    const transbordo = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(transbordo).toBe(false);
  });
}

test("landing e telas de autenticação linkam Termos e Privacidade", async ({
  page,
}) => {
  await page.goto(`${servidor.url}/index.html`);
  await expect(
    page.locator('.landing-rodape-nav a[href="termos.html"]'),
  ).toBeVisible();
  await expect(
    page.locator('.landing-rodape-nav a[href="privacidade.html"]'),
  ).toBeVisible();

  for (const rota of [
    "/entrar.html",
    "/recuperar-senha.html",
    "/redefinir-senha.html",
    "/verificar-email.html",
  ]) {
    await page.goto(`${servidor.url}${rota}`);
    await expect(page.locator('.auth-rodape a[href="termos.html"]')).toBeVisible();
    await expect(
      page.locator('.auth-rodape a[href="privacidade.html"]'),
    ).toBeVisible();
  }
});

test("aviso de cookies aparece uma vez, é acessível e pode ser dispensado", async ({
  page,
}) => {
  await page.goto(`${servidor.url}/index.html`);

  const aviso = page.locator('[data-aviso-cookies]');
  await expect(aviso).toBeVisible();
  await expect(aviso.getByRole("button", { name: "Entendi" })).toBeVisible();
  await expect(aviso.locator('a[href="cookies.html"]')).toBeVisible();

  await aviso.getByRole("button", { name: "Entendi" }).click();
  await expect(aviso).toHaveCount(0);

  await page.reload();
  await expect(page.locator('[data-aviso-cookies]')).toHaveCount(0);
});

test("cadastro informa o tratamento de dados conforme a LGPD", async ({ page }) => {
  await page.goto(`${servidor.url}/entrar.html?aba=cadastro`);

  await expect(
    page.locator('.auth-aviso-lgpd a[href="privacidade.html"]'),
  ).toBeVisible();
  await expect(page.locator('a[href="cookies.html"]').first()).toBeVisible();
});
