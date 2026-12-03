import { AlarmClock, CalendarCheck, CalendarClock, CalendarX, Infinity as InfinityIcon } from "lucide-react";
import { formatarData } from "@/lib/utils";
import { hojeSP } from "@/modules/kanban/regras";
import { diasAte, FAIXA_PRAZO, faixaPrazo, type FaixaPrazo } from "./regras";

const ICONE: Record<FaixaPrazo, typeof CalendarX> = {
  vencido: CalendarX,
  urgente: AlarmClock,
  proximo: CalendarClock,
  longe: CalendarCheck,
  continuo: InfinityIcon,
};

/** Prazo com as cores da planilha: fundo translúcido, texto escuro legível, ícone e texto (nunca só cor). */
export function ChipPrazo({ deadline, continuo }: { deadline: string | null; continuo: boolean }) {
  const hoje = hojeSP();
  const faixa = faixaPrazo(deadline, continuo, hoje);
  if (!faixa) return <span className="text-muted-foreground">—</span>;
  const { cor, rotulo } = FAIXA_PRAZO[faixa];
  const Icone = ICONE[faixa];
  const dias = deadline ? diasAte(deadline, hoje) : null;
  const detalhe =
    faixa === "continuo" ? rotulo : dias === 0 ? "vence hoje" : dias! < 0 ? `venceu há ${-dias!} d` : `faltam ${dias} d`;
  return (
    <span
      title={`${rotulo}${deadline ? ` · ${formatarData(deadline)}` : ""}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold text-foreground"
      style={{ backgroundColor: `${cor}2E`, boxShadow: `inset 0 0 0 1px ${cor}66` }}
    >
      <Icone className="size-3.5 shrink-0" style={{ color: cor }} aria-hidden />
      {faixa === "continuo" ? "Contínuo" : formatarData(deadline!)}
      <span className="font-normal text-muted-foreground">· {detalhe}</span>
    </span>
  );
}
