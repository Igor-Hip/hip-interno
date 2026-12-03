// Conversões entre a Planilha Mãe e os CSVs (perfil "Plataforma HipGlobal", 16 colunas e manual).
import { compactarEstados, expandirEstados, formatarDataCsv, lerData, linkDownloadDrive, normalizarCabecalho } from "./csv";
import { CAMPOS, valoresDe, type Campo, type Edital, type ItemLista, type NomeLista, type NovoEdital } from "./dados";
import { interpretarValor, lerNumero, limparUrl } from "./regras";

export const COLUNAS_PLATAFORMA = [
  "titulo", "descricao", "industrias", "categorias", "paises", "estados_uf", "moeda", "valor_minimo", "valor_maximo",
  "valor_maximo_por_projeto", "leis_incentivo", "proponente", "restricao_especifica", "tipo_prazo", "data_abertura",
  "data_encerramento", "requisitos", "criterios_elegibilidade", "processo_participacao", "contato", "website", "pdf_urls",
  "status",
] as const;
export type ColunaPlataforma = (typeof COLUNAS_PLATAFORMA)[number];

export type CampoMapeado = "industrias" | "categorias" | "paises" | "leis_incentivo" | "proponente" | "tipo_prazo" | "status";
export interface Mapeamento {
  id: string;
  campo: CampoMapeado;
  valor_interno: string;
  valor_plataforma: string;
  suposicao: boolean;
}

export const CAMPO_MAPEADO_LABEL: Record<CampoMapeado, string> = {
  industrias: "industrias ← Categoria",
  categorias: "categorias ← Tipo de Incentivo",
  paises: "paises ← Países",
  leis_incentivo: "leis_incentivo ← Leis de Incentivo",
  proponente: "proponente ← PJ ou PF",
  tipo_prazo: "tipo_prazo ← Deadline (data / continuo)",
  status: "status ← Situação (aberto / vencido)",
};

export interface ColunaPerfil {
  cabecalho: string;
  /** "plat.<coluna>" (regras da plataforma) ou "campo.<chave>" (valor interno) */
  origem: string;
}
export interface PerfilExportacao {
  id: string;
  nome: string;
  colunas: ColunaPerfil[];
  delimitador: "," | ";" | "\t";
  bom: boolean;
  formato_data: "iso" | "br";
  sistema: boolean;
}

const BRASIL = "Brasil";
const SEP = "|";

// ---------------------------------------------------------------------
// Mapeamento de valores
// ---------------------------------------------------------------------
export const para = (maps: Mapeamento[], campo: CampoMapeado, v: string) =>
  maps.find((m) => m.campo === campo && m.valor_interno.toLowerCase() === v.toLowerCase())?.valor_plataforma ?? v;

export const de = (maps: Mapeamento[], campo: CampoMapeado, v: string) =>
  maps.find((m) => m.campo === campo && m.valor_plataforma.toLowerCase() === v.toLowerCase())?.valor_interno ?? v;

const temMapa = (maps: Mapeamento[], campo: CampoMapeado, v: string) =>
  maps.some((m) => m.campo === campo && m.valor_interno.toLowerCase() === v.toLowerCase());

const unicos = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
const numeroCsv = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const semTraco = (xs: string[]) => xs.filter((x) => x.trim() && x.trim() !== "-");

// ---------------------------------------------------------------------
// Exportação
// ---------------------------------------------------------------------
export function paraPlataforma(e: Edital, maps: Mapeamento[], formato: "iso" | "br" = "iso"): Record<ColunaPlataforma, string> {
  const paises =
    e.nacional_inter === "Nacional"
      ? [BRASIL]
      : e.nacional_inter === "Ambos"
        ? unicos([BRASIL, ...e.paises])
        : e.paises;
  const tipoPrazo = e.prazo_continuo ? para(maps, "tipo_prazo", "continuo") : e.deadline ? para(maps, "tipo_prazo", "data") : "";
  return {
    titulo: e.titulo.trim(),
    descricao: e.descricao ?? "",
    industrias: unicos(e.categorias.map((c) => para(maps, "industrias", c))).join(SEP),
    categorias: e.tipo_incentivo ? para(maps, "categorias", e.tipo_incentivo.trim()) : "",
    paises: unicos(paises.map((p) => para(maps, "paises", p))).join(SEP),
    estados_uf: expandirEstados(e.estados).join(SEP),
    moeda: e.moeda ?? e.trt_moeda ?? "",
    valor_minimo: numeroCsv(e.valor_minimo),
    valor_maximo: numeroCsv(e.valor_maximo ?? e.trt_maior_valor),
    valor_maximo_por_projeto: numeroCsv(e.valor_maximo_por_projeto),
    leis_incentivo: unicos(semTraco(e.leis_incentivo).map((l) => para(maps, "leis_incentivo", l))).join(SEP),
    proponente: e.pj_pf ? para(maps, "proponente", e.pj_pf) : "",
    restricao_especifica: e.restricao_especifica ?? "",
    tipo_prazo: tipoPrazo,
    data_abertura: formatarDataCsv(e.data_abertura, formato),
    data_encerramento: e.prazo_continuo ? "" : formatarDataCsv(e.deadline, formato),
    requisitos: e.requisitos ?? "",
    criterios_elegibilidade: e.criterios_elegibilidade ?? "",
    processo_participacao: e.processo_participacao ?? "",
    contato: e.contato ?? "",
    website: limparUrl(e.site),
    pdf_urls: e.pdf_urls.map((u) => linkDownloadDrive(limparUrl(u))).join(SEP),
    status: para(maps, "status", e.situacao),
  };
}

