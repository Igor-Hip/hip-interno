import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { Bell, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { podeConcederAlgum } from "@/core/modules/visibilidade";
import { useSolicitacoes } from "@/core/data/org";
import { Sidebar } from "./Sidebar";

const CHAVE_RECOLHIDO = "hip.menu.recolhido";

function lerRecolhido(): boolean {
  try {
    return localStorage.getItem(CHAVE_RECOLHIDO) === "1";
  } catch {
    return false;
  }
}

function Notificacoes() {
  const { ctx } = useSessao();
  const concede = podeConcederAlgum(ctx);
  const { data } = useSolicitacoes(concede);
  const pendentes = concede ? (data ?? []).filter((s) => s.status === "pendente").length : 0;
  const rotulo = pendentes > 0 ? `${pendentes} notificações: solicitações de acesso pendentes` : "Notificações";
  return (
    <Link
      to={pendentes > 0 ? "/admin/acessos" : "#"}
      aria-label={rotulo}
      title={rotulo}
      className="relative flex size-10 items-center justify-center rounded-field text-muted-foreground hover:bg-surface-2 hover:text-foreground"
    >
      <Bell className="size-5" />
      {pendentes > 0 ? (
        <span className="num absolute right-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">
          {pendentes}
        </span>
      ) : null}
    </Link>
  );
}

export function AppLayout() {
  const [recolhido, setRecolhido] = useState(lerRecolhido);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setGavetaAberta(false), [pathname]);
  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_RECOLHIDO, recolhido ? "1" : "0");
    } catch {
      /* armazenamento indisponível: ignora */
    }
  }, [recolhido]);

  return (
    <div className="flex h-full">
      <aside
        className={cn(
          "hidden shrink-0 transition-[width] duration-200 ease-out lg:block",
          recolhido ? "w-[72px]" : "w-[240px]",
        )}
      >
        <Sidebar recolhido={recolhido} />
      </aside>

      {gavetaAberta ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setGavetaAberta(false)} />
          <div className="absolute inset-y-0 left-0 w-[260px] shadow-modal">
            <Sidebar recolhido={false} aoNavegar={() => setGavetaAberta(false)} />
            <button
              type="button"
              onClick={() => setGavetaAberta(false)}
              aria-label="Fechar menu"
              className="absolute right-2 top-3 flex size-10 items-center justify-center rounded-field text-white/80"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface px-3">
          <button
            type="button"
            className="hidden size-10 items-center justify-center rounded-field text-muted-foreground hover:bg-surface-2 hover:text-foreground lg:flex"
            onClick={() => setRecolhido((v) => !v)}
            aria-label={recolhido ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!recolhido}
          >
            {recolhido ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          </button>
          <button
            type="button"
            className="flex size-10 items-center justify-center rounded-field text-muted-foreground hover:bg-surface-2 lg:hidden"
            onClick={() => setGavetaAberta(true)}
            aria-label="Abrir menu"
          >
            <Menu className="size-5" />
          </button>
          <Notificacoes />
        </header>
        <main id="conteudo" className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
