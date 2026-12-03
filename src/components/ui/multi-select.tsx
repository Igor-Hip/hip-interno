import { useState } from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/**
 * Seleção múltipla com busca. `permitirNovo` aceita valores fora da lista (ex.: países, PDFs).
 */
export function MultiSelect({
  valor,
  opcoes,
  onChange,
  rotulo,
  placeholder = "—",
  permitirNovo = false,
  disabled,
  className,
  abertoInicial = false,
  onFechar,
}: {
  valor: string[];
  opcoes: string[];
  onChange: (v: string[]) => void;
  rotulo: string;
  placeholder?: string;
  permitirNovo?: boolean;
  disabled?: boolean;
  className?: string;
  abertoInicial?: boolean;
  onFechar?: () => void;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const [busca, setBusca] = useState("");
  const termo = busca.trim().toLowerCase();
  // Valores que já estão no registro mas saíram da lista continuam visíveis (e removíveis).
  const todas = [...opcoes, ...valor.filter((v) => !opcoes.includes(v))];
  const filtradas = termo ? todas.filter((o) => o.toLowerCase().includes(termo)) : todas;
  const alternar = (o: string) => onChange(valor.includes(o) ? valor.filter((v) => v !== o) : [...valor, o]);
  const podeCriar = permitirNovo && busca.trim() && !todas.some((o) => o.toLowerCase() === termo);

  return (
    <Popover
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) {
          setBusca("");
          onFechar?.();
        }
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        aria-label={rotulo}
        className={cn(
          "flex min-h-10 w-full items-center gap-1 rounded-field border border-border bg-surface px-2.5 py-1.5 text-left text-sm disabled:opacity-60",
          className,
        )}
      >
        <span className="flex min-w-0 flex-1 flex-wrap gap-1">
          {valor.length === 0 ? <span className="text-muted-foreground">{placeholder}</span> : null}
          {valor.map((v) => (
            <span key={v} className="inline-flex max-w-full items-center gap-0.5 truncate rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold">
              {v}
            </span>
          ))}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <input
          autoFocus
          aria-label={`Buscar em ${rotulo}`}
          placeholder={permitirNovo ? "Buscar ou adicionar" : "Buscar"}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && podeCriar) {
              e.preventDefault();
              onChange([...valor, busca.trim()]);
              setBusca("");
            }
          }}
          className="mb-2 h-9 w-full rounded-field border border-border bg-surface px-2.5 text-sm outline-none focus:border-primary"
        />
        <ul role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto">
          {filtradas.map((o) => {
            const marcado = valor.includes(o);
            return (
              <li key={o} role="option" aria-selected={marcado}>
                <button
                  type="button"
                  onClick={() => alternar(o)}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left text-sm hover:bg-surface-2"
                >
                  <Check className={cn("size-4 text-primary", !marcado && "invisible")} />
                  <span className="min-w-0 flex-1 truncate">{o}</span>
                  {marcado && !opcoes.includes(o) ? <X className="size-3.5 text-muted-foreground" aria-hidden /> : null}
                </button>
              </li>
            );
          })}
          {podeCriar ? (
            <li>
              <button
                type="button"
                onClick={() => {
                  onChange([...valor, busca.trim()]);
                  setBusca("");
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left text-sm text-primary hover:bg-surface-2"
              >
                <Plus className="size-4" /> Adicionar “{busca.trim()}”
              </button>
            </li>
          ) : null}
          {filtradas.length === 0 && !podeCriar ? <li className="px-2 py-1.5 text-sm text-muted-foreground">Nada encontrado.</li> : null}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
