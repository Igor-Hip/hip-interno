import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BarChart3, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { executar } from "@/modules/kanban/dados";
import { chavePaineis, urlDeIncorporacao, urlNormal, usePaineis, type Painel } from "./dados";
import { JanelaNavegador } from "./JanelaNavegador";

/** Aba "Painéis" do espaço: relatórios do Looker Studio abertos numa janela de navegador. */
export function Paineis({ equipeId, podeEditar }: { equipeId: string; podeEditar: boolean }) {
  const { data = [], isLoading, error, refetch } = usePaineis(equipeId);
  const [atualId, setAtualId] = useState<string | null>(null);
  const [editando, setEditando] = useState<Painel | "novo" | null>(null);
  const qc = useQueryClient();

  if (error) return <Erro erro={error} tentar={() => void refetch()} />;
  if (isLoading) return <Carregando linhas={4} />;
  const atual = data.find((p) => p.id === atualId) ?? data[0];

  async function excluir(p: Painel) {
    if (!confirm(`Tirar o painel "${p.titulo}" deste espaço? O relatório continua no Looker.`)) return;
    if (await executar(supabase.from("paineis_looker").delete().eq("id", p.id), "Painel removido.")) {
      await qc.invalidateQueries({ queryKey: chavePaineis(equipeId) });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Painéis">
        {data.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === atual?.id}
            onClick={() => setAtualId(p.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors",
              p.id === atual?.id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-surface-2",
            )}
          >
            {p.titulo}
          </button>
        ))}
        {podeEditar ? (
          <Button size="sm" variant="secondary" onClick={() => setEditando("novo")}>
            <Plus /> Adicionar painel
          </Button>
        ) : null}
      </div>

      {atual ? (
        <JanelaNavegador
          url={atual.url}
          titulo={atual.titulo}
          abrirFora={urlNormal(atual.url)}
          extra={
            podeEditar ? (
              <>
                <button type="button" aria-label="Editar painel" title="Editar painel" className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-primary" onClick={() => setEditando(atual)}>
                  <Pencil className="size-4" />
                </button>
                <button type="button" aria-label="Remover painel" title="Remover painel" className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-ink-danger" onClick={() => void excluir(atual)}>
                  <Trash2 className="size-4" />
                </button>
              </>
            ) : null
          }
        />
      ) : (
        <Vazio titulo="Nenhum painel do Looker ainda." icone={<BarChart3 className="size-8" />}>
          {podeEditar
            ? 'Use "Adicionar painel" e cole o link do relatório do Looker Studio.'
            : "Quando a equipe adicionar um relatório do Looker Studio, ele aparece aqui."}
        </Vazio>
      )}
      <p className="text-xs text-muted-foreground">
        Se o painel não carregar: no Looker Studio, em Arquivo → Incorporar relatório, ative a incorporação. Quem vê o painel precisa ter acesso ao
        relatório no Google (ou o relatório precisa estar compartilhado com o link).
      </p>

      {editando ? (
        <FormPainel
          equipeId={equipeId}
          painel={editando === "novo" ? null : editando}
          ordem={data.length}
          onFechar={() => setEditando(null)}
          onSalvo={(id) => setAtualId(id)}
        />
      ) : null}
    </div>
  );
}

function FormPainel({
  equipeId,
  painel,
  ordem,
  onFechar,
  onSalvo,
}: {
  equipeId: string;
  painel: Painel | null;
  ordem: number;
  onFechar: () => void;
  onSalvo: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState(painel?.titulo ?? "");
  const [link, setLink] = useState(painel ? urlNormal(painel.url) : "");
  const [salvando, setSalvando] = useState(false);
  const url = urlDeIncorporacao(link);

  async function salvar() {
    if (!titulo.trim()) return toast.error("Dê um nome ao painel.");
    if (!url) return toast.error("Cole um link de relatório do Looker Studio (lookerstudio.google.com/reporting/...).");
    setSalvando(true);
    const r = painel
      ? await supabase.from("paineis_looker").update({ titulo: titulo.trim(), url }).eq("id", painel.id).select("id").single()
      : await supabase.from("paineis_looker").insert({ equipe_id: equipeId, titulo: titulo.trim(), url, ordem }).select("id").single();
    setSalvando(false);
    if (!(await executar(Promise.resolve(r), painel ? "Painel atualizado." : "Painel adicionado."))) return;
    await qc.invalidateQueries({ queryKey: chavePaineis(equipeId) });
    onSalvo((r.data as { id: string }).id);
    onFechar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{painel ? "Editar painel" : "Adicionar painel do Looker"}</DialogTitle>
          <DialogDescription>Cole o link do relatório (o da barra do navegador ou o código de incorporação do Looker Studio).</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Campo id="painel-titulo" rotulo="Nome do painel">
            <Input id="painel-titulo" placeholder="Ex.: Editais por categoria" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </Campo>
          <Campo id="painel-link" rotulo="Link do Looker Studio">
            <Input id="painel-link" placeholder="https://lookerstudio.google.com/reporting/..." value={link} onChange={(e) => setLink(e.target.value)} />
          </Campo>
          {link && !url ? <p className="text-xs text-ink-danger">Esse link não é de um relatório do Looker Studio.</p> : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar}>
            Cancelar
          </Button>
          <Button disabled={salvando} onClick={() => void salvar()}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
