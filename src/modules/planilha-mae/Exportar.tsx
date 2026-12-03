import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CircleAlert, Download, Loader2, Pencil, ShieldCheck, TriangleAlert } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { hojeSP } from "@/modules/kanban/regras";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { baixarArquivo, gerarCsv } from "./csv";
import { chavesPlanilha, type Edital } from "./dados";
import { buscarEditais, useMapeamentos, usePerfisExportacao } from "./dadosCsv";
import { FormEdital } from "./FormEdital";
import { linhaExportacao, validarExportacao, type ProblemaExport } from "./plataforma";

type Etapa = "opcoes" | "validado" | "perguntar";

export function Exportar({ nivel, selecionados, onFechar }: { nivel: number; selecionados: string[]; onFechar: () => void }) {
  const qc = useQueryClient();
  const { data: perfis = [] } = usePerfisExportacao();
  const { data: maps = [] } = useMapeamentos();
  const [perfilId, setPerfilId] = useState("");
  const [escopo, setEscopo] = useState<"selecionados" | "filtro">(selecionados.length ? "selecionados" : "filtro");
  const [situacao, setSituacao] = useState<"aberto" | "vencido" | "">("aberto");
  const [subiu, setSubiu] = useState<"" | "nao" | "sim">("nao");
  const [etapa, setEtapa] = useState<Etapa>("opcoes");
  const [ocupado, setOcupado] = useState(false);
  const [editais, setEditais] = useState<Edital[]>([]);
  const [problemas, setProblemas] = useState<ProblemaExport[]>([]);
  const [corrigir, setCorrigir] = useState<Edital | null>(null);
  const [lote, setLote] = useState<{ id: string; n: number } | null>(null);
  const perfil = perfis.find((p) => p.id === perfilId) ?? perfis[0];

  async function validar() {
    if (!perfil) return;
    setOcupado(true);
    try {
      const lista = await buscarEditais(escopo === "selecionados" ? { ids: selecionados } : { situacao, subiu });
      setEditais(lista);
      setProblemas(lista.map((e) => validarExportacao(e, perfil, maps)).filter((p): p is ProblemaExport => Boolean(p)));
      setEtapa("validado");
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  }

  const graves = new Set(problemas.filter((p) => p.grave).map((p) => p.id));
  const validos = editais.filter((e) => !graves.has(e.id));

  async function baixar() {
    if (!perfil || !validos.length) return;
    setOcupado(true);
    try {
      const arquivo = `${perfil.nome.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/-+$/, "")}-${hojeSP()}.csv`;
      const { data, error } = await supabase
        .from("export_batches")
        .insert({
          perfil: perfil.nome,
          filtros: escopo === "selecionados" ? { selecionados: selecionados.length } : { situacao: situacao || "todas", subiu: subiu || "todos" },
          arquivo_nome: arquivo,
          quantidade: validos.length,
          edital_ids: validos.map((e) => e.id),
        })
        .select("id")
        .single();
      if (error) throw error;
      const csv = gerarCsv([perfil.colunas.map((c) => c.cabecalho), ...validos.map((e) => linhaExportacao(e, perfil, maps))], {
        delimitador: perfil.delimitador,
        bom: perfil.bom,
      });
      baixarArquivo(csv, arquivo);
      setLote({ id: (data as { id: string }).id, n: validos.filter((e) => !e.subiu_no_site).length });
      setEtapa("perguntar");
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function marcar() {
    if (!lote) return;
    setOcupado(true);
    const { data, error } = await supabase.rpc("marcar_subiu_no_site", { p_lote: lote.id });
    setOcupado(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success(`${data as number} editais marcados como "Subiu no Site = Sim".`);
    await qc.invalidateQueries({ queryKey: chavesPlanilha.editais });
    onFechar();
  }

  return (
    <>
      <Dialog open={!corrigir} onOpenChange={(v) => !v && onFechar()}>
        <DialogContent largura="max-w-[720px]">
          <DialogHeader>
            <DialogTitle>Exportar CSV</DialogTitle>
            <DialogDescription>
              {etapa === "perguntar" ? "Arquivo baixado." : "Escolha o perfil e o que exportar. Validamos antes de baixar."}
            </DialogDescription>
          </DialogHeader>

          {etapa === "opcoes" ? (
            <div className="space-y-4">
              <Campo id="exp-perfil" rotulo="Perfil">
                <NativeSelect id="exp-perfil" value={perfil?.id ?? ""} onChange={(e) => setPerfilId(e.target.value)}>
                  {perfis.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} ({p.colunas.length} colunas)
                    </option>
                  ))}
                </NativeSelect>
              </Campo>
              <fieldset className="space-y-2 text-sm">
                <legend className="mb-1 font-semibold">O que exportar</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="escopo" checked={escopo === "selecionados"} disabled={!selecionados.length} onChange={() => setEscopo("selecionados")} />
                  Linhas selecionadas na grade ({selecionados.length})
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="escopo" checked={escopo === "filtro"} onChange={() => setEscopo("filtro")} /> Por filtro
                </label>
              </fieldset>
              {escopo === "filtro" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo id="exp-sit" rotulo="Situação">
                    <NativeSelect id="exp-sit" value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)}>
                      <option value="aberto">Abertos</option>
                      <option value="vencido">Vencidos</option>
                      <option value="">Todos</option>
                    </NativeSelect>
                  </Campo>
                  <Campo id="exp-subiu" rotulo="Subiu no Site?">
                    <NativeSelect id="exp-subiu" value={subiu} onChange={(e) => setSubiu(e.target.value as typeof subiu)}>
                      <option value="nao">Ainda não subiu</option>
                      <option value="sim">Já subiu</option>
                      <option value="">Todos</option>
                    </NativeSelect>
                  </Campo>
                </div>
              ) : null}
            </div>
          ) : null}

          {etapa === "validado" ? (
            <div className="space-y-3 text-sm">
              <p className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-ink-success" />
                <span>
                  <strong>{validos.length}</strong> de {editais.length} editais vão no arquivo.
                  {graves.size ? ` ${graves.size} ficam de fora até serem corrigidos.` : ""}
                </span>
              </p>
              {problemas.length ? (
                <ul className="max-h-72 divide-y divide-border overflow-auto rounded-field border border-border">
                  {problemas.map((p) => (
                    <li key={p.id} className="flex items-start gap-2 px-3 py-2">
                      {p.grave ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-ink-danger" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-ink-warning" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{p.titulo}</p>
                        <p className="text-xs text-muted-foreground">{p.mensagens.join("; ")}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Corrigir ${p.titulo}`}
                        className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-primary"
                        onClick={() => setCorrigir(editais.find((e) => e.id === p.id) ?? null)}
                      >
                        <Pencil className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-success">Nenhum problema encontrado.</p>
              )}
              {perfil?.colunas.some((c) => ["plat.proponente", "plat.tipo_prazo", "plat.status"].includes(c.origem)) && maps.some((m) => m.suposicao) ? (
                <p className="rounded-field bg-warning/10 p-2 text-xs text-ink-warning">
                  Há mapeamentos marcados como suposição (Listas e regras → Mapeamentos). Confirme com a plataforma antes de subir.
                </p>
              ) : null}
            </div>
          ) : null}

          {etapa === "perguntar" && lote ? (
            <p className="text-sm">
              {lote.n
                ? `Marcar estes ${lote.n} editais como "Subiu no Site = Sim"? Faça isso só depois de subir o arquivo na plataforma.`
                : "Todos os editais do arquivo já estavam marcados como \"Subiu no Site = Sim\"."}
            </p>
          ) : null}

          <DialogFooter>
            {etapa === "opcoes" ? (
              <>
                <Button variant="ghost" onClick={onFechar}>
                  Cancelar
                </Button>
                <Button disabled={ocupado || !perfil || nivel < 3} onClick={() => void validar()}>
                  {ocupado ? <Loader2 className="animate-spin" /> : null} Validar
                </Button>
              </>
            ) : etapa === "validado" ? (
              <>
                <Button variant="ghost" onClick={() => setEtapa("opcoes")}>
                  Voltar
                </Button>
                <Button disabled={ocupado || !validos.length} onClick={() => void baixar()}>
                  {ocupado ? <Loader2 className="animate-spin" /> : <Download />} Baixar CSV ({validos.length})
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={onFechar}>
                  {lote?.n ? "Agora não" : "Fechar"}
                </Button>
                {lote?.n ? (
                  <Button disabled={ocupado} onClick={() => void marcar()}>
                    {ocupado ? <Loader2 className="animate-spin" /> : null} Marcar {lote.n} como Sim
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {corrigir ? (
        <FormEdital
          edital={corrigir}
          nivel={nivel}
          onFechar={() => {
            setCorrigir(null);
            void validar();
          }}
        />
      ) : null}
    </>
  );
}
