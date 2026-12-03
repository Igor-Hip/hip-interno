import type { IndicadoresEquipe } from "@/core/data/metricas";
import { calcularPeriodo, diasNoPeriodo, type Periodo } from "@/lib/periodos";

export type Indicador = "concluidas" | "criadas" | "no_prazo" | "taxa_conclusao" | "em_atraso" | "aprovadas";
export type PeriodoMeta = "semana" | "mes" | "trimestre" | "personalizado";

export interface Meta {
  id: string;
  equipe_id: string;
  titulo: string;
  indicador: Indicador;
  alvo: number;
  periodo: PeriodoMeta;
  inicio: string | null;
  fim: string | null;
  ativa: boolean;
  criado_por: string | null;
  created_at: string;
}

export const INDICADORES: Record<Indicador, { rotulo: string; percentual: boolean; menorMelhor: boolean; ajuda: string }> = {
  concluidas: { rotulo: "Tarefas concluídas", percentual: false, menorMelhor: false, ajuda: "Cartões que entraram numa coluna concluída no período." },
  criadas: { rotulo: "Tarefas criadas", percentual: false, menorMelhor: false, ajuda: "Cartões criados no quadro da equipe no período." },
  no_prazo: { rotulo: "Entregues no prazo", percentual: true, menorMelhor: false, ajuda: "Das concluídas que tinham prazo, quantas terminaram até o prazo." },
  taxa_conclusao: { rotulo: "Taxa de conclusão", percentual: true, menorMelhor: false, ajuda: "Concluídas ÷ criadas no período." },
  em_atraso: { rotulo: "Tarefas em atraso", percentual: false, menorMelhor: true, ajuda: "Agora: cartões com prazo vencido e não concluídos. Meta = no máximo." },
  aprovadas: { rotulo: "Aprovadas pela diretoria", percentual: false, menorMelhor: false, ajuda: "Aprovações e decisões da esteira no período." },
};

export const PERIODO_META_LABEL: Record<PeriodoMeta, string> = {
  semana: "Semanal",
  mes: "Mensal",
  trimestre: "Trimestral",
  personalizado: "Período definido",
};

export function janelaDaMeta(m: Pick<Meta, "periodo" | "inicio" | "fim">, hoje?: string): Periodo {
  if (m.periodo === "personalizado") return { de: m.inicio!, ate: m.fim! };
  return calcularPeriodo(m.periodo, hoje);
}

export function valorIndicador(ind: Indicador, d: IndicadoresEquipe): number {
  switch (ind) {
    case "concluidas":
      return d.concluidas;
    case "criadas":
      return d.criadas;
    case "no_prazo":
      return d.concluidas_com_prazo ? Math.round((d.concluidas_no_prazo / d.concluidas_com_prazo) * 100) : 0;
    case "taxa_conclusao":
      return d.criadas ? Math.round((d.concluidas / d.criadas) * 100) : 0;
    case "em_atraso":
      return d.em_atraso;
    case "aprovadas":
      return d.aprovadas;
  }
}

export type SituacaoMeta = "atingida" | "no_ritmo" | "abaixo" | "estourada" | "encerrada";

/**
 * Situação de uma meta. Metas de quantidade comparam com o ritmo esperado
 * (alvo × fração do período já decorrida); percentuais e "no máximo" comparam direto com o alvo.
 */
export function situacaoMeta(m: Pick<Meta, "indicador" | "alvo">, valor: number, janela: Periodo, hoje: string): SituacaoMeta {
  const info = INDICADORES[m.indicador];
  if (info.menorMelhor) return valor <= m.alvo ? "atingida" : "estourada";
  if (valor >= m.alvo) return "atingida";
  if (hoje > janela.ate) return "encerrada";
  if (info.percentual) return "abaixo";
  const decorridos = Math.min(diasNoPeriodo({ de: janela.de, ate: hoje }), diasNoPeriodo(janela));
  const esperado = (m.alvo * Math.max(0, decorridos)) / diasNoPeriodo(janela);
  return valor >= esperado ? "no_ritmo" : "abaixo";
}

export const SITUACAO_META: Record<SituacaoMeta, { rotulo: string; tom: "sucesso" | "info" | "aviso" | "perigo" | "neutro" }> = {
  atingida: { rotulo: "Atingida", tom: "sucesso" },
  no_ritmo: { rotulo: "No ritmo", tom: "info" },
  abaixo: { rotulo: "Abaixo do ritmo", tom: "aviso" },
  estourada: { rotulo: "Acima do limite", tom: "perigo" },
  encerrada: { rotulo: "Não atingida", tom: "neutro" },
};
