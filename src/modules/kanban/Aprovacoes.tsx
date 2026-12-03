import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Check, CheckCheck, ExternalLink, RotateCcw, Scale } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { cn, formatarDataHora } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { Button } from "@/components/ui/button";
import { Chip, type TomChip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChipPrazo } from "./CartaoTarefa";
import { LinkTarefa, ListaAnexos } from "./DialogoTarefa";
import {
  chavesKanban,
  executar,
  STATUS_APROVACAO_LABEL,
  URGENCIA_LABEL,
  useAprovacoes,
  type Aprovacao,
  type StatusAprovacao,
  type Urgencia,
} from "./dados";
import { hojeSP } from "./regras";

const PESO_URGENCIA: Record<Urgencia, number> = { urgente: 3, alta: 2, normal: 1, baixa: 0 };
const TOM_URGENCIA: Record<Urgencia, TomChip> = { urgente: "perigo", alta: "aviso", normal: "neutro", baixa: "neutro" };
export const TOM_STATUS: Record<StatusAprovacao, TomChip> = {
  pendente: "aviso",
  aprovada: "sucesso",
  decidida: "sucesso",
  ajustes: "atencao",
  reprovada: "perigo",
};

export default function Aprovacoes() {
  const { ctx } = useSessao();
  const [params, setParams] = useSearchParams();
  const aba = params.get("aba") === "historico" ? "historico" : "pendentes";
  const { data = [], isLoading, error, refetch } = useAprovacoes();
  const { data: pessoas = [] } = usePessoas();
  const decide = ctx.cargo === "diretor" || ctx.cargo === "pm";
  const veTudo = decide || ctx.cargo === "coordenador";

  const pendentes = data
    .filter((a) => a.status === "pendente")
    .sort((a, b) => PESO_URGENCIA[b.urgencia] - PESO_URGENCIA[a.urgencia] || a.created_at.localeCompare(b.created_at));
  const historico = data
    .filter((a) => a.status !== "pendente")
    .sort((a, b) => (b.decidido_em ?? b.created_at).localeCompare(a.decidido_em ?? a.created_at));
  const lista = aba === "pendentes" ? pendentes : historico;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        rotulo="Kanban"
        titulo="Esteira de aprovação"
        descricao={
          decide
            ? "Revise, aprove ou decida o que as equipes enviaram."
            : veTudo
              ? "Acompanhe a fila da diretoria (somente visualização)."
              : "Acompanhe o que você enviou para a diretoria."
        }
        acoes={
          <Tabs value={aba} onValueChange={(v) => setParams(v === "historico" ? { aba: v } : {}, { replace: true })}>
            <TabsList>
              <TabsTrigger value="pendentes">
                Pendentes <span className="num">({pendentes.length})</span>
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
        <Vazio titulo={aba === "pendentes" ? "Nada na esteira." : "Nenhuma decisão ainda."} icone={<CheckCheck className="size-8" />} />
      ) : (
        <ol className="space-y-4">
          {lista.map((a, i) => (
            <CartaoAprovacao
              key={a.id}
              a={a}
              numero={aba === "pendentes" ? i + 1 : undefined}
              decide={decide && a.status === "pendente"}
              nomeDe={(id) => pessoas.find((p) => p.id === id)?.nome ?? "—"}
              equipe={ctx.equipes.find((e) => e.id === a.equipe_id)}
              podeAbrir={Boolean(a.equipe_id && (ctx.niveis[a.equipe_id] ?? 0) >= 1)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function CartaoAprovacao({
  a,
  numero,
  decide,
  nomeDe,
  equipe,
  podeAbrir,
}: {
  a: Aprovacao;
  numero?: number;
  decide: boolean;
  nomeDe: (id: string | null) => string;
  equipe?: { nome: string; cor: string };
  podeAbrir: boolean;
}) {
  const qc = useQueryClient();
  const [parecer, setParecer] = useState("");
  const [opcao, setOpcao] = useState<string>("");
  const [enviando, setEnviando] = useState(false);

  async function decidir(status: StatusAprovacao) {
    if ((status === "reprovada" || status === "ajustes") && !parecer.trim()) {
      return void toast.error("Escreva um parecer para a equipe saber o que mudar.");
    }
    setEnviando(true);
    const ok = await executar(
      supabase.rpc("decidir_aprovacao", {
        p_aprovacao: a.id,
        p_status: status,
        p_parecer: parecer.trim().slice(0, 2000) || null,
        p_opcao: status === "decidida" ? opcao : null,
      }),
      status === "aprovada" ? "Aprovada." : status === "decidida" ? "Decisão registrada." : status === "ajustes" ? "Ajustes pedidos." : "Reprovada.",
    );
    setEnviando(false);
    if (ok) {
      void qc.invalidateQueries({ queryKey: chavesKanban.aprovacoes });
      void qc.invalidateQueries({ queryKey: ["kanban", "quadro"] });
    }
  }

  return (
    <li className="rounded-card border border-border bg-surface p-6 shadow-card">
      <div className="flex items-start gap-4">
        {numero ? (
          <span className="marca-gradiente num flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white">
            {numero}
          </span>
        ) : null}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold">
                {podeAbrir ? <LinkTarefa id={a.tarefa_id}>{a.tarefa_titulo || "Tarefa"}</LinkTarefa> : a.tarefa_titulo || "Tarefa"}
              </h2>
              {podeAbrir ? <ExternalLink aria-hidden className="size-3.5 text-muted-foreground" /> : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {equipe ? (
                <Chip>
                  <span aria-hidden className="size-2 rounded-full" style={{ background: equipe.cor }} /> {equipe.nome}
                </Chip>
              ) : null}
              <Chip tom="azul">
                {a.tipo === "decisao" ? <Scale /> : <Check />} {a.tipo === "decisao" ? "Decisão" : "Aprovação"}
              </Chip>
              {a.urgencia !== "normal" ? (
                <Chip tom={TOM_URGENCIA[a.urgencia]}>
                  {a.urgencia === "urgente" ? <AlertCircle /> : null} Urgência {URGENCIA_LABEL[a.urgencia].toLowerCase()}
                </Chip>
              ) : null}
              {a.prazo_desejado && a.status === "pendente" ? (
                <ChipPrazo prazo={a.prazo_desejado} hoje={hojeSP()} concluida={false} />
              ) : null}
              {a.status !== "pendente" ? <Chip tom={TOM_STATUS[a.status]}>{STATUS_APROVACAO_LABEL[a.status]}</Chip> : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Enviada por {nomeDe(a.solicitado_por)} em {formatarDataHora(a.created_at)}
              {a.prazo_desejado ? ` · precisa até ${a.prazo_desejado.split("-").reverse().join("/")}` : ""}
            </p>
          </div>

          <p className="whitespace-pre-wrap text-sm">{a.contexto}</p>

          {a.tipo === "decisao" ? (
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-xs font-semibold text-muted-foreground">Opções</legend>
              {a.opcoes.map((o) => (
                <label
                  key={o}
                  className={cn(
                    "flex items-center gap-2 rounded-field border px-3 py-2 text-sm",
                    decide ? "cursor-pointer" : "",
                    (decide ? opcao === o : a.opcao_escolhida === o) ? "border-primary bg-primary/[.06] font-semibold" : "border-border",
                  )}
                >
                  {decide ? (
                    <input type="radio" name={`opcao-${a.id}`} value={o} checked={opcao === o} onChange={() => setOpcao(o)} />
                  ) : a.opcao_escolhida === o ? (
                    <Check className="size-4 text-ink-success" aria-label="escolhida" />
                  ) : (
                    <span className="size-4" />
                  )}
                  {o}
                </label>
              ))}
            </fieldset>
          ) : null}

          <ListaAnexos anexos={a.anexos} />

          {a.parecer ? (
            <p className="whitespace-pre-wrap rounded-field bg-surface-2 p-3 text-sm">
              <b>Parecer de {nomeDe(a.decidido_por)}</b>
              {a.decidido_em ? <span className="text-muted-foreground"> · {formatarDataHora(a.decidido_em)}</span> : null}
              <br />
              {a.parecer}
            </p>
          ) : a.decidido_em ? (
            <p className="text-xs text-muted-foreground">
              Decidido por {nomeDe(a.decidido_por)} em {formatarDataHora(a.decidido_em)}
            </p>
          ) : null}

          {decide ? (
            <div className="space-y-2 border-t border-border pt-3">
              <Textarea
                aria-label="Parecer"
                placeholder="Parecer (obrigatório para reprovar ou pedir ajustes)"
                rows={2}
                maxLength={2000}
                value={parecer}
                onChange={(e) => setParecer(e.target.value)}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="destructive-text" disabled={enviando} onClick={() => void decidir("reprovada")}>
                  Reprovar
                </Button>
                <Button variant="secondary" disabled={enviando} onClick={() => void decidir("ajustes")}>
                  <RotateCcw /> Pedir ajustes
                </Button>
                {a.tipo === "decisao" ? (
                  <Button disabled={enviando || !opcao} onClick={() => void decidir("decidida")}>
                    <Scale /> Decidir
                  </Button>
                ) : (
                  <Button disabled={enviando} onClick={() => void decidir("aprovada")}>
                    <Check /> Aprovar
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}
