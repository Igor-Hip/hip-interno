import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Edital, NovoEdital } from "./dados";
import type { Mapeamento, PerfilExportacao } from "./plataforma";
import { CONFIG_PADRAO, type Comparavel, type ConfigDuplicados, type NivelDup, type Sinais } from "./duplicidade";

async function lista<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}

export const chavesCsv = {
  mapeamentos: ["mapeamentos_plataforma"] as const,
  perfisExp: ["perfis_exportacao"] as const,
  perfisImp: ["perfis_importacao"] as const,
  lotes: ["import_batches"] as const,
  duplicados: ["editais_duplicados"] as const,
  config: ["config_duplicados"] as const,
};

export const useConfigDuplicados = () =>
  useQuery({
    queryKey: chavesCsv.config,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("config_duplicados").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return (data as ConfigDuplicados | null) ?? CONFIG_PADRAO;
    },
  });

export async function buscarEdital(id: string): Promise<Edital | null> {
  const { data, error } = await supabase.from("editais").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Edital | null;
}

export const useMapeamentos = () =>
  useQuery({
    queryKey: chavesCsv.mapeamentos,
    queryFn: () => lista<Mapeamento>(supabase.from("mapeamentos_plataforma").select("*").order("campo").order("valor_interno")),
  });

export const usePerfisExportacao = () =>
  useQuery({
    queryKey: chavesCsv.perfisExp,
    queryFn: () => lista<PerfilExportacao>(supabase.from("perfis_exportacao").select("*").order("sistema", { ascending: false }).order("nome")),
  });

export interface PerfilImportacao {
  id: string;
  nome: string;
  cabecalhos: string[];
  mapeamento: Record<string, string>;
}
export const usePerfisImportacao = () =>
  useQuery({
    queryKey: chavesCsv.perfisImp,
    queryFn: () => lista<PerfilImportacao>(supabase.from("perfis_importacao").select("*").order("nome")),
  });

export interface LoteImportacao {
  id: string;
  arquivo_nome: string;
  perfil: string;
  total: number;
  importadas: number;
  duplicadas: number;
  rejeitadas: number;
  rejeicoes: { linha: number; motivo: string; valores: string[] }[];
  criado_por: string | null;
  created_at: string;
  desfeito_em: string | null;
}
export const useLotes = () =>
  useQuery({
    queryKey: chavesCsv.lotes,
    queryFn: () => lista<LoteImportacao>(supabase.from("import_batches").select("*").order("created_at", { ascending: false }).limit(20)),
  });

export interface Duplicado {
  id: string;
  dados: NovoEdital;
  original_id: string | null;
  /** candidato que já está na base (varredura); nulo = candidato novo guardado em "dados" */
  candidato_id: string | null;
  motivo: "url" | "titulo" | "arquivo" | "planilha" | "pontuacao" | "varredura";
  similaridade: number | null;
  pontos: number | null;
  sinais: Sinais | null;
  import_batch_id: string | null;
  decisao: string;
  criado_por: string | null;
  created_at: string;
  original: Edital | null;
  candidato: Edital | null;
}
export const useDuplicados = () =>
  useQuery({
    queryKey: chavesCsv.duplicados,
    queryFn: () =>
      lista<Duplicado>(
        supabase
          .from("editais_duplicados")
          .select("*, original:editais!editais_duplicados_original_id_fkey(*), candidato:editais!editais_duplicados_candidato_id_fkey(*)")
          .eq("decisao", "pendente")
          .order("created_at", { ascending: false })
          .limit(200),
      ),
  });

export interface Candidato {
  idx: number;
  original_id: string;
  original_titulo: string;
  pontos: number;
  nivel: NivelDup;
  sinais: Sinais;
}

export type ItemDeteccao = Comparavel & { idx: number; ignorar_id?: string | null };

/** Monta o item do detector a partir de um edital (só os campos que pontuam). */
export const itemDeteccao = (idx: number, e: Comparavel & { id?: string }, ignorar?: string | null): ItemDeteccao => ({
  idx,
  titulo: e.titulo,
  site: e.site,
  pdf_urls: e.pdf_urls ?? [],
  contato: e.contato,
  deadline: e.deadline,
  prazo_continuo: e.prazo_continuo,
  trt_maior_valor: e.trt_maior_valor,
  valor_maximo: e.valor_maximo,
  descricao: e.descricao,
  hub: e.hub,
  ignorar_id: ignorar ?? null,
});

/** Detector do banco, em blocos: pontuação por vários sinais (até 3 candidatos por item). */
export async function detectarDuplicados(itens: ItemDeteccao[]): Promise<Candidato[]> {
  const saida: Candidato[] = [];
  for (let i = 0; i < itens.length; i += 200) {
    const { data, error } = await supabase.rpc("detectar_duplicados", { p_itens: itens.slice(i, i + 200) });
    if (error) throw error;
    saida.push(...((data ?? []) as Candidato[]));
  }
  return saida;
}

/** Busca todos os editais de um filtro (em páginas de 1000, limite da API). */
export async function buscarEditais(filtro: { ids?: string[]; situacao?: "aberto" | "vencido" | ""; subiu?: "" | "sim" | "nao" }): Promise<Edital[]> {
  const todos: Edital[] = [];
  if (filtro.ids) {
    // Em blocos, para não estourar o tamanho da URL.
    for (let i = 0; i < filtro.ids.length; i += 150) {
      const { data, error } = await supabase.from("editais").select("*").in("id", filtro.ids.slice(i, i + 150));
      if (error) throw error;
      todos.push(...((data ?? []) as Edital[]));
    }
    return todos;
  }
  for (let de = 0; ; de += 1000) {
    let q = supabase.from("editais").select("*").order("deadline", { nullsFirst: false }).order("id");
    if (filtro.situacao) q = q.eq("situacao", filtro.situacao);
    if (filtro.subiu) q = q.eq("subiu_no_site", filtro.subiu === "sim");
    const { data, error } = await q.range(de, de + 999);
    if (error) throw error;
    todos.push(...((data ?? []) as Edital[]));
    if (!data || data.length < 1000) return todos;
  }
}
