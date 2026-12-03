// Pontuação de duplicidade no navegador. Mesma regra de public.pontuar_duplicidade (teste de banco compara).
import { chaveUrl } from "./regras";

export interface ConfigDuplicados {
  pesos: Record<Sinal, number>;
  limite_aviso: number;
  limite_alto: number;
}

export type Sinal = "titulo" | "site" | "dominio" | "pdf" | "contato" | "prazo" | "valor" | "descricao" | "hub";

export const SINAL_LABEL: Record<Sinal, string> = {
  titulo: "Título parecido",
  site: "Mesmo site",
  dominio: "Mesmo domínio do site",
  pdf: "Mesmo PDF",
  contato: "Mesmo contato",
  prazo: "Prazo igual ou próximo",
  valor: "Mesmo valor",
  descricao: "Descrição parecida",
  hub: "Mesmo hub",
};

export const CONFIG_PADRAO: ConfigDuplicados = {
  pesos: { titulo: 45, site: 55, dominio: 10, pdf: 50, contato: 15, prazo: 15, valor: 15, descricao: 15, hub: 5 },
  limite_aviso: 40,
  limite_alto: 70,
};

export type Sinais = Partial<Record<Sinal, { pontos: number; similaridade?: number }>>;

const ACENTOS: Record<string, string> = Object.fromEntries(
  [..."ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ"].map((c, i) => [c, "AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn"[i]!]),
);

/** Igual a public.normalizar_titulo: sem acentos, minúsculas, só letras e números. */
export function normalizarTitulo(t: string | null | undefined): string | null {
  const s = [...(t ?? "")].map((c) => ACENTOS[c] ?? c).join("").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return s || null;
}

/** Trigramas como o pg_trgm: cada palavra com "  " antes e " " depois. */
function trigramas(s: string): Set<string> {
  const out = new Set<string>();
  for (const palavra of s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    const p = `  ${palavra} `;
    for (let i = 0; i + 3 <= p.length; i++) out.add(p.slice(i, i + 3));
  }
  return out;
}

/** similarity() do pg_trgm: trigramas em comum ÷ trigramas na união. */
export function similaridade(a: string | null | undefined, b: string | null | undefined): number {
  const A = trigramas(a ?? "");
  const B = trigramas(b ?? "");
  if (!A.size || !B.size) return 0;
  let comum = 0;
  for (const t of A) if (B.has(t)) comum++;
  return comum / (A.size + B.size - comum);
}

const dominio = (chave: string) => chave.split("/")[0]!.split("?")[0]! || null;
const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
const faixa = (v: number, de: number, ate: number) => Math.min(1, Math.max(0, (v - de) / (ate - de)));
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Comparavel {
  titulo?: string | null;
  site?: string | null;
  pdf_urls?: string[] | null;
  contato?: string | null;
  deadline?: string | null;
  prazo_continuo?: boolean | null;
  trt_maior_valor?: number | null;
  valor_maximo?: number | null;
  descricao?: string | null;
  hub?: string | null;
}

