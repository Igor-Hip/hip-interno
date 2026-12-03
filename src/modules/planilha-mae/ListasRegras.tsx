import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Carregando } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CAMPOS, chavesPlanilha, NOME_LISTA, useListas, useRegras, type ItemLista, type NomeLista } from "./dados";
import type { AcaoRegra, Regra } from "./regras";

const ACAO_LABEL: Record<AcaoRegra, string> = {
  obrigatorio: "é obrigatório",
  padrao: "recebe o padrão",
  exigir_valor: "precisa ser",
  evitar_valor: "não deveria ser",
};

/** Listas e regras de preenchimento da Planilha Mãe. Gestão (3) edita; os demais só consultam. */
export function ListasRegras({ podeEditar }: { podeEditar: boolean }) {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Listas podeEditar={podeEditar} />
      <div className="space-y-6">
        <Regras podeEditar={podeEditar} />
        <Card>
          <CardHeader>
            <CardTitle>Mapeamentos para a plataforma</CardTitle>
            <CardDescription>
              Tradução das listas internas para os vocabulários da plataforma HipGlobal (ex.: "Rouanet" → "Lei Rouanet"). Chega com
              a importação e exportação de CSV (fase 6), assim que a plataforma mandar as listas válidas.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}

async function rodar(p: PromiseLike<{ error: unknown }>) {
  const { error } = await p;
  if (error) {
    toast.error(mensagemErro(error));
    return false;
  }
  return true;
}

