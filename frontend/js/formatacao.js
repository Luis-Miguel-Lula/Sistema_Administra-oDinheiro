/* =========================================================
   Leon$ — Utilitários de formatação (pt-BR)
   Script clássico: expõe funções em globalThis.MF no navegador
   e module.exports no Node (para testes).
   ========================================================= */

(function (raiz, fabrica) {
  const utilitarios = fabrica();

  if (typeof module === "object" && module.exports) {
    module.exports = utilitarios;
  } else {
    raiz.MF = raiz.MF || {};
    Object.assign(raiz.MF, utilitarios);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAPA_ESCAPE = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  /**
   * Escapa texto para interpolação segura em HTML.
   * @param {unknown} valor
   * @returns {string}
   */
  function escaparHTML(valor) {
    if (valor === null || valor === undefined) {
      return "";
    }

    return String(valor).replace(/[&<>"']/g, (caractere) => MAPA_ESCAPE[caractere]);
  }

  /**
   * Formata um número como moeda brasileira (R$).
   * Valores não finitos são tratados como zero.
   * @param {unknown} valor
   * @returns {string}
   */
  function moedaBRL(valor) {
    const numero = Number(valor);
    const seguro = Number.isFinite(numero) ? numero : 0;

    return seguro
      .toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })
      .replace(/\u00a0/g, " ");
  }

  /**
   * Converte data ISO ("YYYY-MM-DD" ou ISO completo) para "DD/MM/AAAA".
   * Datas sem horário são lidas como locais, sem deslocamento de fuso.
   * @param {unknown} valor
   * @returns {string}
   */
  function dataBR(valor) {
    if (valor === null || valor === undefined || valor === "") {
      return "";
    }

    if (typeof valor === "string") {
      const somenteData = valor.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (somenteData) {
        return `${somenteData[3]}/${somenteData[2]}/${somenteData[1]}`;
      }
    }

    const data = valor instanceof Date ? valor : new Date(valor);
    if (Number.isNaN(data.getTime())) {
      return "";
    }

    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(data);
  }

  /**
   * Converte texto monetário brasileiro ("1.234,50", "R$ 1.234,50")
   * em número. Retorna NaN quando o texto não é um valor válido.
   * @param {unknown} texto
   * @returns {number}
   */
  function numeroMonetario(texto) {
    if (typeof texto === "number") {
      return Number.isFinite(texto) ? texto : NaN;
    }

    if (texto === null || texto === undefined) {
      return NaN;
    }

    let limpo = String(texto)
      .trim()
      .replace(/[Rr]\$\s*/g, "")
      .replace(/[\s\u00a0]/g, "");

    if (!limpo) {
      return NaN;
    }

    let negativo = false;
    if (/^\(.*\)$/.test(limpo)) {
      negativo = true;
      limpo = limpo.slice(1, -1);
    }

    if (limpo.includes(",")) {
      limpo = limpo.replace(/\./g, "").replace(",", ".");
    } else if (/^-?\d{1,3}(\.\d{3})+$/.test(limpo)) {
      limpo = limpo.replace(/\./g, "");
    }

    if (!/^-?\d+(\.\d+)?$/.test(limpo)) {
      return NaN;
    }

    const numero = Number(limpo);
    return negativo ? -numero : numero;
  }

  return { escaparHTML, moedaBRL, dataBR, numeroMonetario };
});
