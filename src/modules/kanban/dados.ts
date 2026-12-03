// Tipos e consultas do Kanban. A RLS decide o que cada pessoa recebe; aqui só se pede.
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";

export type SituacaoAprovacao = "nenhuma" | "pendente" | "aprovada" | "reprovada" | "ajustes" | "decidida";
export type StatusAprovacao = "pendente" | "aprovada" | "reprovada" | "ajustes" | "decidida";
export type TipoAprovacao = "aprovacao" | "decisao";
export type Urgencia = "baixa" | "normal" | "alta" | "urgente";
export type StatusColaboracao = "pendente" | "aceita" | "recusada";

export interface Coluna {
  id: string;
  equipe_id: string;
  nome: string;
  cor: string;
  posicao: number;
  limite_wip: number | null;
  concluida: boolean;
}

export interface Prioridade {
  id: string;
  equipe_id: string;
  nome: string;
  cor: string;
  posicao: number;
}

export interface ConfigQuadro {
  equipe_id: string;
  mover_aprovadas: boolean;
}

export interface Tarefa {
  id: string;
  equipe_id: string;
  coluna_id: string | null;
  titulo: string;
  descricao: string;
  prioridade_id: string | null;
  responsavel_id: string | null;
  prazo: string | null;
  etiquetas: string[];
  posicao: number;
  situacao_aprovacao: SituacaoAprovacao;
  equipe_colab_id: string | null;
  criado_por: string | null;
  concluida_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface Subtarefa {
  id: string;
  tarefa_id: string;
  titulo: string;
  feita: boolean;
  responsavel_id: string | null;
  prioridade_id: string | null;
  posicao: number;
}

export interface Comentario {
  id: string;
  tarefa_id: string;
  autor_id: string | null;
  texto: string;
  created_at: string;
}

export interface Anexo {
  nome: string;
  caminho: string;
  tamanho?: number;
}

export interface Aprovacao {
  id: string;
  tarefa_id: string;
  solicitado_por: string | null;
  tipo: TipoAprovacao;
  contexto: string;
  opcoes: string[];
  urgencia: Urgencia;
  prazo_desejado: string | null;
  anexos: Anexo[];
  status: StatusAprovacao;
  opcao_escolhida: string | null;
  parecer: string | null;
  decidido_por: string | null;
  decidido_em: string | null;
  created_at: string;
  tarefa_titulo: string;
  equipe_id: string | null;
}

export interface Colaboracao {
  id: string;
  tarefa_id: string;
  equipe_origem_id: string;
  equipe_destino_id: string;
  solicitado_por: string | null;
  mensagem: string;
  status: StatusColaboracao;
  decidido_por: string | null;
  decidido_em: string | null;
  created_at: string;
  tarefa_titulo: string;
}

export interface Notificacao {
  id: string;
  titulo: string;
  corpo: string;
  link: string | null;
  lida: boolean;
  created_at: string;
}

export interface Evento {
  id: number;
  pessoa_id: string | null;
  equipe_id: string | null;
  tarefa_id: string | null;
  acao: string;
  dados: Record<string, unknown>;
  created_at: string;
}

export interface Quadro {
  colunas: Coluna[];
  prioridades: Prioridade[];
  config: ConfigQuadro | null;
  tarefas: Tarefa[];
  subtarefas: Subtarefa[];
  /** colunas do quadro dono de tarefas colaborativas (quando a pessoa pode vê-las) */
  colunasDonas: Coluna[];
}

export const URGENCIA_LABEL: Record<Urgencia, string> = {
  baixa: "Baixa",
  normal: "Normal",
  alta: "Alta",
  urgente: "Urgente",
};

export const STATUS_APROVACAO_LABEL: Record<StatusAprovacao, string> = {
  pendente: "Pendente",
  aprovada: "Aprovada",
  reprovada: "Reprovada",
  ajustes: "Ajustes pedidos",
  decidida: "Decidida",
};

export const chavesKanban = {
  quadro: (equipe: string) => ["kanban", "quadro", equipe] as const,
  comentarios: (tarefa: string) => ["kanban", "comentarios", tarefa] as const,
  historicoTarefa: (tarefa: string) => ["kanban", "historico", tarefa] as const,
  aprovacoes: ["kanban", "aprovacoes"] as const,
  colaboracoes: ["kanban", "colaboracoes"] as const,
  eventos: (dias: number) => ["kanban", "eventos", dias] as const,
  notificacoes: ["notificacoes"] as const,
};

async function lista<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}

/** Executa uma escrita e mostra o erro em português. Devolve true se deu certo. */
export async function executar(
  p: PromiseLike<{ error: unknown }>,
  sucesso?: string,
): Promise<boolean> {
  const { error } = await p;
  if (error) {
    toast.error(mensagemErro(error));
    return false;
  }
  if (sucesso) toast.success(sucesso);
  return true;
}

