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
  // Senhas legadas curtas continuam aceitas no login (a política forte
  // vale para criar ou redefinir a senha).
  await senha.fill("123");
  await btnEntrar.click();
  await expect(page.locator("#erroEmailLogin")).toContainText("e-mail válido");
  await expect(page.locator("#erroSenhaLogin")).toBeHidden();
  await expect(senha).not.toHaveAttribute("aria-invalid", "true");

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
  await expect(page.locator("#erroSenhaCadastro")).toContainText("12 e 72 caracteres");

  // A senha continua inválida até combinar letras e números e não repetir
  // um único caractere.

  await page.locator("#senhaCadastro").fill("senhasemnumero");
  await btn.click();
  await expect(page.locator("#erroSenhaCadastro")).toContainText(
    "combinar letras e números",
  );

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
  await expect(page.locator("#erroNovaSenha")).toContainText("12 e 72 caracteres");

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

test("cadastro com e-mail pendente redireciona para a verificação", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.route("**/verificar-email.html", (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html lang='pt-BR'><body><h1>Verificar e-mail</h1></body></html>",
    }),
  );
  await page.route("**/api/auth/cadastro", (rota) =>
    rota.fulfill({
      status: 201,
      json: {
        mensagem: "Cadastro realizado com sucesso!",
        verificacaoEmail: { pendente: true, enviado: true },
      },
    }),
  );

  await page.goto(`${servidor.url}/entrar.html?aba=cadastro`);
  await page.locator("#nomeCadastro").fill("Maria Silva");
  await page.locator("#emailCadastro").fill("maria@exemplo.com");
  await page.locator("#senhaCadastro").fill("Cacau-Forte-4821");
  await page.locator("#aceiteTermosCadastro").check();
  await page.locator("#btnCadastrar").click();

  await page.waitForURL("**/verificar-email.html");
  await expect(
    page.getByRole("heading", { name: "Verificar e-mail" }),
  ).toBeVisible();
});

test("login com 2FA pede código, tolera erro e conclui a autenticação", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await interceptarDashboard(page);
  await page.goto(`${servidor.url}/entrar.html`);

  let corpoLogin = null;
  await page.route("**/api/auth/login", async (rota) => {
    corpoLogin = rota.request().postDataJSON();
    await rota.fulfill({
      json: {
        mensagem: "Informe o código do seu aplicativo autenticador.",
        doisFatores: { necessario: true, desafio: "desafio-assinado" },
        verificacaoEmail: { pendente: false },
      },
    });
  });

  let corpo2fa = null;
  let tentativas = 0;
  await page.route("**/api/auth/2fa/verificar", async (rota) => {
    corpo2fa = rota.request().postDataJSON();
    tentativas += 1;
    if (tentativas === 1) {
      await rota.fulfill({
        status: 401,
        json: {
          erro: "Código de verificação inválido.",
          codigo: "DOIS_FATORES_INVALIDO",
        },
      });
      return;
    }
    await rota.fulfill({
      json: {
        mensagem: "Login realizado com sucesso!",
        termos: { pendente: false },
        verificacaoEmail: { pendente: false },
      },
    });
  });

  await page.locator("#emailLogin").fill("maria@exemplo.com");
  await page.locator("#senhaLogin").fill("senha-segura-123");
  await page.locator("#btnEntrar").click();

  await expect(page.locator("#camposLogin")).toBeHidden();
  await expect(page.locator("#etapaDoisFatores")).toBeVisible();
  await expect(page.locator("#codigoDoisFatores")).toBeFocused();

  await page.locator("#btnVerificarDoisFatores").click();
  await expect(page.locator("#erroCodigoDoisFatores")).toContainText(
    "Informe o código de verificação.",
  );

  await page.locator("#codigoDoisFatores").fill("000000");
  await page.locator("#btnVerificarDoisFatores").click();
  await expect(page.locator("#erroCodigoDoisFatores")).toContainText(
    "Código de verificação inválido.",
  );
  expect(corpo2fa).toEqual({ desafio: "desafio-assinado", codigo: "000000" });

  await page.locator("#codigoDoisFatores").fill("123456");
  await page.locator("#btnVerificarDoisFatores").click();
  await page.waitForURL("**/dashboard.html");

  expect(corpoLogin).toEqual({
    email: "maria@exemplo.com",
    senha: "senha-segura-123",
  });
  expect(corpo2fa).toEqual({ desafio: "desafio-assinado", codigo: "123456" });
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});

