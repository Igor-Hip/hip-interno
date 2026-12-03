import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Handshake, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatarDataHora } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LinkTarefa } from "./DialogoTarefa";
import { chavesKanban, executar, useColaboracoes, type Colaboracao } from "./dados";

const STATUS: Record<Colaboracao["status"], { rotulo: string; tom: "aviso" | "sucesso" | "perigo" }> = {
  pendente: { rotulo: "Pendente", tom: "aviso" },
  aceita: { rotulo: "Aceita", tom: "sucesso" },
  recusada: { rotulo: "Recusada", tom: "perigo" },
};

export default function Colaboracoes() {
  const { ctx } = useSessao();
  const qc = useQueryClient();
  const { data = [], isLoading, error, refetch } = useColaboracoes();
  const { data: pessoas = [] } = usePessoas();
  const [aba, setAba] = useState<"pendentes" | "historico">("pendentes");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const lista = data.filter((c) => (aba === "pendentes" ? c.status === "pendente" : c.status !== "pendente"));
  const pendentes = data.filter((c) => c.status === "pendente").length;
  const equipe = (id: string) => ctx.equipes.find((e) => e.id === id);
  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "—";

  async function decidir(c: Colaboracao, aceitar: boolean) {
    setOcupado(c.id);
    const ok = await executar(
      supabase.rpc("decidir_colaboracao", { p_colaboracao: c.id, p_aceitar: aceitar }),
      aceitar ? "Colaboração aceita: a tarefa já aparece no quadro da equipe." : "Pedido recusado.",
    );
    setOcupado(null);
    if (ok) {
      void qc.invalidateQueries({ queryKey: chavesKanban.colaboracoes });
      void qc.invalidateQueries({ queryKey: ["kanban", "quadro"] });
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        rotulo="Kanban"
        titulo="Colaborações"
        descricao="Pedidos de ajuda entre equipes. Quem decide é o líder ou a coordenação da equipe convidada."
        acoes={
          <Tabs value={aba} onValueChange={(v) => setAba(v as typeof aba)}>
            <TabsList>
              <TabsTrigger value="pendentes">
                Pendentes <span className="num">({pendentes})</span>
              </TabsTrigger>
              <TabsTrigger value="historico">Histórico</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      {isLoading ? (
        <Carregando />
      ) : error ? (
        <Erro erro={error} tentar={() => void refetch()} />
      ) : lista.length === 0 ? (
        <Vazio titulo={aba === "pendentes" ? "Nenhum pedido pendente." : "Nenhum pedido decidido ainda."} icone={<Handshake className="size-8" />} />
      ) : (
        <ul className="space-y-3">
          {lista.map((c) => {
            const de = equipe(c.equipe_origem_id);
            const para = equipe(c.equipe_destino_id);
            const decide = c.status === "pendente" && (ctx.niveis[c.equipe_destino_id] ?? 0) >= 3;
            const veTarefa =
              (ctx.niveis[c.equipe_origem_id] ?? 0) >= 1 || (c.status === "aceita" && (ctx.niveis[c.equipe_destino_id] ?? 0) >= 1);
            return (
              <li key={c.id} className="rounded-card border border-border bg-surface p-5 shadow-card">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: de?.cor }} /> {de?.nome ?? "Equipe"}
                  </span>
                  <ArrowRight className="size-4 text-muted-foreground" aria-label="para" />
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: para?.cor }} /> {para?.nome ?? "Equipe"}
                  </span>
                  <Chip tom={STATUS[c.status].tom} className="ml-auto">
                    {STATUS[c.status].rotulo}
                  </Chip>
                </div>
                <p className="mt-2 font-display text-base font-bold">
                  {veTarefa ? <LinkTarefa id={c.tarefa_id}>{c.tarefa_titulo || "Tarefa"}</LinkTarefa> : c.tarefa_titulo || "Tarefa"}
                </p>
                {c.mensagem ? <p className="mt-1 whitespace-pre-wrap text-sm">{c.mensagem}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  Pedido por {nome(c.solicitado_por)} em {formatarDataHora(c.created_at)}
                  {c.decidido_em ? ` · decidido por ${nome(c.decidido_por)} em ${formatarDataHora(c.decidido_em)}` : ""}
                </p>
                {decide ? (
                  <div className="mt-3 flex justify-end gap-2">
                    <Button variant="secondary" disabled={ocupado === c.id} onClick={() => void decidir(c, false)}>
                      <X /> Recusar
                    </Button>
                    <Button disabled={ocupado === c.id} onClick={() => void decidir(c, true)}>
                      <Check /> Aceitar
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
