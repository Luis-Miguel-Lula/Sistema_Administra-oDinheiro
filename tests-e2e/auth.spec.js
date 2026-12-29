const { test, expect } = require("@playwright/test");
const { iniciarServidorEstatico } = require("./helpers");

let servidor;

test.beforeAll(async () => {
  servidor = await iniciarServidorEstatico();
});

test.afterAll(async () => {
  await servidor.fechar();
});

async function prepararSemAlertas(page) {
  await page.addInitScript(() => {
    window.__alertas = [];
    window.alert = (mensagem) => window.__alertas.push(String(mensagem));
    window.confirm = (mensagem) => {
      window.__alertas.push(String(mensagem));
      return true;
    };
    window.prompt = (mensagem) => {
      window.__alertas.push(String(mensagem));
      return null;
    };
  });
}

async function interceptarDashboard(page) {
  await page.route("**/dashboard.html", (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html lang='pt-BR'><body><h1>Dashboard</h1></body></html>",
    }),
  );
}

test("alternar abas Login/Cadastro por teclado mantém foco e aria-selected", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.goto(`${servidor.url}/entrar.html`);

  const abaLogin = page.getByRole("tab", { name: "Entrar" });
  const abaCadastro = page.getByRole("tab", { name: "Criar conta" });

  await expect(abaLogin).toHaveAttribute("aria-selected", "true");
  await expect(abaCadastro).toHaveAttribute("aria-selected", "false");
  await expect(page.locator("#painelLogin")).toBeVisible();
  await expect(page.locator("#painelCadastro")).toBeHidden();

  await abaLogin.focus();
  await page.keyboard.press("ArrowRight");

  await expect(abaCadastro).toBeFocused();
  await expect(abaCadastro).toHaveAttribute("aria-selected", "true");
  await expect(abaLogin).toHaveAttribute("aria-selected", "false");
  await expect(abaCadastro).toHaveAttribute("tabindex", "0");
  await expect(abaLogin).toHaveAttribute("tabindex", "-1");
  await expect(page.locator("#painelCadastro")).toBeVisible();
  await expect(page.locator("#painelLogin")).toBeHidden();

  await page.keyboard.press("ArrowLeft");
  await expect(abaLogin).toBeFocused();
  await expect(abaLogin).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("End");
  await expect(abaCadastro).toBeFocused();
  await page.keyboard.press("Home");
  await expect(abaLogin).toBeFocused();
});

test("URL ?aba=cadastro abre a aba de cadastro e o botão de troca também funciona", async ({
  page,
}) => {
  await page.goto(`${servidor.url}/entrar.html?aba=cadastro`);

  await expect(page.getByRole("tab", { name: "Criar conta" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator("#painelCadastro")).toBeVisible();

  await page.getByRole("button", { name: "Entrar", exact: true }).last().click();
  await expect(page.locator("#painelLogin")).toBeVisible();
  await expect(page.locator("#emailLogin")).toBeFocused();
});

test("login valida campos inline e mostra erro da API em role=alert sem alert()", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.goto(`${servidor.url}/entrar.html`);

  const btnEntrar = page.locator("#btnEntrar");
  await btnEntrar.click();

  const email = page.locator("#emailLogin");
  const senha = page.locator("#senhaLogin");

  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(senha).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#erroEmailLogin")).toBeVisible();
  await expect(page.locator("#erroSenhaLogin")).toBeVisible();
  await expect(email).toHaveAttribute("aria-describedby", "erroEmailLogin");
  await expect(email).toBeFocused();

  await email.fill("email-invalido");
  await senha.fill("123");
  await btnEntrar.click();
  await expect(page.locator("#erroEmailLogin")).toContainText("e-mail válido");
  await expect(page.locator("#erroSenhaLogin")).toContainText("8 caracteres");

  let corpoEnviado = null;
  await page.route("**/api/auth/login", async (rota) => {
    corpoEnviado = rota.request().postDataJSON();
    await rota.fulfill({
      status: 401,
      json: { erro: "E-mail ou senha incorretos." },
    });
  });

  await email.fill("maria@exemplo.com");
  await senha.fill("senha-segura-123");
  await btnEntrar.click();

  const alerta = page.locator("#mensagemLogin");
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText("E-mail ou senha incorretos.");
  await expect(alerta).toHaveAttribute("role", "alert");
  await expect(btnEntrar).toBeEnabled();
  await expect(btnEntrar).not.toHaveAttribute("aria-busy", "true");
  expect(corpoEnviado).toEqual({
    email: "maria@exemplo.com",
    senha: "senha-segura-123",
  });

  const alertas = await page.evaluate(() => window.__alertas);
  expect(alertas).toEqual([]);
});

test("login com sucesso envia credenciais e navega para o dashboard", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await interceptarDashboard(page);
  await page.goto(`${servidor.url}/entrar.html`);

  let corpo = null;
  await page.route("**/api/auth/login", async (rota) => {
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      json: {
        mensagem: "Login realizado com sucesso.",
        termos: { versaoAtual: "1.0", pendente: false },
      },
    });
  });

  await page.locator("#emailLogin").fill("maria@exemplo.com");
  await page.locator("#senhaLogin").fill("senha-segura-123");
  await page.locator("#btnEntrar").click();

  await page.waitForURL("**/dashboard.html");
  expect(corpo).toEqual({
    email: "maria@exemplo.com",
    senha: "senha-segura-123",
  });
});