/** Valor interno como texto, para perfis que usam "campo.<chave>". */
export function valorInterno(e: Edital, chave: keyof Edital, formato: "iso" | "br"): string {
  const c = CAMPOS.find((x) => x.chave === chave);
  const v = e[chave];
  if (chave === "deadline") return e.prazo_continuo ? "Prazo contínuo" : formatarDataCsv(e.deadline, formato);
  if (Array.isArray(v)) return v.join(SEP);
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (c?.tipo === "data") return formatarDataCsv(v as string | null, formato);
  return v === null || v === undefined ? "" : String(v);
}

export function linhaExportacao(e: Edital, perfil: PerfilExportacao, maps: Mapeamento[]): string[] {
  const plat = paraPlataforma(e, maps, perfil.formato_data);
  return perfil.colunas.map((c) => {
    const [tipo, chave] = c.origem.split(".") as [string, string];
    return tipo === "plat" ? (plat[chave as ColunaPlataforma] ?? "") : valorInterno(e, chave as keyof Edital, perfil.formato_data);
  });
}

export interface ProblemaExport {
  id: string;
  titulo: string;
  mensagens: string[];
  grave: boolean;
}

const urlValida = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === "http:" || x.protocol === "https:";
  } catch {
    return false;
  }
};

/** Validação antes de baixar (5.9). Erro = linha fora do arquivo até corrigir; aviso = vai assim mesmo. */
export function validarExportacao(e: Edital, perfil: PerfilExportacao, maps: Mapeamento[]): ProblemaExport | null {
  const erros: string[] = [];
  const avisos: string[] = [];
  const usa = (col: string) => perfil.colunas.some((c) => c.origem === `plat.${col}`);
  if (usa("titulo") && !e.titulo.trim()) erros.push("sem título");
  if (usa("website") && !urlValida(limparUrl(e.site))) erros.push("site não é uma URL válida (precisa começar com http:// ou https://)");
  if (usa("pdf_urls")) e.pdf_urls.filter((u) => !urlValida(u)).forEach((u) => erros.push(`PDF inválido: ${u}`));
  const min = e.valor_minimo;
  const max = e.valor_maximo ?? e.trt_maior_valor;
  if (min !== null && max !== null && min > max) erros.push("valor mínimo maior que o máximo");
  if (usa("proponente") && e.pj_pf && !temMapa(maps, "proponente", e.pj_pf)) erros.push(`"${e.pj_pf}" sem mapeamento para proponente`);
  if (usa("tipo_prazo") && !e.prazo_continuo && !e.deadline) avisos.push("sem prazo");
  if (usa("status") && !temMapa(maps, "status", e.situacao)) erros.push(`situação "${e.situacao}" sem mapeamento para status`);
  const comBarra = [...e.categorias, ...e.estados, ...e.leis_incentivo, ...e.paises].filter((v) => v.includes(SEP));
  if (comBarra.length) erros.push(`valor com "|" (separador interno): ${comBarra.join(", ")}`);
  if (!erros.length && !avisos.length) return null;
  return { id: e.id, titulo: e.titulo, mensagens: [...erros, ...avisos], grave: erros.length > 0 };
}

// ---------------------------------------------------------------------
// Importação
// ---------------------------------------------------------------------
export type PerfilImport = "plataforma" | "planilha" | "manual";

// Sinônimos do cabeçalho da planilha (16 colunas) → campo interno.
const SINONIMOS: Record<string, keyof Edital> = {
  "1": "categorias", categoria: "categorias", "categoria/area": "categorias", "categoria (plataforma)": "categorias",
  titulo: "titulo", nome: "titulo",
  "tipo de incentivo": "tipo_incentivo",
  deadline: "deadline", "deadline inscricao": "deadline",
  "valor do incentivo": "valor_incentivo",
  "pj ou pf": "pj_pf",
  descricao: "descricao", resumo: "descricao",
  "nacional/inter": "nacional_inter",
  estado: "estados",
  "leis de incentivo": "leis_incentivo",
  site: "site", contato: "contato", hub: "hub", fonte: "fonte",
  "data de add": "data_add",
  "subiu no site": "subiu_no_site",
  "area de abrangencia": "legacy_area",
};

