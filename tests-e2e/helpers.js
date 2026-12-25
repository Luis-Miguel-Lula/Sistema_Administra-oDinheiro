const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const RAIZ_FRONTEND = path.join(__dirname, "..", "frontend");

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

/**
 * Sobe um servidor HTTP local servindo apenas a pasta frontend/.
 * Permite testar as páginas reais com as APIs interceptadas via page.route.
 */
async function iniciarServidorEstatico() {
  const servidor = http.createServer((requisicao, resposta) => {
    let caminhoRelativo = decodeURIComponent(
      new URL(requisicao.url, "http://127.0.0.1").pathname,
    );

    if (caminhoRelativo === "/") {
      caminhoRelativo = "/index.html";
    }

    const arquivo = path.normalize(path.join(RAIZ_FRONTEND, caminhoRelativo));

    if (!arquivo.startsWith(RAIZ_FRONTEND)) {
      resposta.writeHead(403, { "content-type": "text/plain" });
      resposta.end("Proibido");
      return;
    }

    fs.readFile(arquivo, (erro, conteudo) => {
      if (erro) {
        resposta.writeHead(404, { "content-type": "application/json" });
        resposta.end(JSON.stringify({ erro: "Não encontrado" }));
        return;
      }

      const tipo = TIPOS[path.extname(arquivo)] || "application/octet-stream";
      resposta.writeHead(200, { "content-type": tipo });
      resposta.end(conteudo);
    });
  });

  await new Promise((resolver) => servidor.listen(0, "127.0.0.1", resolver));
  const { port } = servidor.address();

  return {
    url: `http://127.0.0.1:${port}`,
    fechar: () =>
      new Promise((resolver) => {
        servidor.closeAllConnections();
        servidor.close(resolver);
      }),
  };
}

function mockarUsuario(page, nome = "Maria Silva") {
  return page.route("**/api/auth/me", (rota) =>
    rota.fulfill({
      json: {
        usuario: {
          id_usuario: 1,
          nome,
          email: "maria@exemplo.com",
        },
      },
    }),
  );
}

function mockarLogout(page) {
  return page.route("**/api/auth/logout", (rota) =>
    rota.fulfill({ json: { mensagem: "Sessão encerrada." } }),
  );
}

module.exports = {
  iniciarServidorEstatico,
  mockarUsuario,
  mockarLogout,
};