test("login com termos pendentes redireciona para a tela de aceite", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.route("**/aceitar-termos.html", (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html lang='pt-BR'><body><h1>Aceitar termos</h1></body></html>",
    }),
  );
  await page.goto(`${servidor.url}/entrar.html`);

  await page.route("**/api/auth/login", (rota) =>
    rota.fulfill({
      json: {
        mensagem: "Login realizado com sucesso.",
        termos: { versaoAtual: "1.0", pendente: true },
      },
    }),
  );

  await page.locator("#emailLogin").fill("maria@exemplo.com");
  await page.locator("#senhaLogin").fill("senha-segura-123");
  await page.locator("#btnEntrar").click();

  await page.waitForURL("**/aceitar-termos.html");
  await expect(page.getByRole("heading", { name: "Aceitar termos" })).toBeVisible();
});

test("contas existentes com termos pendentes aceitam e seguem para o dashboard", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await interceptarDashboard(page);
  await page.route("**/api/auth/me", (rota) =>
    rota.fulfill({
      json: {
        usuario: {
          id_usuario: 7,
          nome: "Maria Silva",
          email: "maria@exemplo.com",
        },
        termos: { versaoAtual: "1.0", pendente: true },
      },
    }),
  );

  let corpo = null;
  await page.route("**/api/auth/aceitar-termos", async (rota) => {
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      json: {
        mensagem: "Termos aceitos com sucesso.",
        termos: { versaoAtual: "1.0", pendente: false },
      },
    });
  });

  await page.goto(`${servidor.url}/aceitar-termos.html`);

  await expect(page.locator("#identificacaoConta")).toBeVisible();
  await expect(page.locator("#nomeConta")).toHaveText("Maria Silva");

  await page.locator("#btnAceitarTermos").click();
  await expect(page.locator("#erroAceiteTermos")).toBeVisible();
  await expect(page.locator("#aceiteTermos")).toBeFocused();

  await page.locator("#aceiteTermos").check();
  await page.locator("#btnAceitarTermos").click();

  await page.waitForURL("**/dashboard.html");
  expect(corpo).toEqual({ aceiteTermos: true });
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});

