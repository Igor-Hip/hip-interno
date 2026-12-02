// Consultas da estrutura da organização. A RLS decide o que cada pessoa recebe.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type {
  AcessoEquipe,
  Equipe,
  Hierarquia,
  Membro,
  Pessoa,
  RegistroAuditoria,
  Solicitacao,
} from "@/lib/dominio";

async function lista<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}

export const chaves = {
  pessoas: ["pessoas"] as const,
  equipes: ["equipes"] as const,
  membros: ["equipe_membros"] as const,
  coordenadores: ["equipe_coordenadores"] as const,
  acessos: ["acessos_equipe"] as const,
  hierarquia: ["hierarquia"] as const,
  solicitacoes: ["solicitacoes"] as const,
  auditoria: ["auditoria"] as const,
};

export const usePessoas = () =>
  useQuery({
    queryKey: chaves.pessoas,
    queryFn: () => lista<Pessoa>(supabase.from("pessoas").select("*").order("nome")),
  });

export const useEquipes = () =>
  useQuery({
    queryKey: chaves.equipes,
    queryFn: () => lista<Equipe>(supabase.from("equipes").select("*").order("ordem").order("nome")),
  });

export const useMembros = () =>
  useQuery({
    queryKey: chaves.membros,
    queryFn: () => lista<Membro>(supabase.from("equipe_membros").select("equipe_id, pessoa_id")),
  });

export const useCoordenadores = () =>
  useQuery({
    queryKey: chaves.coordenadores,
    queryFn: () => lista<Membro>(supabase.from("equipe_coordenadores").select("equipe_id, pessoa_id")),
  });

export const useAcessos = () =>
  useQuery({
    queryKey: chaves.acessos,
    queryFn: () => lista<AcessoEquipe>(supabase.from("acessos_equipe").select("*")),
  });

export const useHierarquia = () =>
  useQuery({
    queryKey: chaves.hierarquia,
    queryFn: () => lista<Hierarquia>(supabase.from("hierarquia").select("pessoa_id, tipo, superior_id")),
  });

export const useSolicitacoes = (habilitado = true) =>
  useQuery({
    queryKey: chaves.solicitacoes,
    queryFn: () =>
      lista<Solicitacao>(supabase.from("solicitacoes_acesso").select("*").order("created_at", { ascending: false })),
    enabled: habilitado,
    refetchInterval: 60_000,
  });

export const useAuditoriaAcessos = () =>
  useQuery({
    queryKey: chaves.auditoria,
    queryFn: () =>
      lista<RegistroAuditoria>(
        supabase
          .from("audit_log")
          .select("*")
          .in("entidade", [
            "acessos_equipe",
            "pessoas",
            "solicitacoes_acesso",
            "equipe_membros",
            "equipe_coordenadores",
            "equipes",
            "hierarquia",
          ])
          .order("created_at", { ascending: false })
          .limit(300),
      ),
  });

export interface DadosOrg {
  pessoas: Pessoa[];
  equipes: Equipe[];
  membros: Membro[];
  coordenadores: Membro[];
  acessos: AcessoEquipe[];
  hierarquia: Hierarquia[];
}

/** Junta as consultas da estrutura da organização num só estado. */
export function useDadosOrg() {
  const qs = {
    pessoas: usePessoas(),
    equipes: useEquipes(),
    membros: useMembros(),
    coordenadores: useCoordenadores(),
    acessos: useAcessos(),
    hierarquia: useHierarquia(),
  };
  const todas = Object.values(qs);
  const erro = todas.find((q) => q.error)?.error ?? null;
  const carregando = todas.some((q) => q.isLoading);
  const dados: DadosOrg | null =
    carregando || erro
      ? null
      : {
          pessoas: qs.pessoas.data!,
          equipes: qs.equipes.data!,
          membros: qs.membros.data!,
          coordenadores: qs.coordenadores.data!,
          acessos: qs.acessos.data!,
          hierarquia: qs.hierarquia.data!,
        };
  return { dados, erro, carregando, tentar: () => todas.forEach((q) => q.refetch()) };
}

/** Depois de mudar a estrutura, recarrega tudo que depende dela (inclusive o menu). */
export function useRecarregarOrg() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      [...Object.values(chaves), ["contexto"]].map((k) => qc.invalidateQueries({ queryKey: k as readonly string[] })),
    );
}
