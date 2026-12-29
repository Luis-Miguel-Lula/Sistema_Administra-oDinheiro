const { test, expect } = require("@playwright/test");
const path = require("node:path");

const raiz = path.join(__dirname, "..");

async function carregarComponentes(page) {
  await page.setContent(`<!doctype html>
    <html lang="pt-BR">
      <head><meta charset="utf-8"><title>Teste de componentes</title></head>
      <body>
        <button id="abrir" type="button">Abrir diálogo</button>
        <div id="estado"></div>
        <dialog id="dlg" class="dialogo" aria-labelledby="dlgTitulo">
          <div class="dialogo-conteudo">
            <h2 id="dlgTitulo" class="dialogo-titulo">Nova conta</h2>
            <div class="campo">
              <label for="nome">Nome</label>
              <input id="nome" type="text" />
            </div>
            <div class="campo">
              <label for="valor">Valor</label>
              <input id="valor" type="text" />
            </div>
            <div class="dialogo-acoes">
              <button id="cancelar" class="btn btn-secundario" type="button">Cancelar</button>
              <button id="salvar" class="btn btn-primario" type="button">Salvar</button>
            </div>
          </div>
        </dialog>
      </body>
    </html>`);

  for (const css of ["tokens.css", "base.css", "components.css"]) {
    await page.addStyleTag({ path: path.join(raiz, "frontend", "css", css) });
  }

  await page.addScriptTag({ path: path.join(raiz, "frontend", "js", "estados.js") });
  await page.addScriptTag({ path: path.join(raiz, "frontend", "js", "dialogos.js") });
}

test("diálogo abre com foco inicial, prende o Tab, fecha com Escape e devolve o foco", async ({ page }) => {
  await carregarComponentes(page);

  await page.locator("#abrir").focus();
  await page.evaluate(() => {
    MF.abrirDialogo(document.getElementById("dlg"), { focoInicial: "#nome" });
  });

  const dialogo = page.locator("#dlg");
  await expect(dialogo).toHaveJSProperty("open", true);
  await expect(page.locator("#nome")).toBeFocused();

  await page.locator("#salvar").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#nome")).toBeFocused();

  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#salvar")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialogo).toHaveJSProperty("open", false);
  await expect(page.locator("#abrir")).toBeFocused();
});

test("confirmarAcao resolve true ao confirmar e false ao cancelar", async ({ page }) => {
  await carregarComponentes(page);

  await page.evaluate(() => {
    window.__resultado = "pendente";
    MF.confirmarAcao({
      titulo: "Excluir conta?",
      descricao: "Essa ação não pode ser desfeita.",
      rotuloConfirmar: "Excluir",
    }).then((valor) => {
      window.__resultado = valor;
    });
  });

  const confirmacao = page.locator("dialog.dialogo-confirmacao");
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao).toContainText("Excluir conta?");
  await expect(confirmacao).toContainText("Essa ação não pode ser desfeita.");

  await confirmacao.getByRole("button", { name: "Cancelar" }).click();
  await expect.poll(() => page.evaluate(() => window.__resultado)).toBe(false);
  await expect(confirmacao).toHaveCount(0);

  await page.evaluate(() => {
    window.__resultado = "pendente";
    MF.confirmarAcao({
      titulo: "Pagar fatura?",
      descricao: "O valor será debitado da conta selecionada.",
      rotuloConfirmar: "Pagar",
    }).then((valor) => {
      window.__resultado = valor;
    });
  });

  const segunda = page.locator("dialog.dialogo-confirmacao");
  await expect(segunda).toBeVisible();
  await segunda.getByRole("button", { name: "Pagar" }).click();
  await expect.poll(() => page.evaluate(() => window.__resultado)).toBe(true);
});

test("estadoErro mostra o tom do Leon$ e o botão Tentar novamente dispara o callback", async ({ page }) => {
  await carregarComponentes(page);

  await page.evaluate(() => {
    window.__tentativas = 0;
    document.getElementById("estado").innerHTML = MF.estadoErro({
      aoTentarNovamente() {
        window.__tentativas += 1;
      },
    });
  });

  await expect(page.getByText("Não consegui carregar seus dados agora.")).toBeVisible();
  const botao = page.getByRole("button", { name: "Tentar novamente" });
  await expect(botao).toBeVisible();

  const ilustracao = page.locator("#estado img.estado-ilustracao");
  await expect(ilustracao).toHaveAttribute("alt", "");
  await expect(ilustracao).toHaveAttribute("aria-hidden", "true");

  await botao.click();
  await expect.poll(() => page.evaluate(() => window.__tentativas)).toBe(1);
});