test("cadastro valida inline, envia payload correto e navega para o dashboard", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await interceptarDashboard(page);
  await page.goto(`${servidor.url}/entrar.html?aba=cadastro`);

  const btn = page.locator("#btnCadastrar");
  await btn.click();

  await expect(page.locator("#nomeCadastro")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#emailCadastro")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#senhaCadastro")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#aceiteTermosCadastro")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#erroTermosCadastro")).toBeVisible();
  await expect(page.locator("#nomeCadastro")).toBeFocused();

  await page.locator("#nomeCadastro").fill("Maria Silva");
  await page.locator("#emailCadastro").fill("maria@exemplo.com");
  await page.locator("#senhaCadastro").fill("curta");
  await btn.click();
  await expect(page.locator("#erroSenhaCadastro")).toContainText("8 caracteres");

  let corpo = null;
  await page.route("**/api/auth/cadastro", async (rota) => {
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 201,
      json: { mensagem: "Conta criada com sucesso." },
    });
  });

  await page.locator("#senhaCadastro").fill("senha-segura-123");
  await btn.click();
  await expect(page.locator("#erroTermosCadastro")).toBeVisible();
  await expect(page.locator("#aceiteTermosCadastro")).toBeFocused();

  await page.locator("#aceiteTermosCadastro").check();
  await btn.click();

  await page.waitForURL("**/dashboard.html");
  expect(corpo).toEqual({
    nome: "Maria Silva",
    email: "maria@exemplo.com",
    senha: "senha-segura-123",
    aceiteTermos: true,
  });

  const alertas = await page.evaluate(() => window.__alertas);
  expect(alertas).toEqual([]);
});

test("erro 500 no cadastro preserva os campos e mostra alerta inline", async ({
  page,
}) => {
  await page.goto(`${servidor.url}/entrar.html?aba=cadastro`);

  await page.route("**/api/auth/cadastro", (rota) =>
    rota.fulfill({ status: 500, json: { erro: "Erro interno." } }),
  );

  await page.locator("#nomeCadastro").fill("Maria Silva");
  await page.locator("#emailCadastro").fill("maria@exemplo.com");
  await page.locator("#senhaCadastro").fill("senha-segura-123");
  await page.locator("#aceiteTermosCadastro").check();
  await page.locator("#btnCadastrar").click();

  const alerta = page.locator("#mensagemCadastro");
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText("Não consegui criar sua conta");
  await expect(page.locator("#nomeCadastro")).toHaveValue("Maria Silva");
  await expect(page.locator("#emailCadastro")).toHaveValue("maria@exemplo.com");
  await expect(page.locator("#btnCadastrar")).toBeEnabled();
});

test("em >=1024px a tela de auth é dividida com leon-hero decorativo e slogan", async ({
  page,
}, info) => {
  const largura = info.project.use.viewport.width;
  await page.goto(`${servidor.url}/entrar.html`);

  const hero = page.locator(".auth-hero");
  const imagem = page.locator('.auth-hero img[src*="leon-hero.svg"]');
  const slogan = page.getByText("Instinto e método para o seu dinheiro.");

  if (largura >= 1024) {
    await expect(hero).toBeVisible();
    await expect(imagem).toHaveAttribute("alt", "");
    await expect(slogan).toBeVisible();
    await expect(
      page.locator('.auth-hero img[src*="leon-wordmark-claro.svg"]'),
    ).toBeVisible();

    const caixas = await page.evaluate(() => {
      const esquerda = document.querySelector(".auth-hero").getBoundingClientRect();
      const direita = document.querySelector(".auth-painel").getBoundingClientRect();
      return { esquerda: esquerda.width, direita: direita.width, topo: direita.top };
    });
    expect(caixas.esquerda).toBeGreaterThan(200);
    expect(caixas.direita).toBeGreaterThan(200);
    expect(caixas.topo).toBeLessThan(50);
  } else {
    await expect(hero).toBeHidden();
    const larguraPainel = await page
      .locator(".auth-painel")
      .evaluate((el) => el.getBoundingClientRect().width);
    const larguraViewport = await page.evaluate(() => window.innerWidth);
    expect(larguraPainel).toBeGreaterThan(larguraViewport - 5);
  }

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
});

