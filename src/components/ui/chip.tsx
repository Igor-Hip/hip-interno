import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Chips de estado: fundo = cor a 14%, texto escurecido (contraste >= 4,5:1), ícone à esquerda.
const chipVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold [&_svg]:size-3.5",
  {
    variants: {
      tom: {
        neutro: "bg-surface-2 text-muted-foreground",
        azul: "bg-primary/[.14] text-ink-blue",
        "azul-forte": "bg-primary text-white",
        ciano: "bg-accent-soft text-accent-foreground",
        sucesso: "bg-success/[.14] text-ink-success",
        perigo: "bg-danger/[.14] text-ink-danger",
        aviso: "bg-warning/[.14] text-ink-warning",
        atencao: "bg-attention/[.14] text-ink-attention",
        info: "bg-info/[.14] text-ink-info",
      },
    },
    defaultVariants: { tom: "neutro" },
  },
);

export type TomChip = NonNullable<VariantProps<typeof chipVariants>["tom"]>;

export function Chip({
  className,
  tom,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof chipVariants>) {
  return <span className={cn(chipVariants({ tom }), className)} {...props} />;
}