export function pontuarPar(p: Comparavel, e: Comparavel, c: ConfigDuplicados = CONFIG_PADRAO): { pontos: number; sinais: Sinais } {
  const w = c.pesos;
  const sinais: Sinais = {};
  let total = 0;
  const soma = (s: Sinal, pts: number, sim?: number) => {
    if (pts <= 0) return;
    total += pts;
    sinais[s] = sim === undefined ? { pontos: Math.round(pts) } : { pontos: Math.round(pts), similaridade: r2(sim) };
  };

  const ta = normalizarTitulo(p.titulo);
  const tb = normalizarTitulo(e.titulo);
  if (ta && tb) {
    const sim = similaridade(ta, tb);
    soma("titulo", w.titulo * faixa(sim, 0.5, 0.9), sim);
  }
  const ka = chaveUrl(p.site);
  const kb = chaveUrl(e.site);
  if (ka && ka === kb) soma("site", w.site);
  else if (ka && kb && dominio(ka) && dominio(ka) === dominio(kb)) soma("dominio", w.dominio);

  const pdfsB = new Set((e.pdf_urls ?? []).map(chaveUrl));
  if ((p.pdf_urls ?? []).some((u) => pdfsB.has(chaveUrl(u)))) soma("pdf", w.pdf);

  const ca = (p.contato ?? "").trim().toLowerCase();
  if (ca && ca === (e.contato ?? "").trim().toLowerCase()) soma("contato", w.contato);

  if (p.deadline && e.deadline && p.deadline === e.deadline) soma("prazo", w.prazo);
  else if ((p.deadline && e.deadline && dias(p.deadline, e.deadline) <= 3) || (p.prazo_continuo && e.prazo_continuo)) soma("prazo", w.prazo / 2);

  const va = p.trt_maior_valor ?? p.valor_maximo ?? null;
  const vb = e.trt_maior_valor ?? e.valor_maximo ?? null;
  if (va !== null && vb !== null && Number(va) === Number(vb)) soma("valor", w.valor);

  const da = (p.descricao ?? "").slice(0, 600).toLowerCase();
  const db = (e.descricao ?? "").slice(0, 600).toLowerCase();
  if (da.length >= 30 && db.length >= 30) {
    const sim = similaridade(da, db);
    soma("descricao", w.descricao * faixa(sim, 0.4, 0.8), sim);
  }
  const ha = (p.hub ?? "").trim().toLowerCase();
  if (ha && ha === (e.hub ?? "").trim().toLowerCase()) soma("hub", w.hub);

  // Sem semelhança de conteúdo (título, descrição ou PDF), no máximo "possível":
  // mesmo site de listagem + contato + prazo não bastam para "muito provável".
  if (!sinais.titulo && !sinais.descricao && !sinais.pdf) total = Math.min(total, c.limite_alto - 1);

  return { pontos: Math.min(100, Math.round(total)), sinais };
}

export type NivelDup = "alto" | "possivel";
export const nivelDaPontuacao = (pontos: number, c: ConfigDuplicados): NivelDup | null =>
  pontos >= c.limite_alto ? "alto" : pontos >= c.limite_aviso ? "possivel" : null;

const PALAVRAS_VAZIAS = new Set(["edital", "editais", "chamada", "publica", "programa", "premio", "para", "2024", "2025", "2026", "2027"]);

/**
 * Repetidos dentro do próprio arquivo: para cada linha, a linha anterior mais parecida (≥ limite de aviso).
 * Só pontua pares que dividem o domínio do site ou 2+ palavras do título, para não comparar tudo com tudo.
 */
export function duplicadosNoArquivo(
  itens: Comparavel[],
  c: ConfigDuplicados = CONFIG_PADRAO,
): ({ pos: number; pontos: number; sinais: Sinais; nivel: NivelDup } | null)[] {
  const porChave = new Map<string, number[]>();
  return itens.map((item, i) => {
    const chaves = new Set<string>();
    const k = chaveUrl(item.site);
    if (k && dominio(k)) chaves.add(`d:${dominio(k)}`);
    for (const p of (normalizarTitulo(item.titulo) ?? "").split(" ")) if (p.length >= 4 && !PALAVRAS_VAZIAS.has(p)) chaves.add(`t:${p}`);

    const comuns = new Map<number, number>();
    for (const ch of chaves) {
      for (const j of porChave.get(ch) ?? []) comuns.set(j, (comuns.get(j) ?? 0) + (ch.startsWith("d:") ? 2 : 1));
      porChave.set(ch, [...(porChave.get(ch) ?? []), i]);
    }
    let melhor: { pos: number; pontos: number; sinais: Sinais; nivel: NivelDup } | null = null;
    for (const [j, n] of comuns) {
      if (n < 2) continue;
      const r = pontuarPar(item, itens[j]!, c);
      const nivel = nivelDaPontuacao(r.pontos, c);
      if (nivel && (!melhor || r.pontos > melhor.pontos)) melhor = { pos: j, ...r, nivel };
    }
    return melhor;
  });
}
