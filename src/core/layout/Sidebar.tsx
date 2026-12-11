import { useState } from "react";
import { NavLink } from "react-router-dom";
import { KeyRound, LogOut } from "lucide-react";
import { DialogoTrocarSenha } from "@/pages/TrocarSenha";
import { cn } from "@/lib/utils";
import { CARGO_LABEL } from "@/lib/dominio";
import { Avatar } from "@/components/ui/avatar";
import { useSessao } from "@/core/auth/AuthProvider";
import { modulos } from "@/core/modules/registry";
import { montarMenu, type EntradaMenu } from "@/core/modules/visibilidade";
import type { ItemMenu } from "@/core/modules/types";

function LinkMenu({
  item,
  recolhido,
  sub,
  aoNavegar,
}: {
  item: ItemMenu;
  recolhido: boolean;
  sub?: boolean;
  aoNavegar?: () => void;
}) {
  const Icone = item.icone;
  return (
    <NavLink
      to={item.rota}
      end={sub}
      onClick={aoNavegar}
      title={recolhido ? item.label : undefined}
      aria-label={recolhido ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          "flex h-10 items-center gap-3 rounded-field px-3 text-sm font-medium transition-colors duration-150",
          sub && "h-9 pl-10 text-[13px]",
          isActive ? "bg-navy-700 text-white" : "text-white/[.72] hover:bg-white/[.06] hover:text-white",
          recolhido && "justify-center px-0",
        )
      }
    >
      {item.cor && !Icone ? (
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.cor }} />
      ) : Icone ? (
        <span className="relative">
          <Icone className="size-[18px] shrink-0" strokeWidth={1.75} />
          {item.cor ? (
            <span
              className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full ring-2 ring-navy-900"
              style={{ backgroundColor: item.cor }}
            />
          ) : null}
        </span>
      ) : null}
      {recolhido ? null : <span className="truncate">{item.label}</span>}
    </NavLink>
  );
}

export function Sidebar({ recolhido, aoNavegar }: { recolhido: boolean; aoNavegar?: () => void }) {
  const { pessoa, ctx, sair } = useSessao();
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const grupos = montarMenu(modulos, ctx);

  return (
    <div className="menu-gradiente flex h-full flex-col text-white">
      <div className={cn("flex h-16 shrink-0 items-center", recolhido ? "justify-center px-2" : "px-5")}>
        {recolhido ? (
          <span className="font-display text-lg font-bold">
            H<span className="text-accent">G</span>
          </span>
        ) : (
          <img src="/brand/logo-hipglobal-on-dark.png" alt="HIP Global" className="h-9 w-auto min-w-[120px]" />
        )}
      </div>

      <nav aria-label="Menu principal" className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
        {grupos.map((g) => (
          <div key={g.id}>
            {recolhido ? (
              <div className="mx-2 mb-2 border-t border-white/10" />
            ) : (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent/90">{g.label}</p>
            )}
            <ul className="space-y-0.5">
              {g.itens.map((item: EntradaMenu) => (
                <li key={item.id}>
                  <LinkMenu item={item} recolhido={recolhido} aoNavegar={aoNavegar} />
                  {!recolhido && item.subitens.length > 0 ? (
                    <ul className="mt-0.5 space-y-0.5">
                      {item.subitens.map((s) => (
                        <li key={s.id}>
                          <LinkMenu item={s} recolhido={false} sub aoNavegar={aoNavegar} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn("flex shrink-0 items-center gap-3 border-t border-white/10 p-3", recolhido && "flex-col")}>
        <NavLink to="/perfil" className="flex min-w-0 flex-1 items-center gap-3 rounded-field p-1 hover:bg-white/[.06]">
          <Avatar nome={pessoa.nome} foto={pessoa.foto_url} cor="var(--hip-cyan-500)" tamanho={36} />
          {recolhido ? null : (
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{pessoa.nome}</span>
              <span className="block truncate text-xs text-white/60">{CARGO_LABEL[pessoa.cargo]}</span>
            </span>
          )}
        </NavLink>
        <button
          type="button"
          onClick={() => setTrocandoSenha(true)}
          aria-label="Trocar senha"
          title="Trocar senha"
          className="flex size-10 items-center justify-center rounded-field text-white/70 hover:bg-white/[.08] hover:text-white"
        >
          <KeyRound className="size-[18px]" />
        </button>
        {trocandoSenha ? <DialogoTrocarSenha fechar={() => setTrocandoSenha(false)} /> : null}
        <button
          type="button"
          onClick={sair}
          aria-label="Sair"
          title="Sair"
          className="flex size-10 items-center justify-center rounded-field text-white/70 hover:bg-white/[.08] hover:text-white"
        >
          <LogOut className="size-[18px]" />
        </button>
      </div>
    </div>
  );
}
