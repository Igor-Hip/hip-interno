import { cn, iniciais } from "@/lib/utils";

export function Avatar({
  nome,
  foto,
  cor,
  tamanho = 36,
  className,
}: {
  nome: string;
  foto?: string | null;
  cor?: string | null;
  tamanho?: number;
  className?: string;
}) {
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.max(11, tamanho * 0.38) };
  if (foto) {
    return <img src={foto} alt="" style={estilo} className={cn("shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <span
      aria-hidden
      style={{ ...estilo, backgroundColor: cor ?? "var(--hip-cyan-500)" }}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white", className)}
    >
      {iniciais(nome)}
    </span>
  );
}