test("desafio 2FA expirado volta ao início do login com aviso", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.goto(`${servidor.url}/entrar.html`);

  await page.route("**/api/auth/login", (rota) =>
    rota.fulfill({
      json: {
        doisFatores: { necessario: true, desafio: "desafio-expirado" },
      },
    }),
  );
  await page.route("**/api/auth/2fa/verificar", (rota) =>
    rota.fulfill({
      status: 401,
      json: {
        erro: "Desafio expirado ou inválido. Entre novamente.",
        codigo: "DOIS_FATORES_EXPIRADO",
      },
    }),
  );

  await page.locator("#emailLogin").fill("maria@exemplo.com");
  await page.locator("#senhaLogin").fill("senha-segura-123");
  await page.locator("#btnEntrar").click();
  await expect(page.locator("#etapaDoisFatores")).toBeVisible();

  await page.locator("#codigoDoisFatores").fill("123456");
  await page.locator("#btnVerificarDoisFatores").click();

  await expect(page.locator("#camposLogin")).toBeVisible();
  await expect(page.locator("#etapaDoisFatores")).toBeHidden();
  await expect(page.locator("#mensagemLogin")).toContainText(
    "Desafio expirado ou inválido",
  );
  await expect(page.locator("#senhaLogin")).toHaveValue("");
});

test("verificação de e-mail com token confirma e limpa a URL", async ({
  page,
}) => {
  let corpo = null;
  await page.route("**/api/auth/verificar-email", async (rota) => {
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      json: { mensagem: "E-mail verificado com sucesso!" },
    });
  });

  const token = "a".repeat(64);
  await page.goto(`${servidor.url}/verificar-email.html?token=${token}`);

  await expect(page.locator("#blocoSucesso")).toBeVisible();
  await expect(page.locator("#mensagemSucesso")).toContainText(
    "E-mail verificado com sucesso!",
  );
  expect(corpo).toEqual({ token });
  expect(new URL(page.url()).search).toBe("");
});

test("verificação de e-mail com token inválido não chama a API", async ({
  page,
}) => {
  let chamadas = 0;
  await page.route("**/api/auth/verificar-email", (rota) => {
    chamadas += 1;
    return rota.fulfill({ json: {} });
  });

  await page.goto(`${servidor.url}/verificar-email.html?token=abc`);

  await expect(page.locator("#mensagemVerificacao")).toContainText(
    "Link de verificação inválido",
  );
  await expect(page.locator("#blocoAcoes")).toBeVisible();
  expect(chamadas).toBe(0);
});

test("verificação pendente mostra o e-mail e reenvia o link", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.route("**/api/auth/me", (rota) =>
    rota.fulfill({
      json: {
        usuario: { id_usuario: 7, nome: "Maria Silva", email: "maria@exemplo.com" },
        termos: { pendente: false },
        verificacaoEmail: { pendente: true, verificadoEm: null },
        seguranca: { doisFatoresAtivo: false, emailVerificado: false },
      },
    }),
  );

  let corpoReenvio = null;
  await page.route("**/api/auth/reenviar-verificacao", async (rota) => {
    corpoReenvio = rota.request().postDataJSON();
    await rota.fulfill({
      json: {
        mensagem: "Enviamos um novo link de verificação para o seu e-mail.",
        verificacaoEmail: { pendente: true, enviado: true },
      },
    });
  });

  await page.goto(`${servidor.url}/verificar-email.html`);

  await expect(page.locator("#emailPendente")).toHaveText("maria@exemplo.com");
  await expect(page.locator("#blocoPendente")).toBeVisible();

  await page.locator("#btnReenviar").click();
  await expect(page.locator("#mensagemVerificacao")).toContainText(
    "Enviamos um novo link de verificação",
  );
  await expect(page.locator("#btnReenviar")).toBeEnabled();
  expect(corpoReenvio).toEqual({});

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
});

