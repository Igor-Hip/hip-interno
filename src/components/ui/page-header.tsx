import type { ReactNode } from "react";

export function PageHeader({
  rotulo,
  titulo,
  descricao,
  acoes,
}: {
  rotulo?: string;
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        {rotulo ? <p className="rotulo-secao">{rotulo}</p> : null}
        <h1 className="text-2xl font-bold sm:text-[32px]">{titulo}</h1>
        {descricao ? <p className="text-sm text-muted-foreground">{descricao}</p> : null}
      </div>
      {acoes ? <div className="flex flex-wrap gap-2">{acoes}</div> : null}
    </header>
  );
}
