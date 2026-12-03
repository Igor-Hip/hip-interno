import { memo } from "react";
import { AlertCircle, CalendarDays, CheckCircle2, Handshake, Hourglass, ListChecks, RotateCcw, Scale, Send } from "lucide-react";
import type { Pessoa } from "@/lib/dominio";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import type { Prioridade, Subtarefa, Tarefa } from "./dados";
import { estadoPrazo } from "./regras";

export type ModoSubtarefas = "progresso" | "lista" | "oculto";

export function SeloAprovacao({ situacao }: { situacao: Tarefa["situacao_aprovacao"] }) {
  switch (situacao) {
    case "pendente":
      return (
        <Chip tom="aviso" title="Enviada à diretoria, aguardando decisão">
          <Hourglass /> Em aprovação
        </Chip>
      );
    case "aprovada":
      return (
        <Chip tom="sucesso">
          <CheckCircle2 /> Aprovada
        </Chip>
      );
    case "decidida":
      return (
        <Chip tom="sucesso">
          <Scale /> Decidida
        </Chip>
      );
    case "ajustes":
      return (
        <Chip tom="atencao">
          <RotateCcw /> Ajustar
        </Chip>
      );
    case "reprovada":
      return (
        <Chip tom="perigo">
          <AlertCircle /> Reprovada
        </Chip>
      );
    default:
      return null;
  }
}

export function ChipPrazo({ prazo, hoje, concluida }: { prazo: string; hoje: string; concluida: boolean }) {
  const e = estadoPrazo(prazo, hoje, concluida);
  const data = prazo.split("-").reverse().join("/");
  return (
    <Chip tom={e.tom} title={e.texto}>
      <CalendarDays />
      <span className="num">{data.slice(0, 5)}</span>
      <span className="sr-only">: {e.texto}</span>
      {e.faixa === "vencido" ? <span aria-hidden>· vencida</span> : null}
    </Chip>
  );
}

interface Props {
  tarefa: Tarefa;
  prioridade?: Prioridade;
  responsavel?: Pessoa;
  subtarefas: Subtarefa[];
  modoSub: ModoSubtarefas;
  hoje: string;
  concluida: boolean;
  /** nome e cor da outra equipe numa tarefa colaborativa */
  parceira?: { nome: string; cor: string };
  /** a tarefa é de outra equipe e só está espelhada aqui */
  convidada: boolean;
  podeMover: boolean;
  arrastando: boolean;
  onAbrir: () => void;
  onMoverTeclado: (direcao: -1 | 1) => void;
  onArrastar: (id: string | null) => void;
}

function CartaoTarefaBase({
  tarefa,
  prioridade,
  responsavel,
  subtarefas,
  modoSub,
  hoje,
  concluida,
  parceira,
  convidada,
  podeMover,
  arrastando,
  onAbrir,
  onMoverTeclado,
  onArrastar,
}: Props) {
  const feitas = subtarefas.filter((s) => s.feita).length;
  const pct = subtarefas.length ? Math.round((feitas / subtarefas.length) * 100) : 0;

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={podeMover}
      aria-roledescription="cartão"
      aria-label={`${tarefa.titulo}${podeMover ? ". Alt + setas para mudar de coluna" : ""}`}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/tarefa", tarefa.id);
        e.dataTransfer.effectAllowed = "move";
        onArrastar(tarefa.id);
      }}
      onDragEnd={() => onArrastar(null)}
      onClick={onAbrir}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAbrir();
        } else if (podeMover && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          onMoverTeclado(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
      className={cn(
        "group cursor-pointer rounded-2xl border border-border bg-surface p-3.5 shadow-card outline-none transition duration-150 ease-out hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(10,33,78,.12)] focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        arrastando && "rotate-1 opacity-60",
      )}
      style={{ borderLeft: `4px solid ${prioridade?.cor ?? "transparent"}` }}
    >
      <div className="mb-2 flex flex-wrap items-center gap-1.5 empty:hidden">
        {prioridade ? (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{ background: `${prioridade.cor}22`, color: "hsl(var(--foreground))" }}
          >
            <span aria-hidden className="mr-1 inline-block size-2 rounded-full" style={{ background: prioridade.cor }} />
            {prioridade.nome}
          </span>
        ) : null}
        <SeloAprovacao situacao={tarefa.situacao_aprovacao} />
        {parceira ? (
          <Chip tom="ciano" title={convidada ? `Tarefa de ${parceira.nome}` : `Colaboração com ${parceira.nome}`}>
            <Handshake /> {parceira.nome}
          </Chip>
        ) : null}
      </div>

      <p className="text-sm font-semibold leading-snug">{tarefa.titulo}</p>

      {tarefa.etiquetas.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {tarefa.etiquetas.map((t) => (
            <span key={t} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              #{t}
            </span>
          ))}
        </div>
      ) : null}

      {subtarefas.length > 0 && modoSub === "progresso" ? (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <ListChecks className="size-3" /> Subtarefas
            </span>
            <span className="num">
              {feitas}/{subtarefas.length}
            </span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Subtarefas concluídas"
          >
            <div className="marca-gradiente h-full rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : null}
      {subtarefas.length > 0 && modoSub === "lista" ? (
        <ul className="mt-3 space-y-1">
          {subtarefas.map((s) => (
            <li key={s.id} className={cn("flex items-center gap-2 text-xs", s.feita && "text-muted-foreground line-through")}>
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", s.feita ? "bg-success" : "bg-border")} />
              <span className="sr-only">{s.feita ? "Feita: " : "A fazer: "}</span>
              {s.titulo}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {tarefa.prazo ? <ChipPrazo prazo={tarefa.prazo} hoje={hoje} concluida={concluida} /> : null}
          {tarefa.situacao_aprovacao === "pendente" ? (
            <Send className="size-3.5 text-ink-warning" aria-label="Enviada à diretoria" />
          ) : null}
        </div>
        {responsavel ? (
          <span title={responsavel.nome}>
            <Avatar nome={responsavel.nome} foto={responsavel.foto_url} cor={responsavel.cor} tamanho={28} />
            <span className="sr-only">Responsável: {responsavel.nome}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

export const CartaoTarefa = memo(CartaoTarefaBase);
