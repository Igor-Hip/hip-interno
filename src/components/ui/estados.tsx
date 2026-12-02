import type { ReactNode } from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { mensagemErro } from "@/lib/erros";
import { Button } from "./button";

export function Esqueleto({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-field bg-surface-2", className)} />;
}

export function Carregando({ linhas = 4 }: { linhas?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Carregando">
      {Array.from({ length: linhas }, (_, i) => (
        <Esqueleto key={i} className="h-10" />
      ))}
    </div>
  );
}

export function Vazio({ titulo, children, icone }: { titulo: string; children?: ReactNode; icone?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border px-6 py-12 text-center">
      <span className="text-muted-foreground">{icone ?? <Inbox className="size-8" />}</span>
      <p className="font-semibold">{titulo}</p>
      {children ? <div className="text-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}

export function Erro({ erro, tentar }: { erro: unknown; tentar?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-card border border-danger/30 bg-danger/[.06] px-6 py-8 text-center"
    >
      <AlertTriangle className="size-7 text-ink-danger" />
      <p className="font-semibold text-ink-danger">Não foi possível carregar.</p>
      <p className="max-w-md text-sm text-muted-foreground">{mensagemErro(erro)}</p>
      {tentar ? (
        <Button variant="secondary" size="sm" onClick={tentar}>
          Tentar de novo
        </Button>
      ) : null}
    </div>
  );
}
