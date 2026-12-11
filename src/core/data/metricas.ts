// Métricas calculadas no banco (funções security definer que respeitam quem acompanha quem).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { limitesTimestamp, type Periodo } from "@/lib/periodos";

export interface MetricaPessoa {
  pessoa_id: string;
  incluidas: number;
  atribuidas: number;
  concluidas: number;
  enviadas: number;
  em_atraso: number;
  ultima_atividade: string | null;
  /** editais criados pela pessoa fora de importação */
  editais_manuais: number;
  /** eventos de tarefa + ações registradas na auditoria (sem linhas de importação) */
  interacoes: number;
}

export interface PontoSemana {
  semana: string;
  incluidas: number;
  concluidas: number;
}

export interface ResumoEsteira {
  pendentes: number;
  decididas: number;
  horas_media: number | null;
}

export interface IndicadoresEquipe {
  criadas: number;
  concluidas: number;
  concluidas_com_prazo: number;
  concluidas_no_prazo: number;
  em_atraso: number;
  em_aberto: number;
  aprovadas: number;
}

async function rpc<T>(nome: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw error;
  return (data ?? []) as T[];
}

export const useMetricasPessoas = (periodo: Periodo, pessoas?: string[], habilitado = true) =>
  useQuery({
    queryKey: ["metricas", "pessoas", periodo.de, periodo.ate, pessoas?.join(",") ?? "*"],
    enabled: habilitado,
    queryFn: () => {
      const { inicio, fim } = limitesTimestamp(periodo);
      return rpc<MetricaPessoa>("metricas_pessoas", { p_inicio: inicio, p_fim: fim, p_pessoas: pessoas ?? null });
    },
  });

export const useSerieSemanal = (pessoa: string, semanas = 8) =>
  useQuery({
    queryKey: ["metricas", "serie", pessoa, semanas],
    queryFn: () => rpc<PontoSemana>("serie_semanal", { p_pessoa: pessoa, p_semanas: semanas }),
  });

export const useResumoEsteira = (periodo: Periodo, equipe: string | null, habilitado = true) =>
  useQuery({
    queryKey: ["metricas", "esteira", periodo.de, periodo.ate, equipe ?? "*"],
    enabled: habilitado,
    queryFn: async () => {
      const { inicio, fim } = limitesTimestamp(periodo);
      const [r] = await rpc<ResumoEsteira>("resumo_esteira", { p_inicio: inicio, p_fim: fim, p_equipe: equipe });
      return r ?? { pendentes: 0, decididas: 0, horas_media: null };
    },
  });

export const useIndicadoresEquipe = (equipe: string, periodo: Periodo) =>
  useQuery({
    queryKey: ["metricas", "equipe", equipe, periodo.de, periodo.ate],
    queryFn: async () => {
      const [r] = await rpc<IndicadoresEquipe>("indicadores_equipe", { p_equipe: equipe, p_inicio: periodo.de, p_fim: periodo.ate });
      return r!;
    },
  });

export const useSerieEquipe = (equipe: string, semanas = 8) =>
  useQuery({
    queryKey: ["metricas", "serie-equipe", equipe, semanas],
    queryFn: () => rpc<{ semana: string; criadas: number; concluidas: number }>("serie_equipe", { p_equipe: equipe, p_semanas: semanas }),
  });
