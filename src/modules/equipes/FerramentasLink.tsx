import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Campo } from "@/components/ui/label";
import { Input, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { executar } from "@/modules/kanban/dados";

export interface FerramentaLink {
  id: string;
  equipe_id: string;
  nome: string;
  descricao: string;
  url: string;
  ordem: number;
}

const chave = (equipeId: string) => ["ferramentas_link", equipeId] as const;

export const useFerramentasLink = (equipeId: string) =>
  useQuery({
    queryKey: chave(equipeId),
    queryFn: async () => {
      const { data, error } = await supabase.from("ferramentas_link").select("*").eq("equipe_id", equipeId).order("ordem").order("created_at");
      if (error) throw error;
      return (data ?? []) as FerramentaLink[];
    },
  });

/** Aceita "site.com/x" e completa com https://. */
export function normalizarLink(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Cartões das ferramentas cadastradas pela equipe (link externo). */
export function CartoesFerramentasLink({ equipeId, podeCadastrar, itens }: { equipeId: string; podeCadastrar: boolean; itens: FerramentaLink[] }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState<FerramentaLink | null>(null);

  return (
    <>
      {itens.map((f) => (
        <Card key={f.id} className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-2">
            <Link2 className="size-6 text-accent" />
            {podeCadastrar ? (
              <div className="flex gap-1">
                <button type="button" aria-label={`Editar ${f.nome}`} title="Editar" className="rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-primary" onClick={() => setEditando(f)}>
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remover ${f.nome}`}
                  title="Remover"
                  className="rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-ink-danger"
                  onClick={async () => {
                    if (!confirm(`Remover "${f.nome}" deste espaço?`)) return;
                    if (await executar(supabase.from("ferramentas_link").delete().eq("id", f.id), "Ferramenta removida.")) void qc.invalidateQueries({ queryKey: chave(equipeId) });
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ) : null}
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold">{f.nome}</p>
            <p className="text-sm text-muted-foreground">{f.descricao || new URL(f.url).hostname}</p>
          </div>
          <Button asChild variant="secondary" size="sm" className="mt-auto self-start">
            <a href={f.url} target="_blank" rel="noopener noreferrer">
              Abrir <ExternalLink />
            </a>
          </Button>
        </Card>
      ))}
      {editando ? <FormFerramentaLink equipeId={equipeId} item={editando} ordem={itens.length} onFechar={() => setEditando(null)} /> : null}
    </>
  );
}

export function BotaoNovaFerramentaLink({ equipeId, ordem }: { equipeId: string; ordem: number }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setAberto(true)}>
        <Plus /> Cadastrar ferramenta (link)
      </Button>
      {aberto ? <FormFerramentaLink equipeId={equipeId} item={null} ordem={ordem} onFechar={() => setAberto(false)} /> : null}
    </>
  );
}

function FormFerramentaLink({ equipeId, item, ordem, onFechar }: { equipeId: string; item: FerramentaLink | null; ordem: number; onFechar: () => void }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(item?.nome ?? "");
  const [descricao, setDescricao] = useState(item?.descricao ?? "");
  const [link, setLink] = useState(item?.url ?? "");
  const [salvando, setSalvando] = useState(false);
  const url = normalizarLink(link);

  async function salvar() {
    if (!nome.trim()) return toast.error("Dê um nome à ferramenta.");
    if (!url) return toast.error("Link inválido.");
    setSalvando(true);
    const dados = { nome: nome.trim(), descricao: descricao.trim(), url };
    const ok = await executar(
      item ? supabase.from("ferramentas_link").update(dados).eq("id", item.id) : supabase.from("ferramentas_link").insert({ ...dados, equipe_id: equipeId, ordem }),
      item ? "Ferramenta atualizada." : "Ferramenta cadastrada.",
    );
    setSalvando(false);
    if (!ok) return;
    await qc.invalidateQueries({ queryKey: chave(equipeId) });
    onFechar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? "Editar ferramenta" : "Cadastrar ferramenta"}</DialogTitle>
          <DialogDescription>Aparece na aba Ferramentas da equipe; o botão "Abrir" leva ao link numa nova aba.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Campo id="fl-nome" rotulo="Nome">
            <Input id="fl-nome" placeholder="Ex.: Pasta de editais no Drive" value={nome} onChange={(e) => setNome(e.target.value)} />
          </Campo>
          <Campo id="fl-url" rotulo="Link">
            <Input id="fl-url" placeholder="https://..." value={link} onChange={(e) => setLink(e.target.value)} />
          </Campo>
          {link && !url ? <p className="text-xs text-ink-danger">Link inválido.</p> : null}
          <Campo id="fl-desc" rotulo="Descrição (opcional)">
            <Textarea id="fl-desc" rows={2} maxLength={300} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </Campo>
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
