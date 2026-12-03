import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { interpretarValor, limparUrl, type Regra } from "./regras";

// ---------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------
export interface Edital {
  id: string;
  parent_id: string | null;
  categorias: string[];
  titulo: string;
  tipo_incentivo: string | null;
  deadline: string | null;
  prazo_continuo: boolean;
  valor_incentivo: string | null;
  pj_pf: string | null;
  descricao: string | null;
  nacional_inter: string | null;
  estados: string[];
  leis_incentivo: string[];
  site: string;
  contato: string | null;
  hub: string | null;
  fonte: string | null;
  data_add: string;
  subiu_no_site: boolean;
  paises: string[];
  moeda: string | null;
  valor_minimo: number | null;
  valor_maximo: number | null;
  valor_maximo_por_projeto: number | null;
  restricao_especifica: string | null;
  data_abertura: string | null;
  requisitos: string | null;
  criterios_elegibilidade: string | null;
  processo_participacao: string | null;
  pdf_urls: string[];
  trt_categoria: string | null;
  trt_maior_valor: number | null;
  trt_moeda: string | null;
  trt_obs_incentivo: string | null;
  legacy_area: string | null;
  situacao: "aberto" | "vencido";
  protegido: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type NovoEdital = Partial<Omit<Edital, "id" | "created_at" | "updated_at" | "situacao" | "created_by">> & {
  titulo: string;
  site: string;
};

export type NomeLista =
  | "categoria"
  | "tipo_incentivo"
  | "pj_pf"
  | "nacional_inter"
  | "estado"
  | "lei_incentivo"
  | "hub"
  | "fonte"
  | "pais"
  | "moeda";

export interface ItemLista {
  id: string;
  lista: NomeLista;
  valor: string;
  ordem: number;
  ativo: boolean;
}

export const NOME_LISTA: Record<NomeLista, string> = {
  categoria: "Categorias",
  tipo_incentivo: "Tipos de incentivo (sugestões)",
  pj_pf: "PJ ou PF",
  nacional_inter: "Nacional/Inter",
  estado: "Estados e regiões",
  lei_incentivo: "Leis de incentivo",
  hub: "Hubs",
  fonte: "Fontes (quem cadastrou)",
  pais: "Países",
  moeda: "Moedas",
};

// ---------------------------------------------------------------------
// Colunas: as 16 da planilha, na ordem, + extras da plataforma (opcionais na grade).
// ---------------------------------------------------------------------
export type TipoCampo = "texto" | "longo" | "lista" | "multi" | "sugestao" | "prazo" | "data" | "url" | "simnao" | "numero";

export interface Campo {
  chave: keyof Edital;
  rotulo: string;
  tipo: TipoCampo;
  lista?: NomeLista;
  /** largura na grade (px) */
  largura: number;
  extra?: boolean;
}

export const CAMPOS: Campo[] = [
  { chave: "categorias", rotulo: "Categoria", tipo: "multi", lista: "categoria", largura: 170 },
  { chave: "titulo", rotulo: "Título", tipo: "texto", largura: 300 },
  { chave: "tipo_incentivo", rotulo: "Tipo de Incentivo", tipo: "sugestao", lista: "tipo_incentivo", largura: 160 },
  { chave: "deadline", rotulo: "Deadline", tipo: "prazo", largura: 170 },
  { chave: "valor_incentivo", rotulo: "Valor do incentivo", tipo: "texto", largura: 170 },
  { chave: "pj_pf", rotulo: "PJ ou PF", tipo: "lista", lista: "pj_pf", largura: 100 },
  { chave: "descricao", rotulo: "Descrição", tipo: "longo", largura: 320 },
  { chave: "nacional_inter", rotulo: "Nacional/Inter", tipo: "lista", lista: "nacional_inter", largura: 130 },
  { chave: "estados", rotulo: "Estado", tipo: "multi", lista: "estado", largura: 130 },
  { chave: "leis_incentivo", rotulo: "Leis de Incentivo", tipo: "multi", lista: "lei_incentivo", largura: 160 },
  { chave: "site", rotulo: "Site", tipo: "url", largura: 220 },
  { chave: "contato", rotulo: "Contato", tipo: "texto", largura: 180 },
  { chave: "hub", rotulo: "Hub", tipo: "sugestao", lista: "hub", largura: 130 },
  { chave: "fonte", rotulo: "Fonte", tipo: "lista", lista: "fonte", largura: 130 },
  { chave: "data_add", rotulo: "Data de Add", tipo: "data", largura: 120 },
  { chave: "subiu_no_site", rotulo: "Subiu no Site?", tipo: "simnao", largura: 120 },
  // Campos da plataforma
  { chave: "paises", rotulo: "Países", tipo: "multi", lista: "pais", largura: 150, extra: true },
  { chave: "moeda", rotulo: "Moeda", tipo: "lista", lista: "moeda", largura: 90, extra: true },
  { chave: "valor_minimo", rotulo: "Valor mínimo", tipo: "numero", largura: 130, extra: true },
  { chave: "valor_maximo", rotulo: "Valor máximo", tipo: "numero", largura: 130, extra: true },
  { chave: "valor_maximo_por_projeto", rotulo: "Máx. por projeto", tipo: "numero", largura: 140, extra: true },
  { chave: "data_abertura", rotulo: "Data de abertura", tipo: "data", largura: 130, extra: true },
  { chave: "restricao_especifica", rotulo: "Restrição específica", tipo: "longo", largura: 220, extra: true },
  { chave: "requisitos", rotulo: "Requisitos", tipo: "longo", largura: 260, extra: true },
  { chave: "criterios_elegibilidade", rotulo: "Critérios de elegibilidade", tipo: "longo", largura: 260, extra: true },
  { chave: "processo_participacao", rotulo: "Processo de participação", tipo: "longo", largura: 260, extra: true },
  { chave: "pdf_urls", rotulo: "PDFs", tipo: "multi", largura: 220, extra: true },
  { chave: "trt_maior_valor", rotulo: "Maior valor (tratado)", tipo: "numero", largura: 150, extra: true },
];

export const campoPorChave = (chave: string) => CAMPOS.find((c) => c.chave === chave);

// ---------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------
async function lista<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}

