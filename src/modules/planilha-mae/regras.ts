// Regras puras da Planilha Mãe: parser de valor, URLs, faixas de prazo e regras de preenchimento.

// ---------------------------------------------------------------------
// Parser de valor (5.6)
// ---------------------------------------------------------------------
export interface ValorInterpretado {
  minimo: number | null;
  maximo: number | null;
  moeda: string | null;
  obs: string | null;
}

const MOEDAS: [RegExp, string][] = [
  [/R\$|\bBRL\b|\breais?\b/i, "BRL"],
  [/US\$|U\$|\bUSD\b|\bUS\b|d[óo]lar/i, "USD"],
  [/€|\bEUR\b|\beuros?\b/i, "EUR"],
  [/£|\bGBP\b|\blibras?\b/i, "GBP"],
  [/\$/, "USD"],
];

/** "4.690,96" → 4690.96; "180,000.00" → 180000; "180.000" → 180000; "1,5" → 1.5 */
export function lerNumero(bruto: string): number | null {
  const s = bruto.replace(/[.,]+$/, "");
  if (!s) return null;
  const temPonto = s.includes(".");
  const temVirgula = s.includes(",");
  let normal = s;
  if (temPonto && temVirgula) {
    const decimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    normal = decimal === "," ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (temVirgula) {
    normal = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (temPonto) {
    normal = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s;
  }
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

const MULTIPLICADORES: [RegExp, number][] = [
  [/^\s*(bi|bilh(ão|ao|ões|oes)|billions?)\b/i, 1e9],
  [/^\s*(mi|milh(ão|ao|ões|oes)|millions?|mm)\b/i, 1e6],
  [/^\s*(mil|k)\b/i, 1e3],
];

export function interpretarValor(texto: string | null | undefined): ValorInterpretado {
  const t = (texto ?? "").trim();
  if (!t) return { minimo: null, maximo: null, moeda: null, obs: null };
  const moeda = MOEDAS.find(([re]) => re.test(t))?.[1] ?? null;

  const numeros: number[] = [];
  const re = /\d[\d.,]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    let n = lerNumero(m[0]);
    if (n === null) continue;
    const depois = t.slice(m.index + m[0].length);
    const mult = MULTIPLICADORES.find(([r]) => r.test(depois));
    if (mult) n *= mult[1];
    numeros.push(n);
  }

  const baixo = t.toLowerCase();
  const obs: string[] = [];
  // \b não reconhece letras acentuadas; por isso as bordas com \p{L}.
  if (/(^|[^\p{L}])at[ée](?!\p{L})/u.test(baixo)) obs.push("até");
  if (/(^|[^\p{L}])vari(ante|ável|avel|a)(?!\p{L})/u.test(baixo)) obs.push("variante por projeto");
  if (/\ba partir de\b|\bm[ií]nimo\b/.test(baixo)) obs.push("a partir de");
  if (numeros.length >= 2) obs.push("faixa");

  if (numeros.length === 0) return { minimo: null, maximo: null, moeda, obs: t };
  const maior = Math.max(...numeros);
  const menor = Math.min(...numeros);
  const soMinimo = numeros.length === 1 && obs.includes("a partir de");
  return {
    minimo: numeros.length >= 2 || soMinimo ? menor : null,
    maximo: soMinimo ? null : maior,
    moeda,
    obs: obs.length ? [...new Set(obs)].join("; ") : null,
  };
}

// ---------------------------------------------------------------------
// URLs
// ---------------------------------------------------------------------
/** Para gravar: sem espaços e sem parâmetros utm_*. */
export function limparUrl(url: string | null | undefined): string {
  const t = (url ?? "").trim();
  if (!t) return "";
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
    [...u.searchParams.keys()].filter((k) => k.toLowerCase().startsWith("utm_")).forEach((k) => u.searchParams.delete(k));
    let s = u.toString();
    if (!/^[a-z]+:\/\//i.test(t)) s = s.replace(/^https:\/\//, "");
    if (!t.endsWith("/") && s.endsWith("/") && !u.search && !u.hash) s = s.slice(0, -1);
    return s;
  } catch {
    return t;
  }
}

/** Chave de comparação para duplicados: sem protocolo, sem www, sem utm_*, sem barra final, minúsculas. */
/** Mesma regra da função SQL public.chave_url (o teste de banco compara as duas). */
export function chaveUrl(url: string | null | undefined): string {
  const v = (url ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .replace(/#.*$/, "");
  if (!v) return "";
  const [base = "", ...resto] = v.split("?");
  const params = resto.join("?").split("&").filter((p) => p && !p.startsWith("utm_"));
  const caminho = base.replace(/\/+$/, "");
  return params.length ? `${caminho}?${params.join("&")}` : caminho;
}

// ---------------------------------------------------------------------
// Prazo (5.4.3)
// ---------------------------------------------------------------------
export type FaixaPrazo = "vencido" | "urgente" | "proximo" | "longe" | "continuo";

export const FAIXA_PRAZO: Record<FaixaPrazo, { cor: string; rotulo: string }> = {
  vencido: { cor: "#EA4335", rotulo: "Vencido" },
  urgente: { cor: "#FF6D01", rotulo: "Menos de 7 dias" },
  proximo: { cor: "#FBBC04", rotulo: "7 a 30 dias" },
  longe: { cor: "#34A853", rotulo: "Mais de 30 dias" },
  continuo: { cor: "#34A853", rotulo: "Prazo contínuo" },
};

const diaUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Dias até o prazo (0 = hoje). Hoje ainda está aberto. */
export function diasAte(deadline: string, hoje: string) {
  return Math.round((diaUTC(deadline) - diaUTC(hoje)) / 86_400_000);
}

export function faixaPrazo(deadline: string | null, continuo: boolean, hoje: string): FaixaPrazo | null {
  if (continuo) return "continuo";
  if (!deadline) return null;
  const d = diasAte(deadline, hoje);
  if (d < 0) return "vencido";
  if (d < 7) return "urgente";
  if (d <= 30) return "proximo";
  return "longe";
}

// ---------------------------------------------------------------------
// Regras de preenchimento (5.7)
// ---------------------------------------------------------------------
export type AcaoRegra = "obrigatorio" | "padrao" | "exigir_valor" | "evitar_valor";

export interface Regra {
  id: string;
  descricao: string;
  campo: string;
  acao: AcaoRegra;
  valor: string | null;
  quando_campo: string | null;
  quando_valor: string | null;
  severidade: "erro" | "aviso";
  ativo: boolean;
  ordem: number;
}

export interface Problema {
  campo: string;
  mensagem: string;
  severidade: "erro" | "aviso";
}

type Registro = Record<string, unknown>;

const vazio = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);
const contem = (v: unknown, alvo: string) => (Array.isArray(v) ? v.includes(alvo) : String(v ?? "") === alvo);

function preenchido(r: Registro, campo: string) {
  // "Prazo contínuo" conta como prazo preenchido.
  if (campo === "deadline" && r.prazo_continuo === true) return true;
  return !vazio(r[campo]);
}

function vale(regra: Regra, r: Registro) {
  if (!regra.ativo) return false;
  if (!regra.quando_campo) return true;
  return contem(r[regra.quando_campo], regra.quando_valor ?? "");
}

/**
 * Aplica valores padrão e devolve o registro ajustado com erros e avisos.
 * Erro impede salvar; aviso só informa.
 */
export function avaliarRegras<T extends Registro>(registro: T, regras: Regra[]): { valores: T; problemas: Problema[] } {
  const ordenadas = [...regras].sort((a, b) => a.ordem - b.ordem);
  const valores: Registro = { ...registro };
  for (const r of ordenadas) {
    if (r.acao !== "padrao" || !vale(r, valores) || !vazio(valores[r.campo]) || r.valor === null) continue;
    valores[r.campo] = Array.isArray(registro[r.campo]) ? [r.valor] : r.valor;
  }
  const problemas: Problema[] = [];
  for (const r of ordenadas) {
    if (!vale(r, valores)) continue;
    const v = valores[r.campo];
    let falhou = false;
    if (r.acao === "obrigatorio") falhou = !preenchido(valores, r.campo);
    else if (r.acao === "exigir_valor")
      falhou = !vazio(v) && (Array.isArray(v) ? v.some((x) => x !== r.valor) : String(v) !== r.valor);
    else if (r.acao === "evitar_valor") falhou = contem(v, r.valor ?? "");
    if (falhou) problemas.push({ campo: r.campo, mensagem: r.descricao, severidade: r.severidade });
  }
  return { valores: valores as T, problemas };
}

// ---------------------------------------------------------------------
// Mesclar duplicado (5.4.5): o original manda; o candidato só preenche o que está vazio.
// Listas (categorias, estados, leis, países, PDFs) viram a união das duas.
// ---------------------------------------------------------------------
const NAO_MESCLAR = new Set(["id", "parent_id", "situacao", "protegido", "created_by", "created_at", "updated_at", "import_batch_id", "data_add", "subiu_no_site", "chave_site", "trt_categoria", "trt_menor_data_deadline", "trt_deadline_obs"]);

export function mesclarEditais(original: Record<string, unknown>, candidato: Record<string, unknown>): Record<string, unknown> {
  const mudancas: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(candidato)) {
    if (NAO_MESCLAR.has(k) || vazio(v)) continue;
    const atual = original[k];
    if (Array.isArray(v)) {
      const base = Array.isArray(atual) ? (atual as unknown[]) : [];
      const uniao = [...base, ...v.filter((x) => !base.includes(x))];
      if (uniao.length !== base.length) mudancas[k] = uniao;
    } else if (k === "deadline") {
      if (!original.prazo_continuo && vazio(atual)) mudancas[k] = v;
    } else if (k === "prazo_continuo") {
      if (v === true && vazio(original.deadline) && !original.prazo_continuo) mudancas[k] = true;
    } else if (vazio(atual)) mudancas[k] = v;
  }
  return mudancas;
}