test("recuperar senha valida e-mail inline e mostra confirmação em role=status", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.goto(`${servidor.url}/recuperar-senha.html`);

  await expect(page.locator('a[href="entrar.html"]').first()).toBeVisible();

  await page.locator("#btnRecuperar").click();
  await expect(page.locator("#emailRecuperar")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#erroEmailRecuperar")).toBeVisible();

  await page.locator("#emailRecuperar").fill("invalido");
  await page.locator("#btnRecuperar").click();
  await expect(page.locator("#erroEmailRecuperar")).toContainText("e-mail válido");

  let corpo = null;
  await page.route("**/api/auth/esqueci-senha", async (rota) => {
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      json: {
        mensagem:
          "Se o e-mail estiver cadastrado, você receberá um link de recuperação.",
      },
    });
  });

  await page.locator("#emailRecuperar").fill("maria@exemplo.com");
  await page.locator("#btnRecuperar").click();

  const confirmacao = page.locator("#confirmacaoRecuperar");
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao).toHaveAttribute("role", "status");
  await expect(confirmacao).toContainText("link de recuperação");
  await expect(page.locator("#emailRecuperar")).toHaveValue("");
  expect(corpo).toEqual({ email: "maria@exemplo.com" });

  const alertas = await page.evaluate(() => window.__alertas);
  expect(alertas).toEqual([]);
});

test("recuperar senha mostra erro recuperável da API", async ({ page }) => {
  await page.goto(`${servidor.url}/recuperar-senha.html`);
  await page.route("**/api/auth/esqueci-senha", (rota) =>
    rota.fulfill({ status: 429, json: { erro: "Muitas solicitações." } }),
  );

  await page.locator("#emailRecuperar").fill("maria@exemplo.com");
  await page.locator("#btnRecuperar").click();

  await expect(page.locator("#mensagem")).toBeVisible();
  await expect(page.locator("#mensagem")).toContainText("Muitas solicitações.");
  await expect(page.locator("#btnRecuperar")).toBeEnabled();
});

test("redefinir senha sem token válido avisa e desabilita o envio", async ({
  page,
}) => {
  await page.goto(`${servidor.url}/redefinir-senha.html`);

  await expect(page.locator("#mensagem")).toBeVisible();
  await expect(page.locator("#mensagem")).toContainText("Link inválido");
  await expect(page.locator("#btnRedefinir")).toBeDisabled();
  await expect(page.locator("#novaSenha")).toBeDisabled();
});

test("redefinir senha valida inline, envia token e senha e redireciona para /entrar.html", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  const token = "a".repeat(64);

  await page.route("**/entrar.html", (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html lang='pt-BR'><body><h1>Entrar</h1></body></html>",
    }),
  );

  await page.goto(`${servidor.url}/redefinir-senha.html?token=${token}`);

  await page.locator("#novaSenha").fill("nova-senha-123");
  await page.locator("#confirmarSenha").fill("outra-senha-999");
  await page.locator("#btnRedefinir").click();

  await expect(page.locator("#confirmarSenha")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#erroConfirmarSenha")).toContainText("não coincidem");
  await expect(page.locator("#confirmarSenha")).toBeFocused();

  await page.locator("#novaSenha").fill("curta");
  await page.locator("#confirmarSenha").fill("curta");
  await page.locator("#btnRedefinir").click();
  await expect(page.locator("#erroNovaSenha")).toContainText("8 e 72 caracteres");

  let corpo = null;
  await page.route("**/api/auth/redefinir-senha", async (rota) => {
    corpo = rota.request().postDataJSON();
    await rota.fulfill({ json: { mensagem: "Senha redefinida com sucesso." } });
  });

  await page.locator("#novaSenha").fill("nova-senha-123");
  await page.locator("#confirmarSenha").fill("nova-senha-123");
  await page.locator("#btnRedefinir").click();

  const confirmacao = page.locator("#confirmacaoRedefinir");
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao).toContainText("Senha redefinida com sucesso.");
  expect(corpo).toEqual({ token, senha: "nova-senha-123" });

  await page.waitForURL("**/entrar.html", { timeout: 6000 });
  const alertas = await page.evaluate(() => window.__alertas);
  expect(alertas).toEqual([]);
});
