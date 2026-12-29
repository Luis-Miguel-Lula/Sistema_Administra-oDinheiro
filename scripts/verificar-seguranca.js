#!/usr/bin/env node
"use strict";

// Verificação estática de vazamentos acidentalmente versionados no Leon$.
// Nunca imprime o conteúdo encontrado, apenas arquivo/linha e o tipo do achado.

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const RAIZ = path.join(__dirname, "..");

const DIRETORIOS_IGNORADOS = new Set([
  "node_modules",
  ".git",
  "test-results",
  "playwright-report",
  "test",
  "tests-e2e",
]);

const EXTENSOES_TEXTO = new Set([
  ".js",
  ".cjs",
  ".mjs",
  ".json",
  ".html",
  ".css",
  ".sql",
  ".md",
  ".txt",
  ".yml",
  ".yaml",
  ".xml",
  ".example",
  ".conf",
  ".env",
  ".sh",
]);

const PADROES_CONTEUDO = [
  {
    nome: "bloco de chave privada",
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  },
  {
    nome: "chave AWS",
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    nome: "chave Google API",
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/,
  },
  {
    nome: "token GitHub",
    regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  },
  {
    nome: "token Slack",
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  },
  {
    nome: "chave Stripe",
    regex: /\bsk_live_[0-9A-Za-z]{20,}\b/,
  },
  {
    nome: "chave Resend",
    regex: /\bre_[A-Za-z0-9]{20,}\b/,
  },
  {
    nome: "URL de banco com credenciais",
    regex:
      /\b(?:mysql|postgres(?:ql)?|mongodb(?:\+srv)?|redis):\/\/[^/\s:@'"]+:[^/\s@'"]+@/i,
  },
  {
    nome: "atribuição literal de segredo",
    regex:
      /\b(?:JWT_SECRET|DB_PASSWORD|RESEND_API_KEY|NEWSDATA_API_KEY|MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|SESSION_SECRET|APP_SECRET)\s*[:=]\s*["'`][^"'`\s]{8,}["'`]/,
  },
];

const ARQUIVOS_VERSIONADOS_PROIBIDOS = [
  { nome: "arquivo .env versionado", regex: /(^|\/)\.env($|\.)/i, exceto: /\.env\.example$/i },
  { nome: "chave/certificado privado versionado", regex: /\.(?:pem|key|p12|pfx)$/i },
  { nome: "chave SSH privada versionada", regex: /(^|\/)id_(?:rsa|ed25519|ecdsa)$/i },
];

function listarArquivos(diretorio = RAIZ, prefixo = "") {
  const encontrados = [];

  for (const entrada of fs.readdirSync(diretorio, { withFileTypes: true })) {
    const relativo = prefixo ? `${prefixo}/${entrada.name}` : entrada.name;

    if (entrada.isDirectory()) {
      if (DIRETORIOS_IGNORADOS.has(entrada.name)) {
        continue;
      }
      encontrados.push(...listarArquivos(path.join(diretorio, entrada.name), relativo));
      continue;
    }

    encontrados.push(relativo);
  }

  return encontrados;
}

function arquivoIgnorado(relativo) {
  const base = path.posix.basename(relativo);

  if (relativo === "scripts/verificar-seguranca.js") {
    return true;
  }

  if (base.startsWith(".env")) {
    return true;
  }

  if (base === "package-lock.json") {
    return true;
  }

  const extensao = path.posix.extname(base).toLowerCase();
  return extensao ? !EXTENSOES_TEXTO.has(extensao) : false;
}

function escanearConteudo(relativo) {
  const caminho = path.join(RAIZ, relativo);
  const estatistica = fs.statSync(caminho);

  if (estatistica.size > 2 * 1024 * 1024) {
    return [];
  }

  const conteudo = fs.readFileSync(caminho, "utf8");
  const linhas = conteudo.split(/\r?\n/);
  const achados = [];

  for (const padrao of PADROES_CONTEUDO) {
    linhas.forEach((linha, indice) => {
      if (padrao.regex.test(linha)) {
        achados.push({
          arquivo: relativo,
          linha: indice + 1,
          tipo: padrao.nome,
        });
      }
    });
  }

  return achados;
}

function verificarArquivosVersionados() {
  const achados = [];
  let versionados;

  try {
    versionados = execFileSync("git", ["ls-files"], {
      cwd: RAIZ,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split(/\r?\n/)
      .filter(Boolean);
  } catch (erro) {
    return [
      {
        arquivo: "(git)",
        linha: 0,
        tipo: "não foi possível listar arquivos versionados",
      },
    ];
  }

  for (const arquivo of versionados) {
    for (const regra of ARQUIVOS_VERSIONADOS_PROIBIDOS) {
      if (regra.exceto && regra.exceto.test(arquivo)) {
        continue;
      }

      if (regra.regex.test(arquivo)) {
        achados.push({ arquivo, linha: 0, tipo: regra.nome });
      }
    }
  }

  return achados;
}

function verificarArquivosDeIgnoracao() {
  const achados = [];

  for (const nome of [".gitignore", ".dockerignore"]) {
    const caminho = path.join(RAIZ, nome);

    if (!fs.existsSync(caminho)) {
      achados.push({ arquivo: nome, linha: 0, tipo: "arquivo ausente" });
      continue;
    }

    const conteudo = fs.readFileSync(caminho, "utf8");
    const linhas = conteudo.split(/\r?\n/);

    if (!linhas.some((linha) => /^\s*(?:\*\*\/)?\.env\s*$/.test(linha))) {
      achados.push({
        arquivo: nome,
        linha: 0,
        tipo: "não ignora .env",
      });
    }
  }

  return achados;
}

function executar() {
  const achados = verificarArquivosVersionados();

  for (const relativo of listarArquivos()) {
    if (arquivoIgnorado(relativo)) {
      continue;
    }

    achados.push(...escanearConteudo(relativo));
  }

  achados.push(...verificarArquivosDeIgnoracao());

  if (achados.length === 0) {
    console.log("Leon$ — verificação de segurança: nenhum segredo ou vazamento encontrado.");
    return 0;
  }

  console.error(
    `Leon$ — verificação de segurança encontrou ${achados.length} possível(is) vazamento(s):`,
  );

  for (const achado of achados) {
    const local = achado.linha > 0 ? `${achado.arquivo}:${achado.linha}` : achado.arquivo;
    console.error(`- ${local} [${achado.tipo}]`);
  }

  return 1;
}

process.exitCode = executar();