/** Sugestão de campo para um cabeçalho qualquer (mapeamento manual). */
export function sugerirCampo(cabecalho: string): string {
  const n = normalizarCabecalho(cabecalho);
  if (SINONIMOS[n]) return `campo.${SINONIMOS[n]}`;
  if ((COLUNAS_PLATAFORMA as readonly string[]).includes(n)) return `plat.${n}`;
  const porRotulo = CAMPOS.find((c) => normalizarCabecalho(c.rotulo) === n);
  if (porRotulo) return `campo.${porRotulo.chave}`;
  const parcial = CAMPOS.find((c) => n.includes(normalizarCabecalho(c.rotulo)) || normalizarCabecalho(c.rotulo).includes(n));
  return parcial && n.length >= 4 ? `campo.${parcial.chave}` : "";
}

/** Reconhece o perfil pelo cabeçalho e devolve o destino de cada coluna. */
export function reconhecerPerfil(cabecalho: string[]): { perfil: PerfilImport; destinos: string[] } {
  const n = cabecalho.map(normalizarCabecalho);
  const plat = COLUNAS_PLATAFORMA.filter((c) => n.includes(c)).length;
  if (plat >= COLUNAS_PLATAFORMA.length - 2) {
    return { perfil: "plataforma", destinos: n.map((c) => ((COLUNAS_PLATAFORMA as readonly string[]).includes(c) ? `plat.${c}` : "")) };
  }
  const planilha = n.filter((c) => SINONIMOS[c]).length;
  if (planilha >= 12) return { perfil: "planilha", destinos: n.map((c) => (SINONIMOS[c] ? `campo.${SINONIMOS[c]}` : "")) };
  return { perfil: "manual", destinos: cabecalho.map(sugerirCampo) };
}

const sem = (s: string) => normalizarCabecalho(s);

/** Ajusta para o valor da lista ignorando maiúsculas e acentos; se não achar, mantém o original. */
function naLista(valor: string, lista: string[]) {
  return lista.find((l) => sem(l) === sem(valor)) ?? valor.trim();
}

export interface LinhaConvertida {
  edital: NovoEdital;
  avisos: string[];
}

const LISTA_DO_CAMPO: Partial<Record<keyof Edital, NomeLista>> = {
  categorias: "categoria", estados: "estado", leis_incentivo: "lei_incentivo", pj_pf: "pj_pf",
  nacional_inter: "nacional_inter", fonte: "fonte",
};

function converterInterno(campo: Campo | undefined, chave: keyof Edital, bruto: string, e: NovoEdital, listas: ItemLista[], avisos: string[]) {
  const s = bruto.trim();
  if (!s) return;
  const nomeLista = LISTA_DO_CAMPO[chave];
  const lista = nomeLista ? valoresDe(listas, nomeLista) : [];
  const checar = (v: string) => {
    const ok = naLista(v, lista);
    if (nomeLista && !lista.includes(ok)) avisos.push(`"${v}" não está na lista de ${campo?.rotulo ?? chave}`);
    return ok;
  };
  const alvo = e as Record<string, unknown>;
  if (chave === "deadline") {
    if (/cont[ií]nu/i.test(s)) e.prazo_continuo = true;
    else {
      const d = lerData(s);
      if (d) e.deadline = d;
      else avisos.push(`prazo "${s}" não reconhecido`);
    }
    return;
  }
  if (chave === "legacy_area") {
    e.legacy_area = s;
    return;
  }
  switch (campo?.tipo) {
    case "multi":
      alvo[chave] = unicos(s.split(SEP)).map(checar);
      break;
    case "lista":
      alvo[chave] = checar(s);
      break;
    case "data": {
      const d = lerData(s);
      if (d) alvo[chave] = d;
      else avisos.push(`data "${s}" não reconhecida em ${campo.rotulo}`);
      break;
    }
    case "simnao":
      alvo[chave] = /^(sim|s|yes|y|true|1|x)$/i.test(s);
      break;
    case "numero": {
      const n = lerNumero(s.replace(/[^\d.,-]/g, ""));
      if (n === null) avisos.push(`número "${s}" não reconhecido em ${campo.rotulo}`);
      else alvo[chave] = n;
      break;
    }
    default:
      alvo[chave] = s;
  }
}

