import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCheck, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Equipe } from "@/lib/dominio";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { chaves } from "@/core/data/org";
import { chavesKanban, executar, type Coluna, type ConfigQuadro, type Prioridade } from "./dados";

/** Paleta para colunas novas, coerente com as colunas padrão (DESIGN.md). */
export const PALETA_COLUNAS = ["#94A3B8", "#29B6D8", "#F59E0B", "#22C55E", "#234993", "#8B5CF6", "#EF4444", "#0F766E"];

async function trocarPosicoes(a: { id: string; posicao: number }, b: { id: string; posicao: number }, tabela: string) {
  const r1 = await supabase.from(tabela).update({ posicao: b.posicao }).eq("id", a.id);
  if (r1.error) return r1;
  return supabase.from(tabela).update({ posicao: a.posicao }).eq("id", b.id);
}

export function CabecalhoColuna({
  coluna,
  quantidade,
  podeEditar,
  colunas,
  equipeId,
}: {
  coluna: Coluna;
  quantidade: number;
  podeEditar: boolean;
  colunas: Coluna[];
  equipeId: string;
}) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipeId) });
  const i = colunas.findIndex((c) => c.id === coluna.id);
  const acima = coluna.limite_wip != null && quantidade > coluna.limite_wip;

  async function salvar(patch: Partial<Coluna>) {
    await executar(supabase.from("kanban_colunas").update(patch).eq("id", coluna.id));
    void recarregar();
  }
  async function mover(dir: -1 | 1) {
    const outra = colunas[i + dir];
    if (!outra) return;
    await executar(trocarPosicoes(coluna, outra, "kanban_colunas"));
    void recarregar();
  }
  async function excluir() {
    if (colunas.length <= 1) return;
    if (!confirm(`Excluir a coluna "${coluna.nome}"? As tarefas dela vão para outra coluna.`)) return;
    await executar(supabase.from("kanban_colunas").delete().eq("id", coluna.id), "Coluna excluída.");
    void recarregar();
  }

  return (
    <div className="flex items-center gap-2 px-4 pb-2 pt-4">
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: coluna.cor }} />
      {editando ? (
        <Input
          autoFocus
          aria-label="Nome da coluna"
          defaultValue={coluna.nome}
          className="h-8"
          onBlur={(e) => {
            setEditando(false);
            const v = e.target.value.trim();
            if (v && v !== coluna.nome) void salvar({ nome: v });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditando(false);
          }}
        />
      ) : (
        <h3
          className="flex min-w-0 flex-1 items-center gap-1 truncate font-sans text-sm font-semibold"
          onDoubleClick={() => podeEditar && setEditando(true)}
        >
          <span className="truncate">{coluna.nome}</span>
          {coluna.concluida ? <CheckCheck className="size-3.5 shrink-0 text-ink-success" aria-label="coluna de concluídas" /> : null}
        </h3>
      )}
      <span
        className={cn(
          "num rounded-full px-2 text-xs font-semibold",
          acima ? "bg-danger/[.14] text-ink-danger" : "bg-surface text-muted-foreground",
        )}
        title={acima ? "Acima do limite WIP" : undefined}
      >
        {quantidade}
        {coluna.limite_wip ? `/${coluna.limite_wip}` : ""}
      </span>
      {podeEditar ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Opções da coluna ${coluna.nome}`}
              className="rounded-md p-1 text-muted-foreground hover:bg-surface"
            >
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditando(true)}>
              <Pencil /> Renomear
            </DropdownMenuItem>
            <DropdownMenuItem disabled={i <= 0} onSelect={() => void mover(-1)}>
              <ArrowLeft /> Mover para a esquerda
            </DropdownMenuItem>
            <DropdownMenuItem disabled={i >= colunas.length - 1} onSelect={() => void mover(1)}>
              <ArrowRight /> Mover para a direita
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destrutivo disabled={colunas.length <= 1} onSelect={() => void excluir()}>
              <Trash2 /> Excluir coluna
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

export function novaColuna(equipeId: string, colunas: Coluna[]) {
  return supabase.from("kanban_colunas").insert({
    equipe_id: equipeId,
    nome: "Nova coluna",
    cor: PALETA_COLUNAS[colunas.length % PALETA_COLUNAS.length],
    posicao: (colunas.at(-1)?.posicao ?? 0) + 1,
  });
}

export function PersonalizarQuadro({
  aberto,
  onAberto,
  equipe,
  colunas,
  prioridades,
  config,
  podeEditarEquipe,
}: {
  aberto: boolean;
  onAberto: (v: boolean) => void;
  equipe: Equipe;
  colunas: Coluna[];
  prioridades: Prioridade[];
  config: ConfigQuadro | null;
  /** nome e cor da equipe: só quem concede acesso nela (coordenação, direção, PM, admin) */
  podeEditarEquipe: boolean;
}) {
  const qc = useQueryClient();
  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipe.id) });
  };
  const rodar = async (p: PromiseLike<{ error: unknown }>, ok?: string) => {
    await executar(p, ok);
    recarregar();
  };
  const salvarEquipe = async (patch: Partial<Equipe>) => {
    await executar(supabase.from("equipes").update(patch).eq("id", equipe.id), "Equipe atualizada.");
    void qc.invalidateQueries({ queryKey: chaves.equipes });
    void qc.invalidateQueries({ queryKey: ["contexto"] });
  };

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent largura="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Personalizar quadro — {equipe.nome}</DialogTitle>
          <DialogDescription>Mudanças valem na hora para toda a equipe.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="colunas">
          <TabsList>
            <TabsTrigger value="colunas">Colunas</TabsTrigger>
            <TabsTrigger value="prioridades">Prioridades</TabsTrigger>
            <TabsTrigger value="equipe">Equipe</TabsTrigger>
          </TabsList>

          <TabsContent value="colunas" className="space-y-2">
            <div className="grid grid-cols-[2.25rem_1fr_6rem_5.5rem_2rem] items-center gap-2 px-1 text-xs font-semibold text-muted-foreground">
              <span>Cor</span>
              <span>Nome</span>
              <span>Limite WIP</span>
              <span>Concluída?</span>
              <span />
            </div>
            {colunas.map((c) => (
              <div key={c.id} className="grid grid-cols-[2.25rem_1fr_6rem_5.5rem_2rem] items-center gap-2">
                <input
                  type="color"
                  aria-label={`Cor da coluna ${c.nome}`}
                  defaultValue={c.cor}
                  className="size-9 cursor-pointer rounded-field border border-border bg-transparent p-1"
                  onBlur={(e) => e.target.value !== c.cor && void rodar(supabase.from("kanban_colunas").update({ cor: e.target.value }).eq("id", c.id))}
                />
                <Input
                  aria-label="Nome da coluna"
                  defaultValue={c.nome}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== c.nome) void rodar(supabase.from("kanban_colunas").update({ nome: v }).eq("id", c.id));
                  }}
                />
                <Input
                  type="number"
                  min={1}
                  aria-label={`Limite WIP da coluna ${c.nome}`}
                  defaultValue={c.limite_wip ?? ""}
                  placeholder="—"
                  onBlur={(e) => {
                    const v = e.target.value ? Math.max(1, Number(e.target.value)) : null;
                    if (v !== c.limite_wip) void rodar(supabase.from("kanban_colunas").update({ limite_wip: v }).eq("id", c.id));
                  }}
                />
                <Switch
                  rotulo={`Coluna ${c.nome} conta como concluída`}
                  checked={c.concluida}
                  onCheckedChange={(v) => void rodar(supabase.from("kanban_colunas").update({ concluida: v }).eq("id", c.id))}
                />
                <button
                  type="button"
                  aria-label={`Excluir coluna ${c.nome}`}
                  disabled={colunas.length <= 1}
                  className="text-muted-foreground hover:text-ink-danger disabled:opacity-40"
                  onClick={() =>
                    confirm(`Excluir a coluna "${c.nome}"? As tarefas dela vão para outra coluna.`) &&
                    void rodar(supabase.from("kanban_colunas").delete().eq("id", c.id), "Coluna excluída.")
                  }
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => void rodar(novaColuna(equipe.id, colunas))}>
              <Plus /> Adicionar coluna
            </Button>
            <div className="mt-4 flex items-start justify-between gap-4 rounded-field bg-surface-2 p-3">
              <div>
                <Label htmlFor="mover-aprovadas">Mover para concluída ao aprovar</Label>
                <p className="text-xs text-muted-foreground">
                  Quando a diretoria aprovar ou decidir, o cartão vai sozinho para a primeira coluna concluída.
                </p>
              </div>
              <Switch
                id="mover-aprovadas"
                checked={config?.mover_aprovadas ?? false}
                onCheckedChange={(v) =>
                  void rodar(supabase.from("kanban_config").update({ mover_aprovadas: v }).eq("equipe_id", equipe.id))
                }
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Colunas marcadas como concluídas contam como tarefas finalizadas no Analytics.
            </p>
          </TabsContent>

          <TabsContent value="prioridades" className="space-y-2">
            <div className="grid grid-cols-[2.25rem_1fr_4.5rem_2rem] items-center gap-2 px-1 text-xs font-semibold text-muted-foreground">
              <span>Cor</span>
              <span>Nome</span>
              <span>Ordem</span>
              <span />
            </div>
            {prioridades.map((p, i) => (
              <div key={p.id} className="grid grid-cols-[2.25rem_1fr_4.5rem_2rem] items-center gap-2">
                <input
                  type="color"
                  aria-label={`Cor da prioridade ${p.nome}`}
                  defaultValue={p.cor}
                  className="size-9 cursor-pointer rounded-field border border-border bg-transparent p-1"
                  onBlur={(e) => e.target.value !== p.cor && void rodar(supabase.from("kanban_prioridades").update({ cor: e.target.value }).eq("id", p.id))}
                />
                <Input
                  aria-label="Nome da prioridade"
                  defaultValue={p.nome}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== p.nome) void rodar(supabase.from("kanban_prioridades").update({ nome: v }).eq("id", p.id));
                  }}
                />
                <div className="flex">
                  <button
                    type="button"
                    aria-label={`Subir ${p.nome}`}
                    disabled={i === 0}
                    className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 disabled:opacity-30"
                    onClick={() => void rodar(trocarPosicoes(p, prioridades[i - 1]!, "kanban_prioridades"))}
                  >
                    <ArrowLeft className="size-4 rotate-90" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Descer ${p.nome}`}
                    disabled={i === prioridades.length - 1}
                    className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 disabled:opacity-30"
                    onClick={() => void rodar(trocarPosicoes(p, prioridades[i + 1]!, "kanban_prioridades"))}
                  >
                    <ArrowRight className="size-4 rotate-90" />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={`Excluir prioridade ${p.nome}`}
                  className="text-muted-foreground hover:text-ink-danger"
                  onClick={() =>
                    confirm(`Excluir a prioridade "${p.nome}"? As tarefas ficam sem prioridade.`) &&
                    void rodar(supabase.from("kanban_prioridades").delete().eq("id", p.id))
                  }
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void rodar(
                  supabase.from("kanban_prioridades").insert({
                    equipe_id: equipe.id,
                    nome: "Nova prioridade",
                    posicao: (prioridades.at(-1)?.posicao ?? 0) + 1,
                  }),
                )
              }
            >
              <Plus /> Adicionar prioridade
            </Button>
          </TabsContent>

          <TabsContent value="equipe" className="space-y-4">
            {!podeEditarEquipe ? (
              <p className="rounded-field bg-surface-2 p-3 text-sm text-muted-foreground">
                Nome e cor da equipe são alterados pela coordenação ou pela direção.
              </p>
            ) : null}
            <fieldset disabled={!podeEditarEquipe} className="space-y-4 disabled:opacity-60">
            <div className="space-y-1.5">
              <Label htmlFor="nome-equipe">Nome da equipe</Label>
              <Input
                id="nome-equipe"
                defaultValue={equipe.nome}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== equipe.nome) void salvarEquipe({ nome: v });
                }}
              />
            </div>
            <div className="flex items-center gap-3">
              <Label htmlFor="cor-equipe">Cor</Label>
              <input
                id="cor-equipe"
                type="color"
                defaultValue={equipe.cor}
                className="size-9 cursor-pointer rounded-field border border-border bg-transparent p-1"
                onBlur={(e) => e.target.value !== equipe.cor && void salvarEquipe({ cor: e.target.value })}
              />
            </div>
            </fieldset>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