test("minha conta exibe status, ativa 2FA e exporta os dados em JSON", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  let doisFatoresAtivo = false;

  await page.route("**/api/auth/me", (rota) =>
    rota.fulfill({
      json: {
        usuario: {
          id_usuario: 7,
          nome: "Maria Silva",
          email: "maria@exemplo.com",
        },
        termos: { versaoAtual: "1.0", pendente: false, versaoAceita: "1.0" },
        verificacaoEmail: { pendente: false },
        seguranca: { doisFatoresAtivo, emailVerificado: true },
      },
    }),
  );

  await page.route("**/api/auth/2fa/configurar", (rota) =>
    rota.fulfill({
      json: {
        mensagem: "Configure o aplicativo autenticador e confirme o código.",
        chaveManual: "JBSWY3DPEHPK3PXP",
        conta: "maria@exemplo.com",
        emissor: "Leon$",
      },
    }),
  );

  let corpoAtivar = null;
  await page.route("**/api/auth/2fa/ativar", async (rota) => {
    corpoAtivar = rota.request().postDataJSON();
    doisFatoresAtivo = true;
    await rota.fulfill({
      json: {
        mensagem: "Autenticação em dois fatores ativada.",
        codigosRecuperacao: ["AAAAA-BBBBB", "CCCCC-DDDDD"],
        seguranca: { doisFatoresAtivo: true },
      },
    });
  });

  let corpoExportar = null;
  await page.route("**/api/auth/exportar", (rota) => {
    corpoExportar = rota.request().postDataJSON();
    return rota.fulfill({
      json: {
        exportadoEm: "2026-12-29T12:00:00.000Z",
        versaoFormato: "1.0",
        usuario: { nome: "Maria Silva", email: "maria@exemplo.com" },
        dados: { contas: [] },
      },
    });
  });

  await page.goto(`${servidor.url}/conta.html`);

  await expect(page.locator("#nomeConta")).toHaveText("Maria Silva");
  await expect(page.locator("#emailConta")).toHaveText("maria@exemplo.com");
  await expect(page.locator("#statusEmail")).toHaveText("Verificado");
  await expect(page.locator("#status2fa")).toHaveText("Desativado");
  await expect(page.locator("#doisFatoresInativo")).toBeVisible();
  await expect(page.locator("#doisFatoresAtivo")).toBeHidden();

  await page.locator("#btnConfigurar2fa").click();
  await expect(page.locator("#chaveManual")).toHaveText("JBSWY3DPEHPK3PXP");
  await expect(page.locator("#contaAutenticador")).toHaveText(
    "maria@exemplo.com",
  );
  await expect(page.locator("#doisFatoresConfigurando")).toBeVisible();

  await page.locator("#codigoAtivar2fa").fill("123456");
  await page.locator("#btnAtivar2fa").click();

  await expect(
    page.locator("#listaCodigosRecuperacao li"),
  ).toHaveCount(2);
  await expect(page.locator("#listaCodigosRecuperacao")).toContainText(
    "AAAAA-BBBBB",
  );
  await expect(page.locator("#doisFatoresAtivo")).toBeVisible();
  await expect(page.locator("#status2fa")).toHaveText("Ativo");
  expect(corpoAtivar).toEqual({ codigo: "123456" });

  await page.locator("#senhaExportacao").fill("Cacau-Forte-4821");
  await page.locator("#codigoExportacao").fill("123456");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("#btnExportarDados").click(),
  ]);
  expect(corpoExportar).toEqual({
    senha: "Cacau-Forte-4821",
    codigo: "123456",
  });
  expect(download.suggestedFilename()).toBe("leon-dados.json");
  await expect(page.locator("#statusExportacao")).toContainText(
    "Exportação gerada",
  );

  const transbordo = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(transbordo).toBe(false);
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});

