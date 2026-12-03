import { ExternalLink } from "lucide-react";
import { formatarData } from "@/lib/utils";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { MultiSelect } from "@/components/ui/multi-select";
import { Checkbox } from "@/components/ui/checkbox";
import { ChipPrazo } from "./ChipPrazo";
import { valoresDe, type Campo, type Edital, type ItemLista } from "./dados";

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** Como o valor aparece na grade. */
export function ValorCampo({ campo, e }: { campo: Campo; e: Edital }) {
  const v = e[campo.chave];
  switch (campo.tipo) {
    case "prazo":
      return <ChipPrazo deadline={e.deadline} continuo={e.prazo_continuo} />;
    case "multi":
      return (v as string[]).length ? <span>{(v as string[]).join(", ")}</span> : <Traco />;
    case "data":
      return v ? <span>{formatarData(v as string)}</span> : <Traco />;
    case "simnao":
      return <span className={v ? "font-semibold text-ink-success" : "text-muted-foreground"}>{v ? "Sim" : "Não"}</span>;
    case "numero":
      return v === null || v === undefined ? <Traco /> : <span className="tabular-nums">{numero.format(v as number)}</span>;
    case "url":
      return v ? (
        <a
          href={/^https?:\/\//i.test(v as string) ? (v as string) : `https://${v}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(ev) => ev.stopPropagation()}
          className="inline-flex max-w-full items-center gap-1 truncate text-primary hover:underline"
        >
          <span className="truncate">{(v as string).replace(/^https?:\/\//, "")}</span>
          <ExternalLink className="size-3 shrink-0" aria-hidden />
        </a>
      ) : (
        <Traco />
      );
    default:
      return v ? <span>{String(v)}</span> : <Traco />;
  }
}

const Traco = () => <span className="text-muted-foreground">—</span>;

/** Editor de um campo, usado no formulário e na edição direta da grade. */
export function EditorCampo({
  campo,
  valor,
  continuo,
  listas,
  onChange,
  onContinuo,
  id,
  autoFocus,
  onFechar,
}: {
  campo: Campo;
  valor: unknown;
  continuo?: boolean;
  listas: ItemLista[] | undefined;
  onChange: (v: unknown) => void;
  onContinuo?: (v: boolean) => void;
  id?: string;
  autoFocus?: boolean;
  onFechar?: () => void;
}) {
  const opcoes = campo.lista ? valoresDe(listas, campo.lista) : [];
  switch (campo.tipo) {
    case "multi":
      return (
        <MultiSelect
          rotulo={campo.rotulo}
          valor={(valor as string[]) ?? []}
          opcoes={opcoes}
          permitirNovo={!campo.lista || campo.lista === "pais"}
          onChange={onChange}
          abertoInicial={autoFocus}
          onFechar={onFechar}
        />
      );
    case "lista":
      return (
        <NativeSelect id={id} autoFocus={autoFocus} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">—</option>
          {[...opcoes, ...(valor && !opcoes.includes(valor as string) ? [valor as string] : [])].map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </NativeSelect>
      );
    case "sugestao":
      return (
        <>
          <Input
            id={id}
            autoFocus={autoFocus}
            list={`sugestoes-${campo.chave}`}
            value={(valor as string) ?? ""}
            onChange={(e) => onChange(e.target.value || null)}
          />
          <datalist id={`sugestoes-${campo.chave}`}>
            {opcoes.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </>
      );
    case "prazo":
      return (
        <div className="flex flex-wrap items-center gap-3">
          <Input
            id={id}
            type="date"
            autoFocus={autoFocus}
            className="w-44"
            disabled={continuo}
            value={(valor as string) ?? ""}
            onChange={(e) => onChange(e.target.value || null)}
          />
          {onContinuo ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={continuo} onCheckedChange={(v) => onContinuo(v === true)} /> Prazo contínuo
            </label>
          ) : null}
        </div>
      );
    case "data":
      return <Input id={id} type="date" autoFocus={autoFocus} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
    case "numero":
      return (
        <Input
          id={id}
          type="number"
          step="any"
          min={0}
          autoFocus={autoFocus}
          value={valor === null || valor === undefined ? "" : String(valor)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "simnao":
      return (
        <NativeSelect id={id} autoFocus={autoFocus} value={valor ? "sim" : "nao"} onChange={(e) => onChange(e.target.value === "sim")}>
          <option value="nao">Não</option>
          <option value="sim">Sim</option>
        </NativeSelect>
      );
    case "longo":
      return <Textarea id={id} autoFocus={autoFocus} rows={4} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
    case "url":
      return <Input id={id} type="url" inputMode="url" autoFocus={autoFocus} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input id={id} autoFocus={autoFocus} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
  }
}