async function carregarQuadro(equipeId: string): Promise<Quadro> {
  const [colunas, prioridades, config, tarefas] = await Promise.all([
    lista<Coluna>(supabase.from("kanban_colunas").select("*").eq("equipe_id", equipeId).order("posicao")),
    lista<Prioridade>(supabase.from("kanban_prioridades").select("*").eq("equipe_id", equipeId).order("posicao")),
    supabase.from("kanban_config").select("equipe_id, mover_aprovadas").eq("equipe_id", equipeId).maybeSingle(),
    lista<Tarefa>(
      supabase
        .from("tarefas")
        .select("*")
        .or(`equipe_id.eq.${equipeId},equipe_colab_id.eq.${equipeId}`)
        .order("posicao"),
    ),
  ]);
  if (config.error) throw config.error;
  const ids = tarefas.map((t) => t.id);
  const colunasDeFora = [
    ...new Set(tarefas.filter((t) => t.equipe_id !== equipeId && t.coluna_id).map((t) => t.coluna_id!)),
  ];
  const [subtarefas, colunasDonas] = await Promise.all([
    ids.length
      ? lista<Subtarefa>(supabase.from("subtarefas").select("*").in("tarefa_id", ids).order("posicao"))
      : Promise.resolve([]),
    colunasDeFora.length
      ? lista<Coluna>(supabase.from("kanban_colunas").select("*").in("id", colunasDeFora))
      : Promise.resolve([]),
  ]);
  return { colunas, prioridades, config: config.data as ConfigQuadro | null, tarefas, subtarefas, colunasDonas };
}

export function useQuadro(equipeId: string | null) {
  const qc = useQueryClient();
  const consulta = useQuery({
    queryKey: chavesKanban.quadro(equipeId ?? ""),
    queryFn: () => carregarQuadro(equipeId!),
    enabled: Boolean(equipeId),
  });

  // Tempo real: qualquer mudança nas tabelas do quadro recarrega (a RLS filtra o que chega).
  useEffect(() => {
    if (!equipeId) return;
    const recarregar = () => qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipeId) });
    const canal = supabase
      .channel(`quadro-${equipeId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, recarregar)
      .on("postgres_changes", { event: "*", schema: "public", table: "subtarefas" }, recarregar)
      .on("postgres_changes", { event: "*", schema: "public", table: "kanban_colunas", filter: `equipe_id=eq.${equipeId}` }, recarregar)
      .on("postgres_changes", { event: "*", schema: "public", table: "kanban_prioridades", filter: `equipe_id=eq.${equipeId}` }, recarregar)
      .subscribe();
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [equipeId, qc]);

  return consulta;
}

export const useComentarios = (tarefaId: string) =>
  useQuery({
    queryKey: chavesKanban.comentarios(tarefaId),
    queryFn: () =>
      lista<Comentario>(
        supabase.from("tarefa_comentarios").select("*").eq("tarefa_id", tarefaId).order("created_at"),
      ),
  });

export const useAprovacoes = () =>
  useQuery({
    queryKey: chavesKanban.aprovacoes,
    queryFn: () =>
      lista<Aprovacao>(
        supabase
          .from("aprovacoes")
          .select("*")
          .order("created_at", { ascending: true }),
      ),
    refetchInterval: 60_000,
  });

export const useAprovacoesDaTarefa = (tarefaId: string) =>
  useQuery({
    queryKey: [...chavesKanban.aprovacoes, tarefaId],
    queryFn: () =>
      lista<Aprovacao>(
        supabase
          .from("aprovacoes")
          .select("*")
          .eq("tarefa_id", tarefaId)
          .order("created_at", { ascending: false }),
      ),
  });

export const useColaboracoes = () =>
  useQuery({
    queryKey: chavesKanban.colaboracoes,
    queryFn: () =>
      lista<Colaboracao>(
        supabase
          .from("colaboracoes")
          .select("*")
          .order("created_at", { ascending: false }),
      ),
    refetchInterval: 60_000,
  });

export function useNotificacoes() {
  const qc = useQueryClient();
  const consulta = useQuery({
    queryKey: chavesKanban.notificacoes,
    queryFn: () =>
      lista<Notificacao>(
        supabase
          .from("notificacoes")
          .select("id, titulo, corpo, link, lida, created_at")
          .order("created_at", { ascending: false })
          .limit(30),
      ),
    refetchInterval: 120_000,
  });
  useEffect(() => {
    const canal = supabase
      .channel(`notificacoes-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notificacoes" }, () =>
        qc.invalidateQueries({ queryKey: chavesKanban.notificacoes }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [qc]);
  return consulta;
}

export const useEventos = (dias: number, habilitado = true) =>
  useQuery({
    queryKey: chavesKanban.eventos(dias),
    enabled: habilitado,
    queryFn: async () => {
      const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
      // Pagina de 1000 em 1000 (limite padrão do PostgREST).
      const todos: Evento[] = [];
      for (let de = 0; ; de += 1000) {
        const parte = await lista<Evento>(
          supabase
            .from("eventos_atividade")
            .select("id, pessoa_id, equipe_id, tarefa_id, acao, dados, created_at")
            .gte("created_at", desde)
            .order("id")
            .range(de, de + 999),
        );
        todos.push(...parte);
        if (parte.length < 1000 || todos.length >= 20_000) break;
      }
      return todos;
    },
  });

export async function abrirAnexo(caminho: string) {
  const { data, error } = await supabase.storage.from("anexos").createSignedUrl(caminho, 300);
  if (error || !data) {
    toast.error("Não foi possível abrir o anexo.");
    return;
  }
  window.open(data.signedUrl, "_blank", "noopener");
}
