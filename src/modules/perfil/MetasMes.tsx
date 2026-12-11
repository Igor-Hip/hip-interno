// Metas do mês no perfil: uma linha por categoria (editais, submissões, posts, relatórios...).
// Editais contam sozinhos (criados à mão no sistema); as demais somam o progresso lançado.
// Definir meta e lançar progresso: líder de equipe em diante, nunca nas próprias metas (RLS).
import { useState, type FormEvent } from "react";
import { Loader2, Plus, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { mensagemErro } from "@/lib/erros";
import { formatarData } from "@/lib/utils";
import { calcularPeriodo, formatarPeriodo } from "@/lib/periodos";
import { hojeSP } from "@/modules/kanban/regras";
import { usePessoas } from "@/core/data/org";
import { useMetricasPessoas } from "@/core/data/metricas";
import {
  inicioMes,
  metaVigente,
  useCategoriasMeta,
  useExcluirProgresso,
  useLancarProgresso,
  useMetasPessoas,
  usePodeLiderar,
  useProgressoMetas,
  useSalvarMeta,
  type CategoriaMeta,
} from "@/core/data/metas";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Dialogo = { tipo: "meta" | "progresso"; categoria?: string } | null;

export function MetasMes({ pessoaId, nome }: { pessoaId: string; nome: string }) {
  const mes = calcularPeriodo("mes");
  const categorias = useCategoriasMeta();
  const metas = useMetasPessoas();
  const progresso = useProgressoMetas(pessoaId, mes);
  const metricas = useMetricasPessoas(mes, [pessoaId]);
  const lidera = usePodeLiderar(pessoaId);
  const { data: pessoas = [] } = usePessoas();
  const excluir = useExcluirProgresso();
  const [dialogo, setDialogo] = useState<Dialogo>(null);

  const m = metricas.data?.[0];
  const podeLancar = lidera.data === true;
  if ([categorias, metas, progresso, metricas, lidera].some((q) => q.isLoading)) return null;
  // Sem acompanhar nem liderar a pessoa, não há o que mostrar.
  if (!m && !podeLancar) return null;

  const ativas = (categorias.data ?? []).filter((c) => c.ativa);
  const realizado = (c: CategoriaMeta) =>
    c.automatica === "editais_manuais"
      ? (m?.editais_manuais ?? 0)
      : (progresso.data ?? []).filter((p) => p.categoria_id === c.id).reduce((s, p) => s + p.quantidade, 0);
  const linhas = ativas
    .map((c) => ({ c, meta: metaVigente(metas.data ?? [], pessoaId, c.id, mes.de), feito: realizado(c) }))
    .filter((l) => l.meta || l.feito);
  const lancamentos = progresso.data ?? [];
  const nomeCat = (id: string) => ativas.find((c) => c.id === id)?.nome ?? "—";
  const nomePessoa = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "—";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Metas do mês</CardTitle>
        <CardDescription>{formatarPeriodo(mes)}.</CardDescription>
        {podeLancar ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={() => setDialogo({ tipo: "progresso" })}>
              <Plus /> Adicionar progresso
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDialogo({ tipo: "meta" })}>
              <Target /> Definir meta
            </Button>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {linhas.length === 0 ? (
          <p className="text-muted-foreground">Nenhuma meta definida para este mês.</p>
        ) : (
          linhas.map(({ c, meta, feito }) => {
            const pct = meta && meta.alvo > 0 ? Math.min(100, Math.round((feito / meta.alvo) * 100)) : null;
            return (
              <div key={c.id}>
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="font-semibold">
                    {c.nome}
                    {c.automatica ? <span className="ml-1 text-xs font-normal text-muted-foreground">(automático)</span> : null}
                  </span>
                  <span className="num">
                    <span className="font-display text-lg font-bold">{feito}</span>
                    <span className="text-muted-foreground"> / {meta ? meta.alvo : "sem meta"}</span>
                  </span>
                </div>
                {pct != null ? (
                  <div
                    role="progressbar"
                    aria-label={`Progresso da meta de ${c.nome}`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div className={`h-full rounded-full ${pct >= 100 ? "bg-ink-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                  </div>
                ) : null}
              </div>
            );
          })
        )}

        {m ? (
          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-3">
            <span className="font-semibold">Interações no mês</span>
            <span className="num font-display text-lg font-bold">{m.interacoes}</span>
          </div>
        ) : null}

        {lancamentos.length ? (
          <details className="border-t border-border pt-3">
            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
              Lançamentos do mês ({lancamentos.length})
            </summary>
            <ul className="mt-2 space-y-1.5">
              {lancamentos.map((l) => (
                <li key={l.id} className="flex items-start justify-between gap-2 text-xs">
                  <span>
                    <span className="num font-semibold">{l.quantidade > 0 ? `+${l.quantidade}` : l.quantidade}</span> {nomeCat(l.categoria_id)} ·{" "}
                    {formatarData(l.dia)} · por {nomePessoa(l.criado_por)}
                    {l.observacao ? <span className="block text-muted-foreground">{l.observacao}</span> : null}
                  </span>
                  {podeLancar ? (
                    <Button
                      size="icon-sm"
                      variant="destructive-text"
                      aria-label="Excluir lançamento"
                      disabled={excluir.isPending}
                      onClick={() =>
                        excluir.mutate(l.id, {
                          onSuccess: () => toast.success("Lançamento excluído."),
                          onError: (e) => toast.error(mensagemErro(e)),
                        })
                      }
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </CardContent>

      {podeLancar && dialogo?.tipo === "meta" ? (
        <DialogoMeta
          fechar={() => setDialogo(null)}
          pessoaId={pessoaId}
          nome={nome}
          categorias={ativas}
          atual={(cat) => metaVigente(metas.data ?? [], pessoaId, cat, mes.de)?.alvo}
        />
      ) : null}
      {podeLancar && dialogo?.tipo === "progresso" ? (
        <DialogoProgresso fechar={() => setDialogo(null)} pessoaId={pessoaId} nome={nome} categorias={ativas.filter((c) => !c.automatica)} />
      ) : null}
    </Card>
  );
}

function DialogoMeta(props: {
  fechar: () => void;
  pessoaId: string;
  nome: string;
  categorias: CategoriaMeta[];
  atual: (categoria: string) => number | undefined;
}) {
  const [categoria, setCategoria] = useState(props.categorias[0]?.id ?? "");
  const [alvo, setAlvo] = useState(() => String(props.atual(props.categorias[0]?.id ?? "") ?? ""));
  const salvar = useSalvarMeta();
  const desde = inicioMes(hojeSP());

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const n = Number(alvo);
    if (!categoria || alvo.trim() === "" || !Number.isInteger(n) || n < 0) {
      toast.error("Escolha a categoria e informe um número inteiro.");
      return;
    }
    try {
      await salvar.mutateAsync({ pessoa_id: props.pessoaId, categoria_id: categoria, alvo: n, vigente_desde: desde });
      toast.success("Meta salva.");
      props.fechar();
    } catch (err) {
      toast.error(mensagemErro(err));
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && props.fechar()}>
      <DialogContent>
        <form onSubmit={enviar}>
          <DialogHeader>
            <DialogTitle>Meta mensal · {props.nome}</DialogTitle>
            <DialogDescription>
              Vale a partir de {desde.slice(5, 7)}/{desde.slice(0, 4)} e se repete nos meses seguintes até ser alterada.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Campo id="meta-categoria" rotulo="Categoria">
              <NativeSelect
                id="meta-categoria"
                value={categoria}
                onChange={(e) => {
                  setCategoria(e.target.value);
                  setAlvo(String(props.atual(e.target.value) ?? ""));
                }}
              >
                {props.categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="meta-alvo" rotulo="Quantidade por mês">
              <Input id="meta-alvo" type="number" min={0} step={1} inputMode="numeric" value={alvo} onChange={(e) => setAlvo(e.target.value)} required />
            </Campo>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={props.fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? <Loader2 className="animate-spin" /> : null} Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DialogoProgresso(props: { fechar: () => void; pessoaId: string; nome: string; categorias: CategoriaMeta[] }) {
  const hoje = hojeSP();
  const [categoria, setCategoria] = useState(props.categorias[0]?.id ?? "");
  const [quantidade, setQuantidade] = useState("1");
  const [dia, setDia] = useState(hoje);
  const [observacao, setObservacao] = useState("");
  const lancar = useLancarProgresso();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const n = Number(quantidade);
    if (!categoria || !Number.isInteger(n) || n === 0) {
      toast.error("Escolha a categoria e informe uma quantidade inteira diferente de zero.");
      return;
    }
    try {
      await lancar.mutateAsync({ pessoa_id: props.pessoaId, categoria_id: categoria, quantidade: n, dia, observacao: observacao.trim() || null });
      toast.success("Progresso lançado.");
      props.fechar();
    } catch (err) {
      toast.error(mensagemErro(err));
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && props.fechar()}>
      <DialogContent>
        <form onSubmit={enviar}>
          <DialogHeader>
            <DialogTitle>Adicionar progresso · {props.nome}</DialogTitle>
            <DialogDescription>Editais contam sozinhos; aqui entram as demais categorias. Use número negativo para corrigir.</DialogDescription>
          </DialogHeader>
          {props.categorias.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">Nenhuma categoria com lançamento manual.</p>
          ) : (
            <div className="grid gap-4 py-4 sm:grid-cols-2">
              <Campo id="prog-categoria" rotulo="Categoria">
                <NativeSelect id="prog-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                  {props.categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </NativeSelect>
              </Campo>
              <Campo id="prog-qtd" rotulo="Quantidade">
                <Input id="prog-qtd" type="number" step={1} inputMode="numeric" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} required />
              </Campo>
              <Campo id="prog-dia" rotulo="Dia">
                <Input id="prog-dia" type="date" value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} />
              </Campo>
              <Campo id="prog-obs" rotulo="Observação (opcional)">
                <Input id="prog-obs" maxLength={300} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
              </Campo>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={props.fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={lancar.isPending || props.categorias.length === 0}>
              {lancar.isPending ? <Loader2 className="animate-spin" /> : null} Lançar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
