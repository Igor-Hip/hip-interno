// CSV puro: leitura (codificação, delimitador, aspas, quebras de linha) e geração.

export interface CsvLido {
  cabecalho: string[];
  linhas: string[][];
  delimitador: "," | ";" | "\t";
  codificacao: "UTF-8" | "UTF-8 com BOM" | "Windows-1252";
}

/** UTF-8 com ou sem BOM; se não for UTF-8 válido, cai para Windows-1252 (Excel antigo). */
export function decodificar(bytes: ArrayBuffer | Uint8Array): { texto: string; codificacao: CsvLido["codificacao"] } {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const bom = b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;
  try {
    const texto = new TextDecoder("utf-8", { fatal: true }).decode(bom ? b.subarray(3) : b);
    return { texto, codificacao: bom ? "UTF-8 com BOM" : "UTF-8" };
  } catch {
    return { texto: new TextDecoder("windows-1252").decode(b), codificacao: "Windows-1252" };
  }
}

/** Escolhe o delimitador que mais aparece fora de aspas na primeira linha. */
export function detectarDelimitador(texto: string): CsvLido["delimitador"] {
  const conta: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let aspas = false;
  for (const c of texto) {
    if (c === '"') aspas = !aspas;
    else if (!aspas && (c === "\n" || c === "\r")) break;
    else if (!aspas && c in conta) conta[c]!++;
  }
  return (Object.entries(conta).sort((a, b) => b[1] - a[1])[0]![1] > 0
    ? Object.entries(conta).sort((a, b) => b[1] - a[1])[0]![0]
    : ",") as CsvLido["delimitador"];
}

/** RFC 4180: aspas duplas, "" como aspas literais, quebras de linha dentro de campos, CRLF ou LF. */
export function lerCsv(texto: string, delimitador = detectarDelimitador(texto)): Omit<CsvLido, "codificacao"> {
  const t = texto.replace(/^﻿/, "");
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (aspas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else aspas = false;
      } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === delimitador) {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else campo += c;
  }
  if (campo !== "" || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  const uteis = linhas.filter((l) => l.some((c) => c.trim() !== ""));
  const [cabecalho = [], ...resto] = uteis;
  return { cabecalho: cabecalho.map((c) => c.trim()), linhas: resto, delimitador };
}

export function gerarCsv(
  linhas: (string | number | null | undefined)[][],
  { delimitador = ",", bom = true }: { delimitador?: string; bom?: boolean } = {},
): string {
  const campo = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return (bom ? "﻿" : "") + linhas.map((l) => l.map(campo).join(delimitador)).join("\n") + "\n";
}

export function baixarArquivo(conteudo: string, nome: string, tipo = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cabeçalho comparável: minúsculas, sem acentos, sem pontuação nas pontas. */
export const normalizarCabecalho = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[?:]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// ---------------------------------------------------------------------
// Datas: dd/mm/aaaa, AAAA-MM-DD e número de série do Google Sheets (ex.: 45982).
// ---------------------------------------------------------------------
export function lerData(bruto: string | null | undefined): string | null {
  const s = (bruto ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valida(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) {
    const ano = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    return valida(ano, +m[2]!, +m[1]!);
  }
  if (/^\d{4,6}(\.\d+)?$/.test(s)) {
    const serie = Math.floor(Number(s));
    if (serie < 20000 || serie > 80000) return null; // fora de ~1954–2119: não é data
    const d = new Date(Date.UTC(1899, 11, 30) + serie * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function valida(a: number, m: number, d: number) {
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? dt.toISOString().slice(0, 10)
    : null;
}

export const formatarDataCsv = (iso: string | null | undefined, formato: "iso" | "br") =>
  !iso ? "" : formato === "iso" ? iso : iso.split("-").reverse().join("/");

// ---------------------------------------------------------------------
// Estados: regiões viram UFs na exportação.
// ---------------------------------------------------------------------
export const REGIOES: Record<string, string[]> = {
  "REGIÃO SUL": ["PR", "SC", "RS"],
  "REGIÃO SUDESTE": ["ES", "MG", "RJ", "SP"],
  "REGIÃO NORTE": ["AC", "AP", "AM", "PA", "RO", "RR", "TO"],
  "REGIÃO NORDESTE": ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "REGIÃO CENTROESTE": ["DF", "GO", "MT", "MS"],
};

export function expandirEstados(estados: string[]): string[] {
  const saida: string[] = [];
  for (const e of estados) {
    const chave = normalizarCabecalho(e).toUpperCase().replace("REGIAO", "REGIÃO").replace("CENTRO-OESTE", "CENTROESTE").replace("CENTRO OESTE", "CENTROESTE");
    const ufs = REGIOES[chave] ?? (e.trim() === "-" || !e.trim() ? [] : [e.trim().toUpperCase()]);
    for (const uf of ufs) if (!saida.includes(uf)) saida.push(uf);
  }
  return saida;
}

/** UFs que formam exatamente uma região voltam a ser a região (importação). */
export function compactarEstados(ufs: string[]): string[] {
  const conjunto = [...new Set(ufs.map((u) => u.trim().toUpperCase()).filter(Boolean))].sort();
  for (const [regiao, lista] of Object.entries(REGIOES)) {
    if (conjunto.length === lista.length && [...lista].sort().every((u, i) => u === conjunto[i])) return [regiao];
  }
  return conjunto;
}

/** Link de visualização do Google Drive → download direto (o que a plataforma aceita). */
export function linkDownloadDrive(url: string): string {
  const m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/.exec(url);
  return m ? `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&authuser=0` : url;
}
