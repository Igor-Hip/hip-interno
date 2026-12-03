import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Equal, EqualApproximately, EqualNot, Minus } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CAMPOS, type Edital, type NovoEdital } from "./dados";
import { buscarEdital, useConfigDuplicados } from "./dadosCsv";
import { nivelDaPontuacao, normalizarTitulo, pontuarPar, similaridade, SINAL_LABEL, type Sinais, type Sinal } from "./duplicidade";
import { chaveUrl } from "./regras";

type Registro = Partial<Edital> | NovoEdital;

const LINHAS: (keyof Edital)[] = [
  "titulo", "site", "hub", "fonte", "deadline", "valor_incentivo", "categorias", "tipo_incentivo", "pj_pf", "nacional_inter",
  "estados", "leis_incentivo", "contato", "pdf_urls", "descricao", "data_add",
];
const rotulo = (k: string) => CAMPOS.find((c) => c.chave === k)?.rotulo ?? (k === "titulo" ? "Título" : k);

function texto(r: Registro, k: keyof Edital): string {
  const v = (r as Partial<Edital>)[k];
  if (k === "deadline" && r.prazo_continuo) return "Prazo contínuo";
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "";
  if (Array.isArray(v)) return v.join(", ");
  if (k === "deadline" || k === "data_add") return formatarData(String(v));
  return String(v);
}

type Estado = "igual" | "parecido" | "diferente" | "vazio";
function comparar(a: Registro, b: Registro, k: keyof Edital): Estado {
  const ta = texto(a, k);
  const tb = texto(b, k);
  if (!ta || !tb) return "vazio";
  if (k === "site") return chaveUrl(ta) === chaveUrl(tb) ? "igual" : "diferente";
  if (normalizarTitulo(ta) === normalizarTitulo(tb)) return "igual";
  if ((k === "titulo" || k === "descricao") && similaridade(normalizarTitulo(ta), normalizarTitulo(tb)) >= 0.5) return "parecido";
  return "diferente";
}

const ICONE: Record<Estado, ReactNode> = {
  igual: <Equal className="size-4 text-ink-success" aria-label="igual" />,
  parecido: <EqualApproximately className="size-4 text-ink-info" aria-label="parecido" />,
  diferente: <EqualNot className="size-4 text-muted-foreground" aria-label="diferente" />,
  vazio: <Minus className="size-4 text-border" aria-label="um dos lados vazio" />,
};

export function ChipPontuacao({ pontos, alto }: { pontos: number; alto: boolean }) {
  return (
    <Chip tom={alto ? "perigo" : "aviso"} title="Pontuação de duplicidade (0 a 100)">
      {alto ? "Muito provável" : "Possível"} duplicado · {pontos} pts
    </Chip>
  );
}

/** Tabela lado a lado com o motivo da pontuação. */
export function TabelaComparacao({
  a,
  b,
  rotuloA = "Novo",
  rotuloB = "Já cadastrado",
  sinais: sinaisProntos,
  pontos: pontosProntos,
}: {
  a: Registro;
  b: Registro;
  rotuloA?: string;
  rotuloB?: string;
  sinais?: Sinais | null;
  pontos?: number | null;
}) {
  const { data: config } = useConfigDuplicados();
  const calc = pontuarPar(a, b, config);
  const pontos = pontosProntos ?? calc.pontos;
  const sinais = sinaisProntos ?? calc.sinais;
  const nivel = config ? nivelDaPontuacao(pontos, config) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {nivel ? <ChipPontuacao pontos={pontos} alto={nivel === "alto"} /> : <Chip>{pontos} pts</Chip>}
        {(Object.entries(sinais) as [Sinal, { pontos: number; similaridade?: number }][]).map(([s, v]) => (
          <Chip key={s}>
            {SINAL_LABEL[s]}
            {v.similaridade !== undefined ? ` ${Math.round(v.similaridade * 100)}%` : ""} · +{v.pontos}
          </Chip>
        ))}
      </div>
      <div className="max-h-[55vh] overflow-auto rounded-field border border-border">
        <table className="w-full table-fixed text-sm">
          <thead className="sticky top-0 bg-surface-2 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-36 px-3 py-2" />
              <th className="px-3 py-2">{rotuloA}</th>
              <th className="w-8" />
              <th className="px-3 py-2">{rotuloB}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {LINHAS.map((k) => {
              const ta = texto(a, k);
              const tb = texto(b, k);
              if (!ta && !tb) return null;
              const estado = comparar(a, b, k);
              return (
                <tr key={k} className={cn("align-top", estado === "igual" && "bg-success/5", estado === "parecido" && "bg-info/5")}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal text-muted-foreground">
                    {rotulo(k)}
                  </th>
                  <td className="px-3 py-1.5">
                    <span className={cn("block break-words", k === "descricao" && "line-clamp-4")}>{ta || <span className="text-muted-foreground">—</span>}</span>
                  </td>
                  <td className="py-1.5">{ICONE[estado]}</td>
                  <td className="px-3 py-1.5">
                    <span className={cn("block break-words", k === "descricao" && "line-clamp-4")}>{tb || <span className="text-muted-foreground">—</span>}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DialogoComparar({
  a,
  b,
  rotuloA,
  rotuloB,
  sinais,
  pontos,
  acoes,
  onFechar,
}: {
  a: Registro;
  b: Registro;
  rotuloA?: string;
  rotuloB?: string;
  sinais?: Sinais | null;
  pontos?: number | null;
  acoes?: ReactNode;
  onFechar: () => void;
}) {
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent largura="max-w-[1000px]">
        <DialogHeader>
          <DialogTitle>Comparar editais</DialogTitle>
          <DialogDescription>Verde = igual, azul = parecido. Revise antes de decidir.</DialogDescription>
        </DialogHeader>
        <TabelaComparacao a={a} b={b} rotuloA={rotuloA} rotuloB={rotuloB} sinais={sinais} pontos={pontos} />
        {acoes ? <DialogFooter className="flex-wrap gap-2">{acoes}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Abre a comparação buscando o edital já cadastrado pelo id. */
export function CompararComCadastrado({
  novo,
  id,
  rotuloA,
  acoes,
  onFechar,
}: {
  novo: Registro;
  id: string;
  rotuloA?: string;
  acoes?: ReactNode;
  onFechar: () => void;
}) {
  const { data, isLoading } = useQuery({ queryKey: ["edital", id], queryFn: () => buscarEdital(id) });
  if (isLoading) return null;
  return <DialogoComparar a={novo} b={data ?? { titulo: "(edital não existe mais)" }} rotuloA={rotuloA} acoes={acoes} onFechar={onFechar} />;
}
