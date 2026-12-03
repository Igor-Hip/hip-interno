import { useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { calcularPeriodo, formatarPeriodo, type TipoPeriodo } from "@/lib/periodos";
import { useIndicadoresEquipe, useSerieEquipe, type IndicadoresEquipe } from "@/core/data/metricas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { MiniBarras } from "@/components/ui/mini-barras";
import { executar } from "@/modules/kanban/dados";
import { hojeSP } from "@/modules/kanban/regras";
import {
  INDICADORES,
  janelaDaMeta,
  PERIODO_META_LABEL,
  SITUACAO_META,
  situacaoMeta,
  valorIndicador,
  type Indicador,
  type Meta,
  type PeriodoMeta,
} from "./metas";

const chaveMetas = (equipe: string) => ["equipe_metas", equipe] as const;

const PERIODOS_VISAO: { v: TipoPeriodo; rotulo: string }[] = [
  { v: "semana", rotulo: "Esta semana" },
  { v: "mes", rotulo: "Este mês" },
  { v: "30d", rotulo: "Últimos 30 dias" },
  { v: "trimestre", rotulo: "Este trimestre" },
];

async function buscarIndicadores(equipe: string, de: string, ate: string) {
  const { data, error } = await supabase.rpc("indicadores_equipe", { p_equipe: equipe, p_inicio: de, p_fim: ate });
  if (error) throw error;
  return (data as IndicadoresEquipe[])[0]!;
}

/** Indicadores de entrega (do Kanban) e metas da equipe. Metas: coordenação e acima. */
export function Indicadores({ equipeId, podeDefinirMetas }: { equipeId: string; podeDefinirMetas: boolean }) {
  const [tipo, setTipo] = useState<TipoPeriodo>("mes");
  const periodo = calcularPeriodo(tipo);
  const ind = useIndicadoresEquipe(equipeId, periodo);
  const serie = useSerieEquipe(equipeId, 8);
  const d = ind.data;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
          <div>
            <CardTitle>Entregas</CardTitle>
            <CardDescription>{formatarPeriodo(periodo)} · calculado a partir do quadro da equipe.</CardDescription>
          </div>
          <NativeSelect aria-label="Período" className="w-48" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPeriodo)}>
            {PERIODOS_VISAO.map((p) => (
              <option key={p.v} value={p.v}>
                {p.rotulo}
              </option>
            ))}
          </NativeSelect>
        </CardHeader>
        <CardContent className="space-y-6">
          {ind.error ? (
            <Erro erro={ind.error} tentar={() => void ind.refetch()} />
          ) : !d ? (
            <Carregando linhas={2} />
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
              <Numero rotulo="Criadas" valor={d.criadas} />
              <Numero rotulo="Concluídas" valor={d.concluidas} destaque />
              <Numero rotulo="Entregues no prazo" valor={d.concluidas_com_prazo ? `${valorIndicador("no_prazo", d)}%` : "—"} ajuda={`${d.concluidas_no_prazo} de ${d.concluidas_com_prazo} com prazo`} />
              <Numero rotulo="Taxa de conclusão" valor={`${valorIndicador("taxa_conclusao", d)}%`} />
              <Numero rotulo="Em atraso agora" valor={d.em_atraso} alerta={d.em_atraso > 0} />
              <Numero rotulo="Em aberto agora" valor={d.em_aberto} />
              <Numero rotulo="Aprovadas pela diretoria" valor={d.aprovadas} />
            </div>
          )}
          {serie.data?.length ? (
            <div className="max-w-xl">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">Tarefas concluídas por semana (últimas 8)</p>
              <MiniBarras
                rotulo="Tarefas concluídas por semana, últimas 8 semanas"
                cor="#29BAD9"
                pontos={serie.data.map((s, i) => ({
                  rotulo: `${s.semana.slice(8, 10)}/${s.semana.slice(5, 7)}`,
                  valor: s.concluidas,
                  destaque: i === serie.data!.length - 1,
                }))}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Metas equipeId={equipeId} podeDefinir={podeDefinirMetas} />
    </div>
  );
}

