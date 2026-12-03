import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Plus, Search, Star, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { cn, formatarData } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Erro, Esqueleto, Vazio } from "@/components/ui/estados";
import { Input, Textarea } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { limparUrl } from "./regras";

export interface Coluna {
  chave: string;
  rotulo: string;
  tipo: "texto" | "longo" | "url" | "data" | "numero" | "estrelas";
  largura: number;
  obrigatorio?: boolean;
}

type Linha = Record<string, unknown> & { id: string };

/** Tabela editável simples (Embaixadas, HUBs). Operador cria e edita; gestão exclui. */
export function TabelaSimples({
  tabela,
  titulo,
  colunas,
  ordem,
  nivel,
}: {
  tabela: "embaixadas" | "hubs";
  titulo: string;
  colunas: Coluna[];
  ordem: string;
  nivel: number;
}) {
  const qc = useQueryClient();
  const consulta = useQuery({
    queryKey: [tabela],
    queryFn: async () => {
      const { data, error } = await supabase.from(tabela).select("*").order(ordem);
      if (error) throw error;
      return (data ?? []) as Linha[];
    },
  });
  const [busca, setBusca] = useState("");
  const [nova, setNova] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: [tabela] });
  const termo = busca.trim().toLowerCase();
  const linhas = (consulta.data ?? []).filter(
    (l) => !termo || colunas.some((c) => String(l[c.chave] ?? "").toLowerCase().includes(termo)),
  );

  async function salvar(id: string, chave: string, v: unknown) {
    const col = colunas.find((c) => c.chave === chave)!;
    const { error } = await supabase.from(tabela).update({ [chave]: normalizar(col, v) }).eq("id", id);
    if (error) toast.error(mensagemErro(error));
    await recarregar();
  }

  if (consulta.error) return <Erro erro={consulta.error} tentar={() => void consulta.refetch()} />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input aria-label={`Buscar em ${titulo}`} placeholder="Buscar" className="w-72 pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <span className="text-sm text-muted-foreground">{linhas.length} registros</span>
        {nivel >= 2 ? (
          <Button className="ml-auto" onClick={() => setNova(true)}>
            <Plus /> Adicionar
          </Button>
        ) : null}
      </div>
      <Card className="overflow-auto">
        <table className="w-max min-w-full text-sm">
          <thead className="bg-surface-2 text-left text-xs font-semibold text-muted-foreground">
            <tr>
              {colunas.map((c) => (
                <th key={c.chave} scope="col" style={{ minWidth: c.largura }} className="px-3 py-2.5">
                  {c.rotulo}
                </th>
              ))}
              {nivel >= 3 ? <th className="w-10"><span className="sr-only">Excluir</span></th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {consulta.isLoading ? (
              <tr>
                <td colSpan={colunas.length + 1} className="p-3">
                  <Esqueleto className="h-24 w-full" />
                </td>
              </tr>
            ) : (
              linhas.map((l) => (
                <tr key={l.id} className="align-top hover:bg-surface-2/60">
                  {colunas.map((c) => (
                    <CelulaSimples key={c.chave} c={c} valor={l[c.chave]} editavel={nivel >= 2} onSalvar={(v) => salvar(l.id, c.chave, v)} />
                  ))}
                  {nivel >= 3 ? (
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        aria-label="Excluir"
                        className="rounded p-1.5 text-muted-foreground hover:bg-surface hover:text-ink-danger"
                        onClick={async () => {
                          if (!confirm("Excluir este registro?")) return;
                          const { error } = await supabase.from(tabela).delete().eq("id", l.id);
                          if (error) toast.error(mensagemErro(error));
                          await recarregar();
                        }}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
        {!consulta.isLoading && linhas.length === 0 ? (
          <div className="p-6">
            <Vazio titulo={consulta.data?.length ? "Nada com essa busca." : `Nenhum registro em ${titulo} ainda.`} />
          </div>
        ) : null}
      </Card>
      {nova ? <NovoRegistro tabela={tabela} titulo={titulo} colunas={colunas} onFechar={() => setNova(false)} onSalvo={recarregar} /> : null}
    </div>
  );
}

function normalizar(c: Coluna, v: unknown) {
  if (v === "" || v === undefined) return null;
  if (c.tipo === "numero" || c.tipo === "estrelas") return v === null ? null : Number(v);
  if (c.tipo === "url") return limparUrl(String(v)) || null;
  return typeof v === "string" ? v.trim() || null : v;
}

function Estrelas({ valor, onChange }: { valor: number; onChange?: (v: number) => void }) {
  return (
    <span className="inline-flex" role={onChange ? "radiogroup" : undefined} aria-label={`Prioridade ${valor} de 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          role={onChange ? "radio" : undefined}
          aria-checked={onChange ? valor === n : undefined}
          aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
          onClick={() => onChange?.(valor === n ? 0 : n)}
          className="p-0.5 disabled:cursor-default"
        >
          <Star className={cn("size-4", n <= valor ? "fill-current text-ink-attention" : "text-border")} />
        </button>
      ))}
    </span>
  );
}

function CelulaSimples({ c, valor, editavel, onSalvar }: { c: Coluna; valor: unknown; editavel: boolean; onSalvar: (v: unknown) => void }) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  if (c.tipo === "estrelas")
    return (
      <td className="px-3 py-2">
        <Estrelas valor={Number(valor ?? 0)} onChange={editavel ? (v) => onSalvar(v) : undefined} />
      </td>
    );
  if (editando) {
    const fechar = () => {
      setEditando(false);
      if (rascunho !== String(valor ?? "")) onSalvar(rascunho);
    };
    const props = {
      autoFocus: true,
      value: rascunho,
      onBlur: fechar,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Escape") setEditando(false);
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          fechar();
        }
      },
    };
    return (
      <td className="px-1.5 py-1" style={{ minWidth: c.largura }}>
        {c.tipo === "longo" ? (
          <Textarea rows={3} {...props} onChange={(e) => setRascunho(e.target.value)} />
        ) : (
          <Input type={c.tipo === "data" ? "date" : c.tipo === "numero" ? "number" : "text"} {...props} onChange={(e) => setRascunho(e.target.value)} />
        )}
      </td>
    );
  }
  const texto = valor === null || valor === undefined || valor === "" ? null : c.tipo === "data" ? formatarData(String(valor)) : String(valor);
  return (
    <td
      tabIndex={editavel ? 0 : undefined}
      onClick={() => {
        if (!editavel) return;
        setRascunho(String(valor ?? ""));
        setEditando(true);
      }}
      onKeyDown={(e) => {
        if (editavel && e.key === "Enter") {
          setRascunho(String(valor ?? ""));
          setEditando(true);
        }
      }}
      style={{ maxWidth: c.largura }}
      className={cn("px-3 py-2", c.tipo === "longo" ? "whitespace-pre-wrap" : "truncate", editavel && "cursor-text focus:outline focus:outline-2 focus:outline-primary")}
    >
      {texto === null ? (
        <span className="text-muted-foreground">—</span>
      ) : c.tipo === "url" ? (
        <a href={/^https?:\/\//.test(texto) ? texto : `https://${texto}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-primary hover:underline">
          {texto.replace(/^https?:\/\//, "")}
        </a>
      ) : (
        texto
      )}
    </td>
  );
}

function NovoRegistro({
  tabela,
  titulo,
  colunas,
  onFechar,
  onSalvo,
}: {
  tabela: "embaixadas" | "hubs";
  titulo: string;
  colunas: Coluna[];
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [v, setV] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const faltando = colunas.filter((c) => c.obrigatorio && !v[c.chave]?.trim());

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (faltando.length) return;
    setSalvando(true);
    const linha = Object.fromEntries(colunas.map((c) => [c.chave, normalizar(c, v[c.chave])]));
    const { error } = await supabase.from(tabela).insert(linha);
    setSalvando(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Registro adicionado.");
    onSalvo();
    onFechar();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent largura="max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Adicionar em {titulo}</DialogTitle>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {colunas.map((c) => (
              <div key={c.chave} className={c.tipo === "longo" ? "sm:col-span-2" : undefined}>
                <Campo id={`n-${c.chave}`} rotulo={`${c.rotulo}${c.obrigatorio ? " *" : ""}`}>
                  {c.tipo === "estrelas" ? (
                    <Estrelas valor={Number(v[c.chave] ?? 0)} onChange={(n) => setV({ ...v, [c.chave]: String(n) })} />
                  ) : c.tipo === "longo" ? (
                    <Textarea id={`n-${c.chave}`} rows={3} value={v[c.chave] ?? ""} onChange={(e) => setV({ ...v, [c.chave]: e.target.value })} />
                  ) : (
                    <Input
                      id={`n-${c.chave}`}
                      type={c.tipo === "data" ? "date" : c.tipo === "numero" ? "number" : "text"}
                      value={v[c.chave] ?? ""}
                      onChange={(e) => setV({ ...v, [c.chave]: e.target.value })}
                    />
                  )}
                </Campo>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando || faltando.length > 0}>
              {salvando ? <Loader2 className="animate-spin" /> : null} Adicionar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const COLUNAS_EMBAIXADAS: Coluna[] = [
  { chave: "pais_org", rotulo: "País/Organização", tipo: "texto", largura: 200, obrigatorio: true },
  { chave: "site", rotulo: "Site Oficial", tipo: "url", largura: 220 },
  { chave: "foco", rotulo: "Foco Principal", tipo: "longo", largura: 240 },
  { chave: "programas", rotulo: "Programas de Cooperação", tipo: "longo", largura: 260 },
  { chave: "potencial", rotulo: "Potencial para Editais", tipo: "longo", largura: 220 },
  { chave: "prioridade", rotulo: "Prioridade", tipo: "estrelas", largura: 120 },
  { chave: "pesquisador", rotulo: "Pesquisador", tipo: "texto", largura: 140 },
];

export const COLUNAS_HUBS: Coluna[] = [
  { chave: "nome", rotulo: "Nome", tipo: "texto", largura: 180, obrigatorio: true },
  { chave: "site", rotulo: "Site", tipo: "url", largura: 220 },
  { chave: "contato", rotulo: "Contato", tipo: "texto", largura: 180 },
  { chave: "extracao", rotulo: "Extração", tipo: "texto", largura: 120 },
  { chave: "resumo", rotulo: "Resumo", tipo: "longo", largura: 280 },
  { chave: "data_verificacao", rotulo: "Data de Verificação", tipo: "data", largura: 150 },
  { chave: "qtd_extraidos", rotulo: "Quantos Extraídos", tipo: "numero", largura: 140 },
];
