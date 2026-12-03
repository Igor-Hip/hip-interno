import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CopyCheck, GitMerge, Loader2, ScanSearch, Split, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { formatarDataHora } from "@/lib/utils";
import { usePessoas } from "@/core/data/org";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { CAMPOS, chavesPlanilha } from "./dados";
import { chavesCsv, useDuplicados, type Duplicado } from "./dadosCsv";
import { TabelaComparacao } from "./Comparar";
import { mesclarEditais } from "./regras";

const rotulo = (k: string) => CAMPOS.find((c) => c.chave === k)?.rotulo ?? k;

const MOTIVO: Record<Duplicado["motivo"], string> = {
  url: "mesmo site",
  titulo: "título quase igual no mesmo hub",
  arquivo: "repetido no mesmo arquivo",
  planilha: "veio da aba Duplicados da planilha",
  pontuacao: "detector de duplicados",
  varredura: "varredura da base",
};

/** Aba Duplicados: Mesclar, "Não é o mesmo" ou Descartar (operador e acima). */
export function Duplicados({ nivel }: { nivel: number }) {
  const qc = useQueryClient();
  const { data = [], isLoading, error, refetch } = useDuplicados();
  const [varrendo, setVarrendo] = useState(false);

  async function varrer() {
    setVarrendo(true);
    const { data: n, error: e } = await supabase.rpc("varrer_duplicados");
    setVarrendo(false);
    if (e) return toast.error(mensagemErro(e));
    toast.success(n ? `${n} novo(s) par(es) suspeito(s) para revisar.` : "Nenhum par novo encontrado.");
    await qc.invalidateQueries({ queryKey: chavesCsv.duplicados });
  }

  if (error) return <Erro erro={error} tentar={() => void refetch()} />;
  if (isLoading) return <Carregando linhas={4} />;
  const botaoVarrer =
    nivel >= 2 ? (
      <Button size="sm" variant="secondary" disabled={varrendo} onClick={() => void varrer()} title="Procura editais da base que parecem ser o mesmo">
        {varrendo ? <Loader2 className="animate-spin" /> : <ScanSearch />} Varrer a base
      </Button>
    ) : null;
  if (!data.length)
    return (
      <div className="space-y-3">
        {botaoVarrer}
        <Vazio titulo="Nenhum candidato a duplicado pendente." icone={<CopyCheck className="size-8" />}>
          O detector dá pontos para título parecido (mesmo escrito diferente), mesmo site ou domínio, mesmo PDF, contato, prazo, valor,
          descrição e hub. Acima do limite, o edital vem para cá.
        </Vazio>
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{data.length} pendentes, do mais provável ao menos provável.</p>
        {botaoVarrer}
      </div>
      {[...data]
        .sort((a, b) => (b.pontos ?? 0) - (a.pontos ?? 0))
        .map((d) => (
          <CartaoDuplicado key={d.id} d={d} nivel={nivel} />
        ))}
    </div>
  );
}

function CartaoDuplicado({ d, nivel }: { d: Duplicado; nivel: number }) {
  const qc = useQueryClient();
  const pessoas = usePessoas();
  const [acao, setAcao] = useState<string | null>(null);
  const [vincular, setVincular] = useState(false);
  const o = d.original;
  // Candidato: já na base (varredura) ou guardado em "dados" (cadastro/importação).
  const naBase = Boolean(d.candidato_id);
  const cand = d.candidato ?? d.dados;
  const mescla = o ? mesclarEditais(o as unknown as Record<string, unknown>, cand as unknown as Record<string, unknown>) : {};
  const camposMescla = Object.keys(mescla);
  const apagaProtegido = naBase && Boolean(d.candidato?.protegido) && nivel < 3;

  async function decidir(decisao: "mesclar" | "manter" | "descartar") {
    setAcao(decisao);
    const { error } = await supabase.rpc("decidir_duplicado", {
      p_id: d.id,
      p_decisao: decisao,
      p_mesclado: decisao === "mesclar" ? mescla : null,
      p_vincular: decisao === "manter" && vincular,
    });
    setAcao(null);
    if (error) return toast.error(mensagemErro(error));
    toast.success(
      decisao === "mesclar"
        ? "Mesclado no original."
        : decisao === "manter"
          ? "Marcado como editais diferentes. O detector não acusa mais esse par."
          : "Descartado.",
    );
    await Promise.all([qc.invalidateQueries({ queryKey: chavesCsv.duplicados }), qc.invalidateQueries({ queryKey: chavesPlanilha.editais })]);
  }

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Chip tom="info">{MOTIVO[d.motivo]}</Chip>
        <span className="text-muted-foreground">
          {formatarDataHora(d.created_at)} · {pessoas.data?.find((p) => p.id === d.criado_por)?.nome ?? "—"}
          {d.import_batch_id ? " · via importação" : naBase ? " · os dois já estão na planilha" : " · via cadastro"}
        </span>
      </div>
      {o ? (
        <TabelaComparacao
          a={cand}
          b={o}
          rotuloA={naBase ? "Candidato (já na planilha)" : "Candidato (novo)"}
          rotuloB="Original"
          pontos={d.pontos}
          sinais={d.sinais}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          <em>O original não existe mais.</em> Candidato: <strong>{cand.titulo}</strong>
        </p>
      )}
      {nivel >= 2 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={!o || Boolean(acao) || apagaProtegido}
            onClick={() => void decidir("mesclar")}
            title={camposMescla.length ? `Preenche no original: ${camposMescla.map(rotulo).join(", ")}` : "Nada a acrescentar no original"}
          >
            {acao === "mesclar" ? <Loader2 className="animate-spin" /> : <GitMerge />} É o mesmo: mesclar
          </Button>
          <Button size="sm" variant="secondary" disabled={Boolean(acao)} onClick={() => void decidir("manter")}>
            {acao === "manter" ? <Loader2 className="animate-spin" /> : <Split />} Não é o mesmo{naBase ? "" : ": cadastrar"}
          </Button>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={vincular} onChange={(e) => setVincular(e.target.checked)} disabled={!o} />
            é outro ciclo do mesmo edital (vincular ao original)
          </label>
          <Button
            size="sm"
            variant="ghost"
            className="text-ink-danger"
            disabled={Boolean(acao) || apagaProtegido}
            title={apagaProtegido ? "Candidato protegido: só líder e acima excluem." : undefined}
            onClick={() => void decidir("descartar")}
          >
            {acao === "descartar" ? <Loader2 className="animate-spin" /> : <Trash2 />} {naBase ? "Excluir o candidato" : "Descartar"}
          </Button>
          <span className="w-full text-xs text-muted-foreground">
            {o
              ? camposMescla.length
                ? `Mesclar preenche no original: ${camposMescla.map(rotulo).join(", ")}${naBase ? " e exclui o candidato" : ""}.`
                : `O candidato não traz nada que falte no original${naBase ? "; mesclar só exclui o candidato" : ""}.`
              : ""}
          </span>
        </div>
      ) : null}
    </Card>
  );
}
