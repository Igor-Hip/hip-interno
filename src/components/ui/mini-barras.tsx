import { cn } from "@/lib/utils";

/** Barras pequenas de uma série só (ex.: últimas 8 semanas). Cada barra tem dica com o valor. */
export function MiniBarras({
  pontos,
  rotulo,
  altura = 64,
  cor = "#20519E",
  className,
}: {
  pontos: { rotulo: string; valor: number; destaque?: boolean }[];
  rotulo: string;
  altura?: number;
  cor?: string;
  className?: string;
}) {
  const max = Math.max(1, ...pontos.map((p) => p.valor));
  return (
    <figure className={cn("space-y-1", className)}>
      <div className="flex items-end gap-1.5" style={{ height: altura }} role="img" aria-label={rotulo}>
        {pontos.map((p) => (
          <div key={p.rotulo} className="group relative flex h-full flex-1 flex-col justify-end" title={`${p.rotulo}: ${p.valor}`}>
            <div
              className="rounded-t-[4px] transition-opacity group-hover:opacity-80"
              style={{
                height: `${Math.max(p.valor ? 6 : 2, (p.valor / max) * 100)}%`,
                background: p.valor ? cor : "hsl(var(--border))",
                opacity: p.destaque ? 1 : 0.7,
              }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 text-[10px] text-muted-foreground">
        {pontos.map((p) => (
          <span key={p.rotulo} className="num flex-1 text-center">
            {p.rotulo}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{rotulo}</caption>
        <tbody>
          {pontos.map((p) => (
            <tr key={p.rotulo}>
              <th>{p.rotulo}</th>
              <td>{p.valor}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
