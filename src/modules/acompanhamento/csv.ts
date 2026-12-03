/** CSV em UTF-8 com BOM (abre certo no Excel), campos entre aspas, separador vírgula. */
export function gerarCsv(cabecalho: string[], linhas: (string | number | null | undefined)[][]): string {
  const campo = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return "﻿" + [cabecalho, ...linhas].map((l) => l.map(campo).join(",")).join("\r\n");
}

export function baixarCsv(nome: string, cabecalho: string[], linhas: (string | number | null | undefined)[][]) {
  const blob = new Blob([gerarCsv(cabecalho, linhas)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
