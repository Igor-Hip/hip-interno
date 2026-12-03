import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, KanbanSquare, Plus, Search, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { mensagemErro } from "@/lib/erros";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { podeConcederEm } from "@/core/modules/visibilidade";
import { Button } from "@/components/ui/button";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { CartaoTarefa, type ModoSubtarefas } from "./CartaoTarefa";
import { DialogoTarefa } from "./DialogoTarefa";
import { CabecalhoColuna, novaColuna, PersonalizarQuadro } from "./PersonalizarQuadro";
import { chavesKanban, executar, useQuadro, type Quadro, type Tarefa } from "./dados";
import { colunaNoConvidado, colunaVizinha, hojeSP, posicaoNoFim } from "./regras";

const CHAVE_MODO = "hip.kanban.subtarefas";
const CHAVE_EQUIPE = "hip.kanban.equipe";

function lerLocal(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}
function gravarLocal(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    /* sem armazenamento */
  }
}

const MODOS: { v: ModoSubtarefas; rotulo: string }[] = [
  { v: "progresso", rotulo: "Progresso" },
  { v: "lista", rotulo: "Lista" },
  { v: "oculto", rotulo: "Oculto" },
];

/** Quadro de uma equipe. Usado em Kanban → Quadro e na aba Quadro do espaço da equipe. */
export function QuadroEquipe({
  equipeId,
  seletor,
  tarefaAberta,
  onTarefaAberta,
}: {
  equipeId: string;
  /** conteúdo à esquerda da barra (ex.: seletor de equipe) */
  seletor?: ReactNode;
  tarefaAberta?: string | null;
  onTarefaAberta?: (id: string | null) => void;
}) {
  const { ctx } = useSessao();
  const qc = useQueryClient();
  const quadro = useQuadro(equipeId);
  const { data: pessoas = [] } = usePessoas();
  const equipe = ctx.equipes.find((e) => e.id === equipeId);
  const nivel = ctx.niveis[equipeId] ?? 0;
  const podeOperar = nivel >= 2;
  const podeGerir = nivel >= 3;

  const [busca, setBusca] = useState("");
  const [fPrioridade, setFPrioridade] = useState("");
  const [fResponsavel, setFResponsavel] = useState("");
  const [modo, setModo] = useState<ModoSubtarefas>(() => (lerLocal(CHAVE_MODO) as ModoSubtarefas | null) ?? "progresso");
  const [personalizar, setPersonalizar] = useState(false);
  const [sobre, setSobre] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [abertaLocal, setAbertaLocal] = useState<string | null>(null);
  const aberta = tarefaAberta !== undefined ? tarefaAberta : abertaLocal;
  const abrir = onTarefaAberta ?? setAbertaLocal;

  const dados = quadro.data;
  const colunas = dados?.colunas ?? [];
  const hoje = hojeSP();
  const pessoaPorId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas]);
  const prioridadePorId = useMemo(() => new Map((dados?.prioridades ?? []).map((p) => [p.id, p])), [dados?.prioridades]);
  const subsPorTarefa = useMemo(() => {
    const m = new Map<string, NonNullable<typeof dados>["subtarefas"]>();
    for (const s of dados?.subtarefas ?? []) m.set(s.tarefa_id, [...(m.get(s.tarefa_id) ?? []), s]);
    return m;
  }, [dados?.subtarefas]);

  // Coluna em que cada tarefa aparece neste quadro (colaborativas de outra equipe são espelhadas).
  const colunaExibida = useMemo(() => {
    const m = new Map<string, string | undefined>();
    for (const t of dados?.tarefas ?? []) {
      if (t.equipe_id === equipeId) m.set(t.id, t.coluna_id ?? colunas[0]?.id);
      else {
        const dona =
          dados?.colunasDonas.find((c) => c.id === t.coluna_id) ??
          (t.concluida_em ? { id: "", nome: "", posicao: 0, concluida: true } : undefined);
        m.set(t.id, colunaNoConvidado(dona, colunas));
      }
    }
    return m;
  }, [dados, equipeId, colunas]);

  const termo = busca.trim().toLowerCase();
  const visiveis = (dados?.tarefas ?? []).filter(
    (t) =>
      (!termo || t.titulo.toLowerCase().includes(termo) || t.etiquetas.some((e) => e.toLowerCase().includes(termo))) &&
      (!fPrioridade || t.prioridade_id === fPrioridade) &&
      (!fResponsavel || t.responsavel_id === fResponsavel),
  );
  const responsaveisNoQuadro = useMemo(() => {
    const ids = new Set((dados?.tarefas ?? []).map((t) => t.responsavel_id).filter(Boolean) as string[]);
    return pessoas.filter((p) => ids.has(p.id));
  }, [dados?.tarefas, pessoas]);

  const parceira = (t: Tarefa) => {
    const outra = t.equipe_id !== equipeId ? t.equipe_id : t.equipe_colab_id;
    const e = outra ? ctx.equipes.find((x) => x.id === outra) : undefined;
    return e ? { nome: e.nome, cor: e.cor } : undefined;
  };

  async function moverPara(tarefaId: string, colunaId: string) {
    const t = dados?.tarefas.find((x) => x.id === tarefaId);
    if (!t || t.equipe_id !== equipeId || t.coluna_id === colunaId) return;
    const col = colunas.find((c) => c.id === colunaId);
    const naColuna = (dados?.tarefas ?? []).filter((x) => x.equipe_id === equipeId && x.coluna_id === colunaId);
    if (col?.limite_wip && naColuna.length >= col.limite_wip) {
      toast.warning(`"${col.nome}" passou do limite de ${col.limite_wip} tarefas.`);
    }
    const posicao = posicaoNoFim(naColuna.map((x) => x.posicao));
    qc.setQueryData<Quadro>(chavesKanban.quadro(equipeId), (velho) =>
      velho
        ? { ...velho, tarefas: velho.tarefas.map((x) => (x.id === tarefaId ? { ...x, coluna_id: colunaId, posicao } : x)) }
        : velho,
    );
    await executar(supabase.from("tarefas").update({ coluna_id: colunaId, posicao }).eq("id", tarefaId));
    void qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipeId) });
  }

  async function adicionar(colunaId: string) {
    const naColuna = (dados?.tarefas ?? []).filter((x) => x.equipe_id === equipeId && x.coluna_id === colunaId);
    const { data, error } = await supabase
      .from("tarefas")
      .insert({
        equipe_id: equipeId,
        coluna_id: colunaId,
        titulo: "Nova tarefa",
        posicao: posicaoNoFim(naColuna.map((x) => x.posicao)),
      })
      .select("id")
      .single();
    if (error) return void toast.error(mensagemErro(error));
    await qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipeId) });
    abrir((data as { id: string }).id);
  }

  if (quadro.isLoading) return <Carregando linhas={6} />;
  if (quadro.error) return <Erro erro={quadro.error} tentar={() => void quadro.refetch()} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {seletor}
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar tarefa"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar tarefa"
            className="w-52 pl-9"
          />
        </div>
        <NativeSelect aria-label="Filtrar por prioridade" className="w-44" value={fPrioridade} onChange={(e) => setFPrioridade(e.target.value)}>
          <option value="">Todas as prioridades</option>
          {(dados?.prioridades ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Filtrar por responsável" className="w-48" value={fResponsavel} onChange={(e) => setFResponsavel(e.target.value)}>
          <option value="">Todos os responsáveis</option>
          {responsaveisNoQuadro.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </NativeSelect>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2" role="radiogroup" aria-label="Subtarefas nos cartões">
            <Eye aria-hidden className="size-4 text-muted-foreground" />
            <div className="inline-flex rounded-field border border-border bg-surface p-0.5">
              {MODOS.map((m) => (
                <button
                  key={m.v}
                  type="button"
                  role="radio"
                  aria-checked={modo === m.v}
                  onClick={() => {
                    setModo(m.v);
                    gravarLocal(CHAVE_MODO, m.v);
                  }}
                  className={cn(
                    "h-8 rounded-[8px] px-3 text-sm font-semibold transition-colors",
                    modo === m.v ? "bg-accent-soft text-accent-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {m.rotulo}
                </button>
              ))}
            </div>
          </div>
          {podeGerir && equipe ? (
            <Button variant="secondary" onClick={() => setPersonalizar(true)}>
              <Settings2 /> Personalizar quadro
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-[60vh] gap-4 overflow-x-auto pb-2">
        {colunas.map((col) => {
          const doCol = visiveis
            .filter((t) => colunaExibida.get(t.id) === col.id)
            .sort((a, b) => a.posicao - b.posicao);
          const total = (dados?.tarefas ?? []).filter((t) => colunaExibida.get(t.id) === col.id).length;
          return (
            <section
              key={col.id}
              aria-label={`Coluna ${col.nome}, ${total} tarefas`}
              onDragOver={(e) => {
                if (!podeOperar) return;
                e.preventDefault();
                setSobre(col.id);
              }}
              onDragLeave={() => setSobre((s) => (s === col.id ? null : s))}
              onDrop={(e) => {
                setSobre(null);
                void moverPara(e.dataTransfer.getData("text/tarefa"), col.id);
              }}
              className={cn(
                "flex w-[330px] shrink-0 flex-col rounded-column border border-border bg-surface-2 transition",
                sobre === col.id && "ring-2 ring-primary",
              )}
            >
              <CabecalhoColuna coluna={col} quantidade={total} podeEditar={podeGerir} colunas={colunas} equipeId={equipeId} />
              <div className="flex-1 space-y-2.5 px-3 pb-3">
                {doCol.map((t) => {
                  const convidada = t.equipe_id !== equipeId;
                  return (
                    <CartaoTarefa
                      key={t.id}
                      tarefa={t}
                      prioridade={!convidada && t.prioridade_id ? prioridadePorId.get(t.prioridade_id) : undefined}
                      responsavel={t.responsavel_id ? pessoaPorId.get(t.responsavel_id) : undefined}
                      subtarefas={subsPorTarefa.get(t.id) ?? []}
                      modoSub={modo}
                      hoje={hoje}
                      concluida={Boolean(t.concluida_em)}
                      parceira={parceira(t)}
                      convidada={convidada}
                      podeMover={podeOperar && !convidada}
                      arrastando={arrastando === t.id}
                      onAbrir={() => abrir(t.id)}
                      onArrastar={setArrastando}
                      onMoverTeclado={(dir) => {
                        const destino = colunaVizinha(colunas, t.coluna_id, dir);
                        if (destino) void moverPara(t.id, destino);
                      }}
                    />
                  );
                })}
                {podeOperar ? (
                  <button
                    type="button"
                    onClick={() => void adicionar(col.id)}
                    className="flex w-full items-center justify-center gap-1 rounded-2xl border border-dashed border-border py-2 text-sm text-muted-foreground transition hover:border-primary hover:text-primary"
                  >
                    <Plus className="size-4" /> Adicionar tarefa
                  </button>
                ) : null}
              </div>
            </section>
          );
        })}
        {podeGerir ? (
          <button
            type="button"
            title="Nova coluna"
            aria-label="Nova coluna"
            onClick={async () => {
              await executar(novaColuna(equipeId, colunas));
              void qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipeId) });
            }}
            className="flex size-10 shrink-0 items-center justify-center rounded-field border border-dashed border-border text-muted-foreground transition hover:border-primary hover:text-primary"
          >
            <Plus className="size-5" />
          </button>
        ) : null}
      </div>

      {equipe && dados ? (
        <PersonalizarQuadro
          aberto={personalizar}
          onAberto={setPersonalizar}
          equipe={equipe}
          colunas={colunas}
          prioridades={dados.prioridades}
          config={dados.config}
          podeEditarEquipe={podeConcederEm(ctx, equipeId)}
        />
      ) : null}
      {aberta && dados ? (
        <DialogoTarefa
          tarefaId={aberta}
          quadro={dados}
          equipeQuadroId={equipeId}
          pessoas={pessoas}
          equipes={ctx.equipes}
          ctx={ctx}
          onFechar={() => abrir(null)}
        />
      ) : null}
    </div>
  );
}

/** Kanban → Quadro: escolhe a equipe e abre tarefas por link (?tarefa=). */
export default function PaginaQuadro() {
  const { ctx } = useSessao();
  const [params, setParams] = useSearchParams();
  const equipesVisiveis = ctx.equipes.filter((e) => (ctx.niveis[e.id] ?? 0) >= 1);
  const tarefaParam = params.get("tarefa");
  const equipeParam = params.get("equipe");

  // Link direto para uma tarefa: descobre em que quadro ela está.
  const alvo = useQuery({
    queryKey: ["kanban", "tarefa-equipe", tarefaParam],
    enabled: Boolean(tarefaParam) && !equipeParam,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tarefas")
        .select("equipe_id, equipe_colab_id")
        .eq("id", tarefaParam!)
        .maybeSingle();
      if (error) throw error;
      return data as { equipe_id: string; equipe_colab_id: string | null } | null;
    },
  });

  const padrao = (() => {
    const salva = lerLocal(CHAVE_EQUIPE);
    if (salva && equipesVisiveis.some((e) => e.id === salva)) return salva;
    return equipesVisiveis[0]?.id ?? null;
  })();
  const deTarefa = alvo.data
    ? (ctx.niveis[alvo.data.equipe_id] ?? 0) >= 1
      ? alvo.data.equipe_id
      : alvo.data.equipe_colab_id
    : null;
  const equipeId =
    (equipeParam && equipesVisiveis.some((e) => e.id === equipeParam) ? equipeParam : null) ?? deTarefa ?? padrao;

  useEffect(() => {
    if (equipeId) gravarLocal(CHAVE_EQUIPE, equipeId);
  }, [equipeId]);

  useEffect(() => {
    if (tarefaParam && alvo.isFetched && !alvo.data) toast.error("Tarefa não encontrada ou sem acesso.");
  }, [tarefaParam, alvo.isFetched, alvo.data]);

  if (equipesVisiveis.length === 0) {
    return (
      <Vazio titulo="Você ainda não tem acesso a nenhum quadro." icone={<KanbanSquare className="size-8" />}>
        Peça à coordenação da sua equipe para liberar o acesso.
      </Vazio>
    );
  }
  if (!equipeId || (tarefaParam && !equipeParam && alvo.isLoading)) return <Carregando linhas={6} />;
  const equipe = ctx.equipes.find((e) => e.id === equipeId);

  const mudarParams = (mudar: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(params);
    mudar(p);
    setParams(p, { replace: true });
  };

  return (
    <div>
      <h1 className="sr-only">Quadro Kanban</h1>
      <QuadroEquipe
        key={equipeId}
        equipeId={equipeId}
        tarefaAberta={tarefaParam}
        onTarefaAberta={(id) =>
          mudarParams((p) => {
            if (id) {
              p.set("tarefa", id);
              p.set("equipe", equipeId);
            } else p.delete("tarefa");
          })
        }
        seletor={
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="size-3 rounded-full" style={{ background: equipe?.cor }} />
            <NativeSelect
              aria-label="Equipe"
              className="h-10 w-56 font-display text-base font-semibold"
              value={equipeId}
              onChange={(e) =>
                mudarParams((p) => {
                  p.set("equipe", e.target.value);
                  p.delete("tarefa");
                })
              }
            >
              {equipesVisiveis.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </NativeSelect>
          </div>
        }
      />
    </div>
  );
}