test("minha conta exige senha, 2FA e confirmação EXCLUIR para excluir", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.route("**/entrar.html", (rota) =>
    rota.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><html lang='pt-BR'><body><h1>Entrar</h1></body></html>",
    }),
  );
  await page.route("**/api/auth/me", (rota) =>
    rota.fulfill({
      json: {
        usuario: {
          id_usuario: 7,
          nome: "Maria Silva",
          email: "maria@exemplo.com",
        },
        termos: { pendente: false, versaoAceita: "1.0" },
        verificacaoEmail: { pendente: false },
        seguranca: { doisFatoresAtivo: true, emailVerificado: true },
      },
    }),
  );

  let corpoExclusao = null;
  await page.route("**/api/auth/conta", async (rota) => {
    expect(rota.request().method()).toBe("DELETE");
    corpoExclusao = rota.request().postDataJSON();
    await rota.fulfill({
      json: { mensagem: "Conta e dados excluídos permanentemente." },
    });
  });

  await page.goto(`${servidor.url}/conta.html`);
  await expect(page.locator("#status2fa")).toHaveText("Ativo");

  await page.locator("#btnAbrirExclusao").click();
  await expect(page.locator("#formExcluirConta")).toBeVisible();
  await expect(page.locator("#campoCodigoExclusao")).toBeVisible();

  await page.locator("#btnExcluirConta").click();
  await expect(page.locator("#erroSenhaExclusao")).toContainText(
    "Informe sua senha",
  );

  await page.locator("#senhaExclusao").fill("Cacau-Forte-4821");
  await page.locator("#btnExcluirConta").click();
  await expect(page.locator("#erroCodigoExclusao")).toContainText(
    "código do autenticador",
  );

  await page.locator("#codigoExclusao").fill("123456");
  await page.locator("#confirmacaoExclusao").fill("excluir");
  await page.locator("#btnExcluirConta").click();
  await expect(page.locator("#erroConfirmacaoExclusao")).toContainText(
    "EXCLUIR",
  );

  await page.locator("#confirmacaoExclusao").fill("EXCLUIR");
  await page.locator("#btnExcluirConta").click();
  await page.waitForURL("**/entrar.html");

  expect(corpoExclusao).toEqual({
    senha: "Cacau-Forte-4821",
    codigo: "123456",
    confirmacao: "EXCLUIR",
  });
  expect(await page.evaluate(() => window.__alertas)).toEqual([]);
});

test("desativar 2FA com senha incorreta mostra erro sem redirecionar", async ({
  page,
}) => {
  await prepararSemAlertas(page);
  await page.route("**/api/auth/me", (rota) =>
    rota.fulfill({
      json: {
        usuario: { nome: "Maria Silva", email: "maria@exemplo.com" },
        termos: { pendente: false, versaoAceita: "1.0" },
        verificacaoEmail: { pendente: false },
        seguranca: { doisFatoresAtivo: true, emailVerificado: true },
      },
    }),
  );
  await page.route("**/api/auth/2fa/desativar", (rota) =>
    rota.fulfill({ status: 401, json: { erro: "Senha incorreta." } }),
  );

  await page.goto(`${servidor.url}/conta.html`);
  await expect(page.locator("#doisFatoresAtivo")).toBeVisible();

  await page.locator("#senhaDesativar2fa").fill("senha-errada-123");
  await page.locator("#codigoDesativar2fa").fill("123456");
  await page.locator("#btnDesativar2fa").click();

  await expect(page.locator("#erroSenhaDesativar2fa")).toContainText(
    "Senha incorreta.",
  );
  expect(new URL(page.url()).pathname).toBe("/conta.html");
  await expect(page.locator("#btnDesativar2fa")).toBeEnabled();
});
