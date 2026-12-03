import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CAMPOS } from "./dados";
import { chavesCsv, useMapeamentos, usePerfisExportacao } from "./dadosCsv";
import { CAMPO_MAPEADO_LABEL, COLUNAS_PLATAFORMA, type CampoMapeado, type ColunaPerfil, type PerfilExportacao } from "./plataforma";

async function rodar(p: PromiseLike<{ error: unknown }>) {
  const { error } = await p;
  if (error) toast.error(mensagemErro(error));
  return !error;
}

/** Tradução das listas internas para o vocabulário da plataforma. Sem linha = vai como está. */
export function Mapeamentos({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const { data: maps = [] } = useMapeamentos();
  const [campo, setCampo] = useState<CampoMapeado>("leis_incentivo");
  const [interno, setInterno] = useState("");
  const [plataforma, setPlataforma] = useState("");
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesCsv.mapeamentos });
  const doCampo = maps.filter((m) => m.campo === campo);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mapeamentos para a plataforma</CardTitle>
        <CardDescription>
          Lista interna → vocabulário da plataforma HipGlobal, usado na exportação e, ao contrário, na importação. Valor sem
          mapeamento vai como está. <strong>Suposição</strong> = ainda não confirmado com a plataforma.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <NativeSelect aria-label="Campo da plataforma" value={campo} onChange={(e) => setCampo(e.target.value as CampoMapeado)}>
          {(Object.keys(CAMPO_MAPEADO_LABEL) as CampoMapeado[]).map((c) => (
            <option key={c} value={c}>
              {CAMPO_MAPEADO_LABEL[c]} ({maps.filter((m) => m.campo === c).length})
            </option>
          ))}
        </NativeSelect>
        <ul className="divide-y divide-border rounded-field border border-border">
          {doCampo.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {m.valor_interno} <span className="text-muted-foreground">→</span> <strong>{m.valor_plataforma}</strong>
              </span>
              {m.suposicao ? <Chip tom="aviso">suposição</Chip> : null}
              {podeEditar ? (
                <>
                  <Switch
                    rotulo={`Confirmado: ${m.valor_interno}`}
                    checked={!m.suposicao}
                    onCheckedChange={async (v) => {
                      await rodar(supabase.from("mapeamentos_plataforma").update({ suposicao: !v }).eq("id", m.id));
                      await recarregar();
                    }}
                  />
                  <button
                    type="button"
                    aria-label={`Excluir mapeamento ${m.valor_interno}`}
                    className="rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-ink-danger"
                    onClick={async () => {
                      await rodar(supabase.from("mapeamentos_plataforma").delete().eq("id", m.id));
                      await recarregar();
                    }}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </>
              ) : null}
            </li>
          ))}
          {doCampo.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">Sem mapeamentos: os valores vão como estão.</li> : null}
        </ul>
        {podeEditar ? (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!interno.trim() || !plataforma.trim()) return;
              const ok = await rodar(
                supabase
                  .from("mapeamentos_plataforma")
                  .upsert({ campo, valor_interno: interno.trim(), valor_plataforma: plataforma.trim(), suposicao: false }, { onConflict: "campo,valor_interno" }),
              );
              if (ok) {
                setInterno("");
                setPlataforma("");
              }
              await recarregar();
            }}
          >
            <Input aria-label="Valor interno" placeholder="Valor interno (ex.: Rouanet)" className="w-48" value={interno} onChange={(e) => setInterno(e.target.value)} />
            <Input aria-label="Valor na plataforma" placeholder="Na plataforma (ex.: Lei Rouanet)" className="w-56" value={plataforma} onChange={(e) => setPlataforma(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!interno.trim() || !plataforma.trim()}>
              <Plus /> Mapear
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

const ORIGENS = [
  { grupo: "Regras da plataforma", itens: COLUNAS_PLATAFORMA.map((c) => ({ v: `plat.${c}`, r: c })) },
  { grupo: "Valor da Planilha Mãe", itens: CAMPOS.map((c) => ({ v: `campo.${c.chave}`, r: c.rotulo })) },
];

/** Perfis de exportação: colunas, ordem, delimitador, BOM e formato de data. */
export function PerfisExportacao({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const { data: perfis = [] } = usePerfisExportacao();
  const [id, setId] = useState("");
  const perfil = perfis.find((p) => p.id === id) ?? perfis[0];
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesCsv.perfisExp });
  const salvar = async (campos: Partial<PerfilExportacao>) => {
    if (!perfil) return;
    await rodar(supabase.from("perfis_exportacao").update(campos).eq("id", perfil.id));
    await recarregar();
  };
  const colunas = (fn: (c: ColunaPerfil[]) => ColunaPerfil[]) => perfil && void salvar({ colunas: fn([...perfil.colunas]) });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Perfis de exportação</CardTitle>
          <CardDescription>"Plataforma HipGlobal" é o padrão (23 colunas na ordem da plataforma). Perfis do sistema não são apagados.</CardDescription>
        </div>
        {podeEditar ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              const nome = prompt("Nome do novo perfil (copia as colunas do perfil aberto):")?.trim();
              if (!nome || !perfil) return;
              const { data, error } = await supabase
                .from("perfis_exportacao")
                .insert({ nome, colunas: perfil.colunas, delimitador: perfil.delimitador, bom: perfil.bom, formato_data: perfil.formato_data })
                .select("id")
                .single();
              if (error) return toast.error(mensagemErro(error));
              await recarregar();
              setId((data as { id: string }).id);
            }}
          >
            <Plus /> Perfil
          </Button>
        ) : null}
      </CardHeader>
      {perfil ? (
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <NativeSelect aria-label="Perfil" className="w-64" value={perfil.id} onChange={(e) => setId(e.target.value)}>
              {perfis.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Delimitador" className="w-36" disabled={!podeEditar} value={perfil.delimitador} onChange={(e) => void salvar({ delimitador: e.target.value as PerfilExportacao["delimitador"] })}>
              <option value=",">Vírgula</option>
              <option value=";">Ponto e vírgula</option>
              <option value={"\t"}>Tab</option>
            </NativeSelect>
            <NativeSelect aria-label="Formato de data" className="w-40" disabled={!podeEditar} value={perfil.formato_data} onChange={(e) => void salvar({ formato_data: e.target.value as "iso" | "br" })}>
              <option value="iso">AAAA-MM-DD</option>
              <option value="br">dd/mm/aaaa</option>
            </NativeSelect>
            <label className="flex items-center gap-2 text-sm">
              <Switch rotulo="UTF-8 com BOM" checked={perfil.bom} disabled={!podeEditar} onCheckedChange={(v) => void salvar({ bom: v })} /> UTF-8 com BOM
            </label>
            {podeEditar && !perfil.sistema ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-ink-danger"
                onClick={async () => {
                  if (!confirm(`Excluir o perfil "${perfil.nome}"?`)) return;
                  await rodar(supabase.from("perfis_exportacao").delete().eq("id", perfil.id));
                  setId("");
                  await recarregar();
                }}
              >
                <Trash2 /> Excluir perfil
              </Button>
            ) : null}
          </div>
          <ol className="max-h-80 divide-y divide-border overflow-auto rounded-field border border-border">
            {perfil.colunas.map((c, i) => (
              <li key={`${c.origem}-${i}`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className="w-6 text-right tabular-nums text-muted-foreground">{i + 1}</span>
                {podeEditar ? (
                  <>
                    <Input
                      aria-label={`Cabeçalho da coluna ${i + 1}`}
                      className="h-8 w-48"
                      defaultValue={c.cabecalho}
                      onBlur={(e) => e.target.value.trim() && e.target.value !== c.cabecalho && colunas((cs) => cs.map((x, j) => (j === i ? { ...x, cabecalho: e.target.value.trim() } : x)))}
                    />
                    <NativeSelect aria-label={`Origem da coluna ${i + 1}`} className="h-8 flex-1" value={c.origem} onChange={(e) => colunas((cs) => cs.map((x, j) => (j === i ? { ...x, origem: e.target.value } : x)))}>
                      {ORIGENS.map((g) => (
                        <optgroup key={g.grupo} label={g.grupo}>
                          {g.itens.map((o) => (
                            <option key={o.v} value={o.v}>
                              {o.r}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </NativeSelect>
                    <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => colunas((cs) => ([cs[i - 1], cs[i]] = [cs[i]!, cs[i - 1]!], cs))} className="rounded p-1 text-muted-foreground hover:bg-surface-2 disabled:invisible">
                      <ArrowUp className="size-4" />
                    </button>
                    <button type="button" aria-label="Descer" disabled={i === perfil.colunas.length - 1} onClick={() => colunas((cs) => ([cs[i], cs[i + 1]] = [cs[i + 1]!, cs[i]!], cs))} className="rounded p-1 text-muted-foreground hover:bg-surface-2 disabled:invisible">
                      <ArrowDown className="size-4" />
                    </button>
                    <button type="button" aria-label="Remover coluna" onClick={() => colunas((cs) => cs.filter((_, j) => j !== i))} className="rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-ink-danger">
                      <Trash2 className="size-4" />
                    </button>
                  </>
                ) : (
                  <span>
                    {c.cabecalho} <span className="text-muted-foreground">← {c.origem}</span>
                  </span>
                )}
              </li>
            ))}
          </ol>
          {podeEditar ? (
            <Button size="sm" variant="secondary" onClick={() => colunas((cs) => [...cs, { cabecalho: "nova_coluna", origem: "campo.titulo" }])}>
              <Plus /> Coluna
            </Button>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
