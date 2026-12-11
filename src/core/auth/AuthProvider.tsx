import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Equipe, NivelRank, Pessoa, Solicitacao } from "@/lib/dominio";
import type { ContextoAcesso } from "@/core/modules/types";

interface EstadoAuth {
  carregando: boolean;
  session: Session | null;
  /** null = login sem pessoa vinculada (solicitação pendente/recusada) ou desligado */
  pessoa: Pessoa | null;
  solicitacao: Solicitacao | null;
  ctx: ContextoAcesso | null;
  erro: unknown;
  sair: () => Promise<void>;
  recarregar: () => Promise<void>;
}

const AuthContext = createContext<EstadoAuth | null>(null);

async function carregarContexto(userId: string) {
  const [pessoaR, solR, niveisR, equipesR, montagensR] = await Promise.all([
    supabase.from("pessoas").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("solicitacoes_acesso").select("*").eq("user_id", userId).maybeSingle(),
    supabase.rpc("meus_niveis"),
    supabase.from("equipes").select("*").eq("ativa", true).order("ordem").order("nome"),
    supabase.from("espaco_ferramentas").select("equipe_id, ferramenta"),
  ]);
  if (montagensR.error) throw montagensR.error;
  if (pessoaR.error) throw pessoaR.error;
  if (solR.error) throw solR.error;
  if (niveisR.error) throw niveisR.error;
  if (equipesR.error) throw equipesR.error;

  const pessoa = pessoaR.data as Pessoa | null;
  let coordena: string[] = [];
  if (pessoa) {
    const c = await supabase.from("equipe_coordenadores").select("equipe_id").eq("pessoa_id", pessoa.id);
    if (c.error) throw c.error;
    coordena = (c.data as { equipe_id: string }[]).map((r) => r.equipe_id);
  }
  const niveis: Record<string, NivelRank> = {};
  for (const r of (niveisR.data ?? []) as { equipe_id: string; nivel: number }[]) {
    niveis[r.equipe_id] = Math.max(0, Math.min(3, r.nivel)) as NivelRank;
  }
  // Mesma regra do banco (nivel_ferramenta): o maior nível entre os espaços onde a ferramenta está montada.
  const ferramentas: Record<string, NivelRank> = {};
  for (const m of (montagensR.data ?? []) as { equipe_id: string; ferramenta: string }[]) {
    ferramentas[m.ferramenta] = Math.max(ferramentas[m.ferramenta] ?? 0, niveis[m.equipe_id] ?? 0) as NivelRank;
  }
  const ctx: ContextoAcesso | null = pessoa
    ? { pessoaId: pessoa.id, cargo: pessoa.cargo, adminSistema: Boolean(pessoa.admin_sistema), equipes: (equipesR.data ?? []) as Equipe[], niveis, coordena, ferramentas }
    : null;
  return { pessoa, solicitacao: solR.data as Solicitacao | null, ctx };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessaoPronta, setSessaoPronta] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessaoPronta(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSession(s);
      setSessaoPronta(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  const contexto = useQuery({
    queryKey: ["contexto", userId],
    queryFn: () => carregarContexto(userId!),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });

  const valor = useMemo<EstadoAuth>(
    () => ({
      carregando: !sessaoPronta || (Boolean(userId) && contexto.isLoading),
      session,
      pessoa: contexto.data?.pessoa ?? null,
      solicitacao: contexto.data?.solicitacao ?? null,
      ctx: contexto.data?.ctx ?? null,
      erro: contexto.error,
      sair: async () => {
        await supabase.auth.signOut();
        qc.clear();
      },
      recarregar: async () => {
        await qc.invalidateQueries({ queryKey: ["contexto"] });
      },
    }),
    [sessaoPronta, session, userId, contexto.isLoading, contexto.data, contexto.error, qc],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): EstadoAuth {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth fora do AuthProvider");
  return v;
}

/** Para telas dentro do app: a pessoa e o contexto existem com certeza. */
export function useSessao() {
  const { pessoa, ctx, sair, recarregar } = useAuth();
  if (!pessoa || !ctx) throw new Error("useSessao usado fora da área logada");
  return { pessoa, ctx, sair, recarregar };
}
