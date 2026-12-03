import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn, formatarDataHora } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { podeConcederAlgum } from "@/core/modules/visibilidade";
import { useSolicitacoes } from "@/core/data/org";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { chavesKanban, useNotificacoes, type Notificacao } from "@/modules/kanban/dados";

export function Notificacoes() {
  const { ctx } = useSessao();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const [aberto, setAberto] = useState(false);
  const concede = podeConcederAlgum(ctx);
  const { data: solicitacoes } = useSolicitacoes(concede);
  const { data: notificacoes = [] } = useNotificacoes();
  const pendentes = concede ? (solicitacoes ?? []).filter((s) => s.status === "pendente").length : 0;
  const naoLidas = notificacoes.filter((n) => !n.lida).length;
  const total = pendentes + naoLidas;
  const rotulo = total > 0 ? `Notificações: ${total} não lidas` : "Notificações";

  const recarregar = () => qc.invalidateQueries({ queryKey: chavesKanban.notificacoes });
  async function marcarTodas() {
    await supabase.from("notificacoes").update({ lida: true }).eq("lida", false);
    void recarregar();
  }
  async function abrir(n: Notificacao) {
    setAberto(false);
    if (!n.lida) {
      await supabase.from("notificacoes").update({ lida: true }).eq("id", n.id);
      void recarregar();
    }
    if (n.link) navegar(n.link);
  }

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        aria-label={rotulo}
        title={rotulo}
        className="relative flex size-10 items-center justify-center rounded-field text-muted-foreground hover:bg-surface-2 hover:text-foreground"
      >
        <Bell className="size-5" />
        {total > 0 ? (
          <span className="num absolute right-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">
            {total > 99 ? "99+" : total}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent className="w-[360px]">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="font-display font-bold">Notificações</p>
          {naoLidas > 0 ? (
            <button type="button" onClick={() => void marcarTodas()} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              <CheckCheck className="size-3.5" /> Marcar todas como lidas
            </button>
          ) : null}
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {pendentes > 0 ? (
            <Link
              to="/admin/acessos"
              onClick={() => setAberto(false)}
              className="flex items-start gap-3 border-b border-border bg-primary/[.04] px-4 py-3 hover:bg-surface-2"
            >
              <UserPlus className="mt-0.5 size-4 shrink-0 text-primary" />
              <span className="text-sm">
                <b className="num">{pendentes}</b> {pendentes === 1 ? "solicitação de acesso pendente" : "solicitações de acesso pendentes"}
              </span>
            </Link>
          ) : null}
          {notificacoes.length === 0 && pendentes === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">Nada por aqui.</p>
          ) : (
            <ul>
              {notificacoes.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void abrir(n)}
                    className={cn("flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2", !n.lida && "bg-accent-soft/40")}
                  >
                    <span
                      aria-hidden
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.lida ? "bg-transparent" : "bg-accent")}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm", !n.lida && "font-semibold")}>
                        {n.titulo}
                        {!n.lida ? <span className="sr-only"> (não lida)</span> : null}
                      </span>
                      {n.corpo ? <span className="block truncate text-xs text-muted-foreground">{n.corpo}</span> : null}
                      <span className="block text-[11px] text-muted-foreground">{formatarDataHora(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