function converterPlataforma(col: ColunaPlataforma, bruto: string, e: NovoEdital, maps: Mapeamento[], listas: ItemLista[], avisos: string[]) {
  const s = bruto.trim();
  if (!s) return;
  const multi = () => unicos(s.split(SEP));
  const data = (rotulo: string) => {
    const d = lerData(s);
    if (!d) avisos.push(`${rotulo} "${s}" não reconhecida`);
    return d;
  };
  switch (col) {
    case "titulo":
      e.titulo = s;
      break;
    case "descricao":
      e.descricao = bruto.replace(/\r\n/g, "\n").trim();
      break;
    case "industrias":
      e.categorias = multi().map((v) => naLista(de(maps, "industrias", v), valoresDe(listas, "categoria")));
      break;
    case "categorias":
      e.tipo_incentivo = multi().map((v) => de(maps, "categorias", v)).join(", ");
      break;
    case "paises": {
      const ps = multi().map((v) => de(maps, "paises", v));
      const temBrasil = ps.some((p) => sem(p) === "brasil");
      const outros = ps.filter((p) => sem(p) !== "brasil");
      e.nacional_inter = temBrasil && !outros.length ? "Nacional" : temBrasil ? "Ambos" : "Internacional";
      e.paises = outros;
      break;
    }
    case "estados_uf":
      e.estados = compactarEstados(multi());
      break;
    case "moeda":
      e.moeda = s.toUpperCase();
      break;
    case "valor_minimo":
    case "valor_maximo":
    case "valor_maximo_por_projeto": {
      const n = Number(s);
      if (Number.isFinite(n)) e[col] = n;
      else avisos.push(`${col} "${s}" não é número`);
      break;
    }
    case "leis_incentivo":
      e.leis_incentivo = multi().map((v) => naLista(de(maps, "leis_incentivo", v), valoresDe(listas, "lei_incentivo")));
      break;
    case "proponente":
      e.pj_pf = naLista(de(maps, "proponente", s), valoresDe(listas, "pj_pf"));
      break;
    case "tipo_prazo":
      if (de(maps, "tipo_prazo", s) === "continuo") e.prazo_continuo = true;
      break;
    case "data_abertura":
      e.data_abertura = data("data de abertura");
      break;
    case "data_encerramento":
      e.deadline = data("data de encerramento");
      break;
    case "website":
      e.site = s;
      break;
    case "pdf_urls":
      e.pdf_urls = multi();
      break;
    case "status":
      break; // a situação é calculada pelo prazo
    default:
      e[col] = s;
  }
}

/** Converte uma linha do CSV num edital, segundo os destinos de cada coluna. */
export function converterLinha(
  valores: string[],
  destinos: string[],
  { maps, listas, padroes }: { maps: Mapeamento[]; listas: ItemLista[]; padroes: { hub?: string | null; fonte?: string | null } },
): LinhaConvertida {
  const e: NovoEdital = {
    titulo: "",
    site: "",
    categorias: [],
    estados: [],
    leis_incentivo: [],
    paises: [],
    pdf_urls: [],
    prazo_continuo: false,
    subiu_no_site: false,
  };
  const avisos: string[] = [];
  destinos.forEach((d, i) => {
    if (!d) return;
    const [tipo, chave] = d.split(".") as [string, string];
    const bruto = valores[i] ?? "";
    if (tipo === "plat") converterPlataforma(chave as ColunaPlataforma, bruto, e, maps, listas, avisos);
    else converterInterno(CAMPOS.find((c) => c.chave === chave), chave as keyof Edital, bruto, e, listas, avisos);
  });
  if (e.prazo_continuo) e.deadline = null;
  if (!e.hub && padroes.hub) e.hub = padroes.hub;
  if (!e.fonte && padroes.fonte) e.fonte = padroes.fonte;
  // A plataforma não tem o texto livre de valor: monta um para a coluna "Valor do incentivo".
  if (!e.valor_incentivo && (e.valor_maximo != null || e.valor_minimo != null)) {
    const f = (n: number) => n.toLocaleString("pt-BR");
    e.valor_incentivo = [e.moeda, e.valor_minimo != null && e.valor_maximo != null ? `${f(e.valor_minimo)} a ${f(e.valor_maximo)}` : f((e.valor_maximo ?? e.valor_minimo)!)]
      .filter(Boolean)
      .join(" ");
  }
  if (e.valor_incentivo && e.valor_maximo == null && e.valor_minimo == null) {
    const v = interpretarValor(e.valor_incentivo);
    if (v.maximo === null && v.minimo === null && /\d/.test(e.valor_incentivo)) avisos.push("valor sem número reconhecido");
  }
  return { edital: e, avisos };
}
