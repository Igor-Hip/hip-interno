// Períodos no fuso de São Paulo (UTC-3, sem horário de verão desde 2019). Semana: segunda a domingo.
import { hojeSP } from "@/modules/kanban/regras";

export type TipoPeriodo = "semana" | "semana_passada" | "30d" | "mes" | "trimestre" | "personalizado";

export interface Periodo {
  /** datas AAAA-MM-DD, inclusivas */
  de: string;
  ate: string;
}

const somarDias = (dia: string, n: number) => {
  const [y, m, d] = dia.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Segunda-feira da semana de `dia`. */
export function inicioSemana(dia: string): string {
  const [y, m, d] = dia.split("-").map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
  return somarDias(dia, -((dow + 6) % 7));
}

export function calcularPeriodo(tipo: TipoPeriodo, hoje = hojeSP(), personalizado?: Periodo): Periodo {
  switch (tipo) {
    case "semana": {
      const de = inicioSemana(hoje);
      return { de, ate: somarDias(de, 6) };
    }
    case "semana_passada": {
      const de = somarDias(inicioSemana(hoje), -7);
      return { de, ate: somarDias(de, 6) };
    }
    case "30d":
      return { de: somarDias(hoje, -29), ate: hoje };
    case "mes": {
      const [y, m] = hoje.split("-").map(Number) as [number, number];
      const fim = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      return { de: `${hoje.slice(0, 7)}-01`, ate: fim };
    }
    case "trimestre": {
      const [y, m] = hoje.split("-").map(Number) as [number, number];
      const q = Math.floor((m - 1) / 3) * 3;
      const de = new Date(Date.UTC(y, q, 1)).toISOString().slice(0, 10);
      const ate = new Date(Date.UTC(y, q + 3, 0)).toISOString().slice(0, 10);
      return { de, ate };
    }
    case "personalizado":
      return personalizado ?? { de: hoje, ate: hoje };
  }
}

/** Período de mesma duração imediatamente anterior (para tendência). */
export function periodoAnterior(p: Periodo): Periodo {
  const dias = diasNoPeriodo(p);
  return { de: somarDias(p.de, -dias), ate: somarDias(p.de, -1) };
}

export function diasNoPeriodo(p: Periodo): number {
  const a = Date.parse(`${p.de}T00:00:00Z`);
  const b = Date.parse(`${p.ate}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000) + 1;
}

/** Limites como timestamptz: [início do primeiro dia, início do dia seguinte ao último). */
export function limitesTimestamp(p: Periodo): { inicio: string; fim: string } {
  return { inicio: `${p.de}T00:00:00-03:00`, fim: `${somarDias(p.ate, 1)}T00:00:00-03:00` };
}

export const formatarPeriodo = (p: Periodo) =>
  `${p.de.split("-").reverse().join("/")} a ${p.ate.split("-").reverse().join("/")}`;

export type Tendencia = "sobe" | "desce" | "estavel";
export function tendencia(atual: number, anterior: number): Tendencia {
  if (atual > anterior) return "sobe";
  if (atual < anterior) return "desce";
  return "estavel";
}
