// Metas individuais por categoria e mês. RLS: vê quem acompanha a pessoa; define meta e lança
// progresso a liderança (líder de equipe em diante), nunca nas próprias metas.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Periodo } from "@/lib/periodos";

export interface CategoriaMeta {
  id: string;
  nome: string;
  /** realizado vem do sistema (ex.: editais criados à mão); senão é lançado à mão */
  automatica: "editais_manuais" | null;
  ativa: boolean;
  posicao: number;
}

export interface MetaPessoa {
  id: string;
  pessoa_id: string;
  categoria_id: string;
  alvo: number;
  vigente_desde: string;
}

export interface ProgressoMeta {
  id: string;
  pessoa_id: string;
  categoria_id: string;
  dia: string;
  quantidade: number;
  observacao: string | null;
  criado_por: string | null;
  created_at: string;
}

async function lista<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as T[];
}

export const useCategoriasMeta = () =>
  useQuery({
    queryKey: ["metas", "categorias"],
    staleTime: 5 * 60_000,
    queryFn: () => lista<CategoriaMeta>(supabase.from("categorias_meta").select("*").order("posicao").order("nome")),
  });

export const useMetasPessoas = (habilitado = true) =>
  useQuery({
    queryKey: ["metas", "pessoas"],
    enabled: habilitado,
    queryFn: () =>
      lista<MetaPessoa>(
        supabase.from("metas_pessoa").select("id, pessoa_id, categoria_id, alvo, vigente_desde").order("vigente_desde", { ascending: false }),
      ),
  });

export const useProgressoMetas = (pessoa: string, periodo: Periodo) =>
  useQuery({
    queryKey: ["metas", "progresso", pessoa, periodo.de, periodo.ate],
    queryFn: () =>
      lista<ProgressoMeta>(
        supabase
          .from("metas_progresso")
          .select("*")
          .eq("pessoa_id", pessoa)
          .gte("dia", periodo.de)
          .lte("dia", periodo.ate)
          .order("created_at", { ascending: false }),
      ),
  });

/** A pessoa logada pode definir metas e lançar progresso para `pessoa`? (mesma regra da RLS) */
export const usePodeLiderar = (pessoa: string) =>
  useQuery({
    queryKey: ["metas", "lidera", pessoa],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("lidera_pessoa", { p_pessoa: pessoa });
      if (error) throw error;
      return data === true;
    },
  });

/** Primeiro dia do mês de uma data AAAA-MM-DD. */
export const inicioMes = (dia: string) => `${dia.slice(0, 7)}-01`;

/** Meta em vigor no mês: a mais recente com vigente_desde até o início do mês. */
export function metaVigente(metas: MetaPessoa[], pessoa: string, categoria: string, dia: string): MetaPessoa | undefined {
  const mes = inicioMes(dia);
  return metas
    .filter((m) => m.pessoa_id === pessoa && m.categoria_id === categoria && m.vigente_desde <= mes)
    .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
}

function useInvalidarMetas() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ["metas"] });
}

export function useSalvarMeta() {
  const invalidar = useInvalidarMetas();
  return useMutation({
    mutationFn: async (m: { pessoa_id: string; categoria_id: string; alvo: number; vigente_desde: string }) => {
      const { error } = await supabase.from("metas_pessoa").upsert(m, { onConflict: "pessoa_id,categoria_id,vigente_desde" });
      if (error) throw error;
    },
    onSuccess: invalidar,
  });
}

export function useLancarProgresso() {
  const invalidar = useInvalidarMetas();
  return useMutation({
    mutationFn: async (p: { pessoa_id: string; categoria_id: string; quantidade: number; dia: string; observacao: string | null }) => {
      const { error } = await supabase.from("metas_progresso").insert(p);
      if (error) throw error;
    },
    onSuccess: invalidar,
  });
}

export function useExcluirProgresso() {
  const invalidar = useInvalidarMetas();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("metas_progresso").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidar,
  });
}
