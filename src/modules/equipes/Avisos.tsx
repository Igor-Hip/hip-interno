import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatarDataHora } from "@/lib/utils";
import type { Pessoa } from "@/lib/dominio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { executar } from "@/modules/kanban/dados";

interface Aviso {
  id: string;
  equipe_id: string;
  autor_id: string | null;
  titulo: string;
  texto: string;
  fixado: boolean;
  created_at: string;
}

/** Avisos da equipe: líder e acima publicam; quem tem acesso lê. */
export function Avisos({ equipeId, podeEscrever, pessoas }: { equipeId: string; podeEscrever: boolean; pessoas: Pessoa[] }) {
  const qc = useQueryClient();
  const chave = ["equipe_avisos", equipeId];
  const { data = [] } = useQuery({
    queryKey: chave,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("equipe_avisos")
        .select("*")
        .eq("equipe_id", equipeId)
        .order("fixado", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as Aviso[];
    },
  });
  const [novo, setNovo] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [texto, setTexto] = useState("");
  const recarregar = () => qc.invalidateQueries({ queryKey: chave });

  async function publicar() {
    if (!titulo.trim()) return;
    const ok = await executar(
      supabase.from("equipe_avisos").insert({ equipe_id: equipeId, titulo: titulo.trim(), texto: texto.trim() }),
      "Aviso publicado.",
    );
    if (ok) {
      setTitulo("");
      setTexto("");
      setNovo(false);
      void recarregar();
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Megaphone className="size-5" /> Avisos
        </CardTitle>
        {podeEscrever && !novo ? (
          <Button size="sm" variant="secondary" onClick={() => setNovo(true)}>
            <Plus /> Aviso
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {novo ? (
          <div className="space-y-2 rounded-field border border-border p-3">
            <Input aria-label="Título do aviso" placeholder="Título" maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
            <Textarea aria-label="Texto do aviso" placeholder="Detalhes (opcional)" rows={3} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setNovo(false)}>
                Cancelar
              </Button>
              <Button size="sm" disabled={!titulo.trim()} onClick={() => void publicar()}>
                Publicar
              </Button>
            </div>
          </div>
        ) : null}
        {data.length === 0 && !novo ? <p className="text-sm text-muted-foreground">Nenhum aviso.</p> : null}
        <ul className="space-y-3">
          {data.map((a) => (
            <li key={a.id} className="rounded-field bg-surface-2 p-3">
              <div className="flex items-start gap-2">
                {a.fixado ? <Pin className="mt-0.5 size-4 shrink-0 text-primary" aria-label="fixado" /> : null}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.titulo}</p>
                  {a.texto ? <p className="whitespace-pre-wrap text-sm">{a.texto}</p> : null}
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {pessoas.find((p) => p.id === a.autor_id)?.nome ?? "—"} · {formatarDataHora(a.created_at)}
                  </p>
                </div>
                {podeEscrever ? (
                  <div className="flex shrink-0">
                    <button
                      type="button"
                      aria-label={a.fixado ? "Desafixar" : "Fixar"}
                      className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
                      onClick={async () => {
                        await executar(supabase.from("equipe_avisos").update({ fixado: !a.fixado }).eq("id", a.id));
                        void recarregar();
                      }}
                    >
                      {a.fixado ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                    </button>
                    <button
                      type="button"
                      aria-label="Excluir aviso"
                      className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-ink-danger"
                      onClick={async () => {
                        if (!confirm("Excluir este aviso?")) return;
                        await executar(supabase.from("equipe_avisos").delete().eq("id", a.id));
                        void recarregar();
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
