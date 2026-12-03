// Regras puras do Kanban (sem React nem Supabase), cobertas por tests/unit/kanban-regras.test.ts.
import type { TomChip } from "@/components/ui/chip";

const fmtDiaSP = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Data de hoje em São Paulo, no formato do banco (AAAA-MM-DD). */
export function hojeSP(agora: Date = new Date()): string {
  return fmtDiaSP.format(agora);
}

/** Diferença em dias entre duas datas AAAA-MM-DD (b - a). */
export function diasEntre(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number) as [number, number, number];
  const [yb, mb, db] = b.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

export type FaixaPrazo = "vencido" | "curto" | "medio" | "longo" | "concluida";

export interface EstadoPrazo {
  faixa: FaixaPrazo;
  dias: number;
  tom: TomChip;
  texto: string;
}

/**
 * Cor do prazo, igual à Planilha Mãe (DESIGN.md §3):
 * vencido vermelho · menos de 7 dias laranja · 7 a 30 amarelo · mais de 30 verde.
 * "Hoje" ainda está no prazo até o fim do dia.
 */
export function estadoPrazo(prazo: string, hoje: string, concluida = false): EstadoPrazo {
  const dias = diasEntre(hoje, prazo);
  if (concluida) return { faixa: "concluida", dias, tom: "neutro", texto: "Concluída" };
  if (dias < 0) {
    const n = -dias;
    return { faixa: "vencido", dias, tom: "perigo", texto: n === 1 ? "Venceu ontem" : `Vencida há ${n} dias` };
  }
  const texto = dias === 0 ? "Vence hoje" : dias === 1 ? "Vence amanhã" : `Faltam ${dias} dias`;
  if (dias < 7) return { faixa: "curto", dias, tom: "aviso", texto };
  if (dias <= 30) return { faixa: "medio", dias, tom: "atencao", texto };
  return { faixa: "longo", dias, tom: "sucesso", texto };
}

export interface ColunaBasica {
  id: string;
  nome: string;
  posicao: number;
  concluida: boolean;
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/**
 * Em que coluna do quadro da equipe convidada uma tarefa colaborativa aparece.
 * A tarefa só tem coluna no quadro da dona; no convidado ela é espelhada:
 * concluída → primeira coluna concluída; senão coluna de mesmo nome; senão a primeira.
 */
export function colunaNoConvidado(
  colunaDona: ColunaBasica | undefined,
  colunasConvidado: ColunaBasica[],
): string | undefined {
  const ordenadas = [...colunasConvidado].sort((a, b) => a.posicao - b.posicao);
  if (!colunaDona) return ordenadas[0]?.id;
  if (colunaDona.concluida) {
    const c = ordenadas.find((x) => x.concluida);
    if (c) return c.id;
  }
  const mesmoNome = ordenadas.find((x) => normalizar(x.nome) === normalizar(colunaDona.nome));
  return (mesmoNome ?? ordenadas[0])?.id;
}

/** Coluna vizinha (para mover o cartão com Alt+← / Alt+→). */
export function colunaVizinha(colunas: ColunaBasica[], atual: string | null, direcao: -1 | 1): string | undefined {
  const ordenadas = [...colunas].sort((a, b) => a.posicao - b.posicao);
  const i = ordenadas.findIndex((c) => c.id === atual);
  if (i < 0) return ordenadas[0]?.id;
  return ordenadas[i + direcao]?.id;
}

/** Posição para pôr um cartão no fim de uma coluna. */
export function posicaoNoFim(posicoes: number[]): number {
  return posicoes.length ? Math.max(...posicoes) + 1 : 1;
}

/** "campanha, Site ,  , #lançamento" → ["campanha", "Site", "lançamento"] (sem repetidas). */
export function lerEtiquetas(texto: string): string[] {
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const bruta of texto.split(",")) {
    const e = bruta.trim().replace(/^#+/, "").slice(0, 40);
    if (!e || vistas.has(e.toLowerCase())) continue;
    vistas.add(e.toLowerCase());
    saida.push(e);
  }
  return saida.slice(0, 12);
}

/** Caminho do anexo no bucket: <tarefa>/<carimbo>-<nome seguro>. A RLS lê a tarefa do prefixo. */
export function caminhoAnexo(tarefaId: string, nomeArquivo: string, carimbo = Date.now()): string {
  const seguro = nomeArquivo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-120);
  return `${tarefaId}/${carimbo}-${seguro}`;
}