export const chavesPlanilha = {
  editais: ["editais"] as const,
  listas: ["listas"] as const,
  regras: ["regras_preenchimento"] as const,
  embaixadas: ["embaixadas"] as const,
  hubs: ["hubs"] as const,
  qualidade: ["editais", "qualidade"] as const,
};

export const useListas = () =>
  useQuery({
    queryKey: chavesPlanilha.listas,
    staleTime: 5 * 60_000,
    queryFn: () => lista<ItemLista>(supabase.from("listas").select("*").order("lista").order("ordem").order("valor")),
  });

/** Valores ativos de uma lista, na ordem definida. */
export function valoresDe(itens: ItemLista[] | undefined, nome: NomeLista): string[] {
  return (itens ?? []).filter((i) => i.lista === nome && i.ativo).map((i) => i.valor);
}

export const useRegras = () =>
  useQuery({
    queryKey: chavesPlanilha.regras,
    staleTime: 5 * 60_000,
    queryFn: () => lista<Regra>(supabase.from("regras_preenchimento").select("*").order("ordem")),
  });

export interface FiltrosEditais {
  situacao: "aberto" | "vencido";
  busca: string;
  categoria: string;
  fonte: string;
  subiu: "" | "sim" | "nao";
  ordem: { campo: string; asc: boolean };
  pagina: number;
}

export const POR_PAGINA = 100;

export const useEditais = (f: FiltrosEditais) =>
  useQuery({
    queryKey: [...chavesPlanilha.editais, f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from("editais").select("*", { count: "exact" }).eq("situacao", f.situacao);
      const termo = f.busca.trim().replace(/[,()%*\\]/g, " ").trim();
      if (termo) q = q.or(`titulo.ilike.%${termo}%,site.ilike.%${termo}%,descricao.ilike.%${termo}%,hub.ilike.%${termo}%`);
      if (f.categoria) q = q.contains("categorias", [f.categoria]);
      if (f.fonte) q = q.eq("fonte", f.fonte);
      if (f.subiu) q = q.eq("subiu_no_site", f.subiu === "sim");
      q = q.order(f.ordem.campo, { ascending: f.ordem.asc, nullsFirst: false }).order("id");
      const de = f.pagina * POR_PAGINA;
      const { data, error, count } = await q.range(de, de + POR_PAGINA - 1);
      if (error) throw error;
      return { linhas: (data ?? []) as Edital[], total: count ?? 0 };
    },
  });

export const useContagens = () =>
  useQuery({
    queryKey: [...chavesPlanilha.editais, "contagens"],
    queryFn: async () => {
      const [a, v] = await Promise.all(
        (["aberto", "vencido"] as const).map((s) =>
          supabase.from("editais").select("id", { count: "exact", head: true }).eq("situacao", s),
        ),
      );
      if (a!.error) throw a!.error;
      if (v!.error) throw v!.error;
      return { aberto: a!.count ?? 0, vencido: v!.count ?? 0 };
    },
  });

export const useQualidade = () =>
  useQuery({
    queryKey: chavesPlanilha.qualidade,
    queryFn: () => lista<{ problema: string; quantidade: number }>(supabase.rpc("qualidade_editais")),
  });

// ---------------------------------------------------------------------
// Gravação: normaliza e gera os campos tratados antes de mandar ao banco.
// ---------------------------------------------------------------------
export function prepararEdital<T extends Partial<Edital>>(e: T): T {
  const saida: Partial<Edital> = { ...e };
  if (typeof saida.titulo === "string") saida.titulo = saida.titulo.replace(/\s+/g, " ").trim();
  if (typeof saida.site === "string") saida.site = limparUrl(saida.site);
  if (saida.pdf_urls) saida.pdf_urls = saida.pdf_urls.map((u) => limparUrl(u)).filter(Boolean);
  if ("valor_incentivo" in saida) {
    const v = interpretarValor(saida.valor_incentivo);
    saida.trt_maior_valor = v.maximo;
    saida.trt_moeda = v.moeda;
    saida.trt_obs_incentivo = v.obs;
  }
  if (saida.prazo_continuo) saida.deadline = null;
  return saida as T;
}

/** Preenche os campos da plataforma a partir do texto de valor, sem sobrescrever o que já foi informado. */
export function completarValores(e: NovoEdital): NovoEdital {
  const v = interpretarValor(e.valor_incentivo);
  return {
    ...e,
    moeda: e.moeda || v.moeda,
    valor_minimo: e.valor_minimo ?? v.minimo,
    valor_maximo: e.valor_maximo ?? v.maximo,
  };
}
