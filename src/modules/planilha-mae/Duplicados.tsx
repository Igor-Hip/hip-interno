import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CopyCheck, GitMerge, Loader2, Split, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { usePessoas } from "@/core/data/org";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { CAMPOS, chavesPlanilha, type Edital } from "./dados";
import { chavesCsv, useDuplicados, type Duplicado } from "./dadosCsv";
import { mesclarEditais } from "./regras";

const COMPARAR: (keyof Edital)[] = ["titulo", "site", "hub", "fonte", "deadline", "categorias", "valor_incentivo", "contato", "descricao"];
const rotulo = (k: string) => CAMPOS.find((c) => c.chave === k)?.rotulo ?? k;

function texto(v: unknown, chave: string, continuo?: boolean) {
  if (chave === "deadline" && continuo) return "Prazo contínuo";
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "—";
  if (Array.isArray(v)) return v.join(", ");
  if (chave === "deadline") return formatarData(String(v));
  return String(v);
}

const MOTIVO: Record<Duplicado["motivo"], string> = {
  url: "mesmo site",
  titulo: "título quase igual no mesmo hub",
  arquivo: "repetido no mesmo arquivo",
  planilha: "veio da aba Duplicados da planilha",
};

/** Aba Duplicados: Mesclar, Manter os dois ou Descartar (operador e acima). */
export function Duplicados({ nivel }: { nivel: number }) {
  const { data = [], isLoading, error, refetch } = useDuplicados();
  if (error) return <Erro erro={error} tentar={() => void refetch()} />;
  if (isLoading) return <Carregando linhas={4} />;
  if (!data.length)
    return (
      <Vazio titulo="Nenhum candidato a duplicado pendente." icone={<CopyCheck className="size-8" />}>
        Candidatos chegam pelo importador e pelo cadastro: mesmo site (sem www, utm e barra final) ou título 90% igual no mesmo hub.
      </Vazio>
    );
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{data.length} pendentes. O original continua na Planilha; o candidato só entra se você escolher.</p>
      {data.map((d) => (
        <CartaoDuplicado key={d.id} d={d} nivel={nivel} />
      ))}
    </div>
  );
}

function CartaoDuplicado({ d, nivel }: { d: Duplicado; nivel: number }) {
  const qc = useQueryClient();
  const pessoas = usePessoas();
  const [acao, setAcao] = useState<string | null>(null);
  const o = d.original;
  const mescla = o ? mesclarEditais(o as unknown as Record<string, unknown>, d.dados as Record<string, unknown>) : {};
  const camposMescla = Object.keys(mescla);

  async function decidir(decisao: "mesclar" | "manter" | "descartar") {
    setAcao(decisao);
    const { error } = await supabase.rpc("decidir_duplicado", {
      p_id: d.id,
      p_decisao: decisao,
      p_mesclado: decisao === "mesclar" ? mescla : null,
    });
    setAcao(null);
    if (error) return toast.error(mensagemErro(error));
    toast.success(decisao === "mesclar" ? "Mesclado no original." : decisao === "manter" ? "Mantidos os dois (o novo fica ligado ao original)." : "Descartado.");
    await Promise.all([qc.invalidateQueries({ queryKey: chavesCsv.duplicados }), qc.invalidateQueries({ queryKey: chavesPlanilha.editais })]);
  }

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Chip tom="info">
          {MOTIVO[d.motivo]}
          {d.motivo === "titulo" && d.similaridade ? ` · ${Math.round(d.similaridade * 100)}%` : ""}
        </Chip>
        <span className="text-muted-foreground">
          {formatarDataHora(d.created_at)} · {pessoas.data?.find((p) => p.id === d.criado_por)?.nome ?? "—"}
          {d.import_batch_id ? " · via importação" : " · via cadastro"}
        </span>
      </div>
      <div className="overflow-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-40 py-1.5 pr-3" />
              <th className="py-1.5 pr-3">Candidato (novo)</th>
              <th className="py-1.5">Original na planilha</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {COMPARAR.map((k) => {
              const a = texto((d.dados as Record<string, unknown>)[k], k, d.dados.prazo_continuo);
              const b = o ? texto(o[k], k, o.prazo_continuo) : "—";
              return (
                <tr key={k} className="align-top">
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted-foreground">
                    {rotulo(k)}
                  </th>
                  <td className={`max-w-[380px] py-1.5 pr-3 ${a !== b ? "font-semibold" : ""}`}>
                    <span className="line-clamp-3 break-words">{a}</span>
                  </td>
                  <td className="max-w-[380px] py-1.5">
                    <span className="line-clamp-3 break-words">{o ? b : <em className="text-muted-foreground">original não existe mais</em>}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {nivel >= 2 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!o || !camposMescla.length || Boolean(acao)} onClick={() => void decidir("mesclar")} title={camposMescla.length ? `Preenche no original: ${camposMescla.map(rotulo).join(", ")}` : "Nada a acrescentar no original"}>
            {acao === "mesclar" ? <Loader2 className="animate-spin" /> : <GitMerge />} Mesclar
          </Button>
          <Button size="sm" variant="secondary" disabled={Boolean(acao)} onClick={() => void decidir("manter")}>
            {acao === "manter" ? <Loader2 className="animate-spin" /> : <Split />} Manter os dois
          </Button>
          <Button size="sm" variant="ghost" className="text-ink-danger" disabled={Boolean(acao)} onClick={() => void decidir("descartar")}>
            {acao === "descartar" ? <Loader2 className="animate-spin" /> : <Trash2 />} Descartar
          </Button>
          <span className="text-xs text-muted-foreground">
            {o
              ? camposMescla.length
                ? `Mesclar preenche no original: ${camposMescla.map(rotulo).join(", ")}.`
                : "O candidato não traz nada que falte no original."
              : ""}
          </span>
        </div>
      ) : null}
    </Card>
  );
}
