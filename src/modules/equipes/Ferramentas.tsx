import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus, Wrench, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { FERRAMENTAS, ferramentaPorId, type Montagem } from "@/core/ferramentas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Vazio } from "@/components/ui/estados";
import { executar } from "@/modules/kanban/dados";
import { BotaoNovaFerramentaLink, CartoesFerramentasLink, useFerramentasLink } from "./FerramentasLink";

/**
 * Ferramentas do espaço: as do sistema (quem concede acesso monta e desmonta)
 * e as cadastradas por link (líder e acima).
 */
export function Ferramentas({
  equipeId,
  montagens,
  podeMontar,
  podeCadastrar,
}: {
  equipeId: string;
  montagens: Montagem[];
  podeMontar: boolean;
  podeCadastrar: boolean;
}) {
  const qc = useQueryClient();
  const links = useFerramentasLink(equipeId);
  const daEquipe = montagens.filter((m) => m.equipe_id === equipeId);
  const montadas = daEquipe.map((m) => ferramentaPorId(m.ferramenta)).filter((f): f is NonNullable<typeof f> => Boolean(f));
  const disponiveis = FERRAMENTAS.filter((f) => !daEquipe.some((m) => m.ferramenta === f.id));
  const itensLink = links.data ?? [];
  const recarregar = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ["espaco_ferramentas"] }), qc.invalidateQueries({ queryKey: ["contexto"] })]);

  return (
    <div className="space-y-6">
      {podeCadastrar ? (
        <div className="flex justify-end">
          <BotaoNovaFerramentaLink equipeId={equipeId} ordem={itensLink.length} />
        </div>
      ) : null}
      {montadas.length === 0 && itensLink.length === 0 ? (
        <Vazio titulo="Nenhuma ferramenta neste espaço ainda." icone={<Wrench className="size-8" />}>
          {podeCadastrar ? 'Use "Cadastrar ferramenta" para deixar um link que a equipe abre por aqui.' : "O Quadro já vem em todas as equipes."}
        </Vazio>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {montadas.map((f) => (
            <Card key={f.id} className="flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <f.icone className="size-6 text-accent" />
                {podeMontar ? (
                  <button
                    type="button"
                    aria-label={`Tirar ${f.label} deste espaço`}
                    title="Tirar deste espaço"
                    className="rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-ink-danger"
                    onClick={async () => {
                      if (!confirm(`Tirar "${f.label}" deste espaço? A ferramenta continua existindo.`)) return;
                      await executar(supabase.from("espaco_ferramentas").delete().eq("equipe_id", equipeId).eq("ferramenta", f.id));
                      void recarregar();
                    }}
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
              <div>
                <p className="font-display font-bold">{f.label}</p>
                <p className="text-sm text-muted-foreground">{f.descricao}</p>
              </div>
              <Button asChild variant="secondary" size="sm" className="mt-auto self-start">
                <Link to={f.rota}>Abrir</Link>
              </Button>
            </Card>
          ))}
          <CartoesFerramentasLink equipeId={equipeId} podeCadastrar={podeCadastrar} itens={itensLink} />
        </div>
      )}
      {podeMontar && disponiveis.length ? (
        <div className="rounded-card border border-dashed border-border p-4">
          <p className="mb-3 text-sm font-semibold">Montar ferramenta do sistema neste espaço</p>
          <div className="flex flex-wrap gap-2">
            {disponiveis.map((f) => (
              <Button
                key={f.id}
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await executar(
                    supabase.from("espaco_ferramentas").insert({ equipe_id: equipeId, ferramenta: f.id, ordem: daEquipe.length }),
                    `${f.label} montada no espaço.`,
                  );
                  void recarregar();
                }}
              >
                <Plus /> {f.label}
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Quem usa a ferramenta herda o nível que tem neste espaço.</p>
        </div>
      ) : null}
    </div>
  );
}