function Listas({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const { data: itens = [], isLoading } = useListas();
  const [lista, setLista] = useState<NomeLista>("categoria");
  const [novo, setNovo] = useState("");
  const daLista = itens.filter((i) => i.lista === lista);
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesPlanilha.listas });

  async function adicionar() {
    const valor = novo.trim();
    if (!valor) return;
    if (daLista.some((i) => i.valor.toLowerCase() === valor.toLowerCase())) return toast.error("Esse valor já existe na lista.");
    const ordem = Math.max(0, ...daLista.map((i) => i.ordem)) + 1;
    if (await rodar(supabase.from("listas").insert({ lista, valor, ordem }))) setNovo("");
    await recarregar();
  }

  async function mover(i: ItemLista, dir: -1 | 1) {
    const vizinho = daLista[daLista.indexOf(i) + dir];
    if (!vizinho) return;
    await rodar(supabase.from("listas").update({ ordem: vizinho.ordem }).eq("id", i.id));
    await rodar(supabase.from("listas").update({ ordem: i.ordem === vizinho.ordem ? i.ordem + dir : i.ordem }).eq("id", vizinho.id));
    await recarregar();
  }

  return (
    <Card className="self-start">
      <CardHeader>
        <CardTitle>Listas</CardTitle>
        <CardDescription>Alimentam o formulário, a grade e o importador. Desativar tira da escolha sem apagar dos editais.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <NativeSelect aria-label="Lista" value={lista} onChange={(e) => setLista(e.target.value as NomeLista)}>
          {(Object.keys(NOME_LISTA) as NomeLista[]).map((n) => (
            <option key={n} value={n}>
              {NOME_LISTA[n]} ({itens.filter((i) => i.lista === n).length})
            </option>
          ))}
        </NativeSelect>
        {isLoading ? (
          <Carregando linhas={4} />
        ) : (
          <ul className="divide-y divide-border rounded-field border border-border">
            {daLista.map((i, idx) => (
              <li key={i.id} className={cn("flex items-center gap-2 px-3 py-1.5", !i.ativo && "opacity-60")}>
                <span className="min-w-0 flex-1 truncate text-sm">{i.valor}</span>
                {podeEditar ? (
                  <>
                    <button type="button" aria-label={`Subir ${i.valor}`} disabled={idx === 0} onClick={() => void mover(i, -1)} className="rounded p-1 text-muted-foreground hover:bg-surface-2 disabled:invisible">
                      <ArrowUp className="size-4" />
                    </button>
                    <button type="button" aria-label={`Descer ${i.valor}`} disabled={idx === daLista.length - 1} onClick={() => void mover(i, 1)} className="rounded p-1 text-muted-foreground hover:bg-surface-2 disabled:invisible">
                      <ArrowDown className="size-4" />
                    </button>
                    <Switch
                      rotulo={`${i.valor} ativo`}
                      checked={i.ativo}
                      onCheckedChange={async (v) => {
                        await rodar(supabase.from("listas").update({ ativo: v }).eq("id", i.id));
                        await recarregar();
                      }}
                    />
                  </>
                ) : !i.ativo ? (
                  <span className="text-xs text-muted-foreground">inativo</span>
                ) : null}
              </li>
            ))}
            {daLista.length === 0 ? <li className="px-3 py-3 text-sm text-muted-foreground">Lista vazia.</li> : null}
          </ul>
        )}
        {podeEditar ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void adicionar();
            }}
          >
            <Input aria-label="Novo valor" placeholder="Novo valor" maxLength={120} value={novo} onChange={(e) => setNovo(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!novo.trim()}>
              <Plus /> Adicionar
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

// Campos que as regras podem usar (mesmos nomes do banco).
const CAMPOS_REGRA = [{ chave: "titulo", rotulo: "Título" }, ...CAMPOS.filter((c) => c.chave !== "titulo" && c.chave !== "trt_maior_valor")];
const rotuloCampo = (k: string | null) => CAMPOS_REGRA.find((c) => c.chave === k)?.rotulo ?? k ?? "";

function Regras({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const { data: regras = [], isLoading } = useRegras();
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesPlanilha.regras });
  const atualizar = async (id: string, campos: Partial<Regra>) => {
    await rodar(supabase.from("regras_preenchimento").update(campos).eq("id", id));
    await recarregar();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Regras de preenchimento</CardTitle>
          <CardDescription>Erro impede salvar; aviso só alerta. Valem no formulário, na edição direta da grade e no importador.</CardDescription>
        </div>
        {podeEditar ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await rodar(
                supabase.from("regras_preenchimento").insert({
                  descricao: "Nova regra",
                  campo: "contato",
                  acao: "obrigatorio",
                  severidade: "aviso",
                  ordem: Math.max(0, ...regras.map((r) => r.ordem)) + 1,
                }),
              );
              await recarregar();
            }}
          >
            <Plus /> Regra
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Carregando linhas={4} />
        ) : (
          <ul className="space-y-3">
            {regras.map((r) =>
              podeEditar ? (
                <li key={r.id} className={cn("space-y-2 rounded-field border border-border p-3", !r.ativo && "opacity-60")}>
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label="Mensagem da regra"
                      defaultValue={r.descricao}
                      className="h-9 flex-1 font-semibold"
                      onBlur={(e) => e.target.value !== r.descricao && void atualizar(r.id, { descricao: e.target.value })}
                    />
                    <Switch rotulo="Regra ativa" checked={r.ativo} onCheckedChange={(v) => void atualizar(r.id, { ativo: v })} />
                    <button
                      type="button"
                      aria-label="Excluir regra"
                      className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-ink-danger"
                      onClick={async () => {
                        if (!confirm(`Excluir a regra "${r.descricao}"?`)) return;
                        await rodar(supabase.from("regras_preenchimento").delete().eq("id", r.id));
                        await recarregar();
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Quando</span>
                    <NativeSelect aria-label="Condição: campo" className="h-9 w-40" value={r.quando_campo ?? ""} onChange={(e) => void atualizar(r.id, { quando_campo: e.target.value || null, quando_valor: e.target.value ? r.quando_valor : null })}>
                      <option value="">sempre</option>
                      {CAMPOS_REGRA.map((c) => (
                        <option key={c.chave} value={c.chave}>
                          {c.rotulo}
                        </option>
                      ))}
                    </NativeSelect>
                    {r.quando_campo ? (
                      <>
                        <span className="text-muted-foreground">=</span>
                        <Input aria-label="Condição: valor" className="h-9 w-36" defaultValue={r.quando_valor ?? ""} onBlur={(e) => e.target.value !== (r.quando_valor ?? "") && void atualizar(r.id, { quando_valor: e.target.value || null })} />
                      </>
                    ) : null}
                    <span className="text-muted-foreground">,</span>
                    <NativeSelect aria-label="Campo" className="h-9 w-40" value={r.campo} onChange={(e) => void atualizar(r.id, { campo: e.target.value })}>
                      {CAMPOS_REGRA.map((c) => (
                        <option key={c.chave} value={c.chave}>
                          {c.rotulo}
                        </option>
                      ))}
                    </NativeSelect>
                    <NativeSelect aria-label="Ação" className="h-9 w-40" value={r.acao} onChange={(e) => void atualizar(r.id, { acao: e.target.value as AcaoRegra })}>
                      {(Object.keys(ACAO_LABEL) as AcaoRegra[]).map((a) => (
                        <option key={a} value={a}>
                          {ACAO_LABEL[a]}
                        </option>
                      ))}
                    </NativeSelect>
                    {r.acao !== "obrigatorio" ? (
                      <Input aria-label="Valor" className="h-9 w-28" defaultValue={r.valor ?? ""} onBlur={(e) => e.target.value !== (r.valor ?? "") && void atualizar(r.id, { valor: e.target.value || null })} />
                    ) : null}
                    {r.acao !== "padrao" ? (
                      <NativeSelect aria-label="Gravidade" className="h-9 w-28" value={r.severidade} onChange={(e) => void atualizar(r.id, { severidade: e.target.value as Regra["severidade"] })}>
                        <option value="erro">Erro</option>
                        <option value="aviso">Aviso</option>
                      </NativeSelect>
                    ) : null}
                  </div>
                </li>
              ) : (
                <li key={r.id} className={cn("text-sm", !r.ativo && "line-through opacity-60")}>
                  <span className="font-semibold">{r.descricao}</span>{" "}
                  <span className="text-muted-foreground">
                    ({r.quando_campo ? `quando ${rotuloCampo(r.quando_campo)} = ${r.quando_valor}, ` : ""}
                    {rotuloCampo(r.campo)} {ACAO_LABEL[r.acao]}
                    {r.valor ? ` "${r.valor}"` : ""}
                    {r.acao !== "padrao" ? ` · ${r.severidade}` : ""})
                  </span>
                </li>
              ),
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
