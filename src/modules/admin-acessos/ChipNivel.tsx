import { Eye, Lock, Pencil, ShieldCheck } from "lucide-react";
import type { NivelRank } from "@/lib/dominio";
import { Chip } from "@/components/ui/chip";

// Sem acesso = cinza · Leitor = azul-claro · Operador = azul-escuro · Gestão = ciano.
export const NIVEL_RANK_LABEL: Record<NivelRank, string> = {
  0: "Sem acesso",
  1: "Leitor",
  2: "Operador",
  3: "Gestão",
};

export function ChipNivel({ nivel, rotuloPrefixo = "" }: { nivel: NivelRank; rotuloPrefixo?: string }) {
  const texto = rotuloPrefixo + NIVEL_RANK_LABEL[nivel];
  switch (nivel) {
    case 0:
      return (
        <Chip tom="neutro">
          <Lock /> {texto}
        </Chip>
      );
    case 1:
      return (
        <Chip tom="azul">
          <Eye /> {texto}
        </Chip>
      );
    case 2:
      return (
        <Chip tom="azul-forte">
          <Pencil /> {texto}
        </Chip>
      );
    case 3:
      return (
        <Chip tom="ciano">
          <ShieldCheck /> {texto}
        </Chip>
      );
  }
}