function Numero({ rotulo, valor, ajuda, destaque, alerta }: { rotulo: string; valor: number | string; ajuda?: string; destaque?: boolean; alerta?: boolean }) {
  return (
    <div className={destaque ? "rounded-card bg-accent-soft p-4" : "rounded-card bg-surface-2 p-4"}>
      <p className={`num font-display text-[28px] font-bold leading-none ${alerta ? "text-ink-danger" : destaque ? "text-accent-foreground" : ""}`}>{valor}</p>
      <p className="mt-1 text-xs font-semibold text-muted-foreground">{rotulo}</p>
      {ajuda ? <p className="text-[11px] text-muted-foreground">{ajuda}</p> : null}
    </div>
  );
}

function Metas({ equipeId, podeDefinir }: { equipeId: string; podeDefinir: boolean }) {
  const qc = useQueryClient();
  const hoje = hojeSP();
  const [verArquivadas, setVerArquivadas] = useState(false);
  const [editando, setEditando] = useState<Meta | "nova" | null>(null);
  const metas = useQuery({
    queryKey: chaveMetas(equipeId),
    queryFn: async () => {
      const { data, error } = await supabase.from("equipe_metas").select("*").eq("equipe_id", equipeId).order("created_at");
      if (error) throw error;
      return (data ?? []) as Meta[];
    },
  });
  const lista = (metas.data ?? []).filter((m) => m.ativa !== verArquivadas);
  const janelas = lista.map((m) => janelaDaMeta(m, hoje));
  const valores = useQueries({
    queries: janelas.map((j) => ({
      queryKey: ["metricas", "equipe", equipeId, j.de, j.ate],
      queryFn: () => buscarIndicadores(equipeId, j.de, j.ate),
    })),
  });
  const recarregar = () => qc.invalidateQueries({ queryKey: chaveMetas(equipeId) });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Target className="size-5" /> Metas
          </CardTitle>
          <CardDescription>Definidas pela coordenação e pela direção; medidas automaticamente pelo quadro.</CardDescription>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setVerArquivadas((v) => !v)}>
            {verArquivadas ? "Ver ativas" : "Ver arquivadas"}
          </Button>
          {podeDefinir ? (
            <Button size="sm" onClick={() => setEditando("nova")}>
              <Plus /> Nova meta
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {metas.isLoading ? (
          <Carregando linhas={2} />
        ) : lista.length === 0 ? (
          <Vazio titulo={verArquivadas ? "Nenhuma meta arquivada." : "Nenhuma meta definida."} icone={<Target className="size-8" />}>
            {podeDefinir && !verArquivadas ? "Crie uma meta para acompanhar as entregas da equipe." : null}
          </Vazio>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {lista.map((m, i) => {
              const info = INDICADORES[m.indicador];
              const janela = janelas[i]!;
              const dados = valores[i]?.data;
              const valor = dados ? valorIndicador(m.indicador, dados) : null;
              const sit = valor == null ? null : situacaoMeta(m, valor, janela, hoje);
              const pct = valor == null ? 0 : info.menorMelhor ? (valor <= m.alvo ? 100 : Math.max(0, 100 - ((valor - m.alvo) / Math.max(1, m.alvo)) * 100)) : Math.min(100, (valor / Math.max(1, m.alvo)) * 100);
              const fmt = (v: number) => (info.percentual ? `${v}%` : String(v));
              return (
                <li key={m.id} className="space-y-3 rounded-card border border-border p-4">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold">{m.titulo}</p>
                      <p className="text-xs text-muted-foreground">
                        {info.rotulo} · {PERIODO_META_LABEL[m.periodo]} ({formatarPeriodo(janela)})
                      </p>
                    </div>
                    {sit ? <Chip tom={SITUACAO_META[sit].tom}>{SITUACAO_META[sit].rotulo}</Chip> : null}
                  </div>
                  <div>
                    <div className="mb-1 flex items-baseline justify-between text-sm">
                      <span className="num font-display text-2xl font-bold">{valor == null ? "—" : fmt(valor)}</span>
                      <span className="text-muted-foreground">
                        {info.menorMelhor ? "no máximo" : "meta"} <b className="num text-foreground">{fmt(m.alvo)}</b>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso da meta ${m.titulo}`}>
                      <div className={`h-full rounded-full ${sit === "estourada" ? "bg-danger" : "marca-gradiente"}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{info.ajuda}</p>
                  </div>
                  {podeDefinir ? (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditando(m)}>
                        <Pencil /> Editar
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          await executar(supabase.from("equipe_metas").update({ ativa: !m.ativa }).eq("id", m.id), m.ativa ? "Meta arquivada." : "Meta reativada.");
                          void recarregar();
                        }}
                      >
                        <Archive /> {m.ativa ? "Arquivar" : "Reativar"}
                      </Button>
                      <Button
                        variant="destructive-text"
                        size="sm"
                        aria-label={`Excluir meta ${m.titulo}`}
                        onClick={async () => {
                          if (!confirm(`Excluir a meta "${m.titulo}"?`)) return;
                          await executar(supabase.from("equipe_metas").delete().eq("id", m.id), "Meta excluída.");
                          void recarregar();
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      {editando ? (
        <FormMeta
          equipeId={equipeId}
          meta={editando === "nova" ? undefined : editando}
          onFechar={() => {
            setEditando(null);
            void recarregar();
          }}
        />
      ) : null}
    </Card>
  );
}

function FormMeta({ equipeId, meta, onFechar }: { equipeId: string; meta?: Meta; onFechar: () => void }) {
  const [titulo, setTitulo] = useState(meta?.titulo ?? "");
  const [indicador, setIndicador] = useState<Indicador>(meta?.indicador ?? "concluidas");
  const [alvo, setAlvo] = useState(String(meta?.alvo ?? ""));
  const [periodo, setPeriodo] = useState<PeriodoMeta>(meta?.periodo ?? "mes");
  const [inicio, setInicio] = useState(meta?.inicio ?? "");
  const [fim, setFim] = useState(meta?.fim ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const info = INDICADORES[indicador];

  async function salvar() {
    setErro(null);
    const n = Number(alvo.replace(",", "."));
    if (!titulo.trim()) return setErro("Dê um nome à meta.");
    if (!Number.isFinite(n) || n < 0) return setErro("Informe um alvo válido.");
    if (info.percentual && n > 100) return setErro("Percentual vai até 100.");
    if (periodo === "personalizado" && (!inicio || !fim || fim < inicio)) return setErro("Informe o início e o fim do período.");
    const campos = {
      equipe_id: equipeId,
      titulo: titulo.trim(),
      indicador,
      alvo: n,
      periodo,
      inicio: periodo === "personalizado" ? inicio : null,
      fim: periodo === "personalizado" ? fim : null,
    };
    const ok = await executar(
      meta ? supabase.from("equipe_metas").update(campos).eq("id", meta.id) : supabase.from("equipe_metas").insert(campos),
      meta ? "Meta atualizada." : "Meta criada.",
    );
    if (ok) onFechar();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{meta ? "Editar meta" : "Nova meta"}</DialogTitle>
          <DialogDescription>O valor é medido sozinho, a partir do quadro da equipe.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Campo id="meta-titulo" rotulo="Nome">
            <Input id="meta-titulo" value={titulo} maxLength={160} placeholder="Ex.: Entregar 20 tarefas no mês" onChange={(e) => setTitulo(e.target.value)} />
          </Campo>
          <Campo id="meta-ind" rotulo="Indicador" ajuda={info.ajuda}>
            <NativeSelect id="meta-ind" value={indicador} onChange={(e) => setIndicador(e.target.value as Indicador)}>
              {(Object.keys(INDICADORES) as Indicador[]).map((k) => (
                <option key={k} value={k}>
                  {INDICADORES[k].rotulo}
                </option>
              ))}
            </NativeSelect>
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo id="meta-alvo" rotulo={info.menorMelhor ? "No máximo" : info.percentual ? "Alvo (%)" : "Alvo"}>
              <Input id="meta-alvo" inputMode="decimal" value={alvo} onChange={(e) => setAlvo(e.target.value)} />
            </Campo>
            <Campo id="meta-periodo" rotulo="Período">
              <NativeSelect id="meta-periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value as PeriodoMeta)}>
                {(Object.keys(PERIODO_META_LABEL) as PeriodoMeta[]).map((k) => (
                  <option key={k} value={k}>
                    {PERIODO_META_LABEL[k]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
          </div>
          {periodo === "personalizado" ? (
            <div className="grid grid-cols-2 gap-3">
              <Campo id="meta-ini" rotulo="Início">
                <Input id="meta-ini" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </Campo>
              <Campo id="meta-fim" rotulo="Fim">
                <Input id="meta-fim" type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} />
              </Campo>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              A meta reinicia a cada {periodo === "semana" ? "semana (segunda a domingo)" : periodo === "mes" ? "mês" : "trimestre"}.
            </p>
          )}
          {erro ? (
            <p role="alert" className="text-sm font-medium text-ink-danger">
              {erro}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()}>{meta ? "Salvar" : "Criar meta"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
