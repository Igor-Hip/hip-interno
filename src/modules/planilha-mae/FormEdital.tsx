import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ChevronRight, CircleAlert, CopyCheck, Loader2, Lock, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { cn } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Campo as CampoForm } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EditorCampo } from "./Campos";
import { campoPorChave, chavesPlanilha, completarValores, prepararEdital, useListas, useRegras, valoresDe, type Edital, type NovoEdital } from "./dados";
import { avaliarRegras, interpretarValor } from "./regras";
import { chavesCsv, detectarDuplicados, type Candidato } from "./dadosCsv";

// Ordem do formulário rápido: obrigatórios e mais usados primeiro; o resto em "Mais detalhes".
const PRINCIPAIS: (keyof Edital)[] = [
  "titulo", "site", "categorias", "deadline", "nacional_inter", "estados", "valor_incentivo", "tipo_incentivo",
  "pj_pf", "leis_incentivo", "hub", "fonte",
];
const DETALHES: (keyof Edital)[] = [
  "descricao", "contato", "subiu_no_site", "paises", "moeda", "valor_minimo", "valor_maximo", "valor_maximo_por_projeto",
  "data_abertura", "restricao_especifica", "requisitos", "criterios_elegibilidade", "processo_participacao", "pdf_urls",
];
const LARGOS = new Set<keyof Edital>(["titulo", "descricao", "requisitos", "criterios_elegibilidade", "processo_participacao", "restricao_especifica"]);

export function FormEdital({
  edital,
  nivel,
  onFechar,
  rascunho,
  titulo,
  onLocal,
}: {
  edital?: Edital;
  nivel: number;
  onFechar: () => void;
  /** valores iniciais (ex.: linha da pré-visualização da importação) */
  rascunho?: NovoEdital;
  titulo?: string;
  /** modo local: devolve os valores corrigidos em vez de gravar no banco */
  onLocal?: (e: NovoEdital) => void;
}) {
  const qc = useQueryClient();
  const { pessoa } = useSessao();
  const { data: listas } = useListas();
  const { data: regras = [] } = useRegras();
  const travado = Boolean(edital?.protegido) && nivel < 3;
  const [maisDetalhes, setMaisDetalhes] = useState(Boolean(edital));
  const [salvando, setSalvando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [suspeita, setSuspeita] = useState<Candidato | null>(null);
  const [f, setF] = useState<NovoEdital>(() =>
    edital
      ? { ...edital }
      : rascunho
        ? { ...rascunho }
        : {
          titulo: "",
          site: "",
          categorias: [],
          estados: [],
          leis_incentivo: [],
          paises: [],
          pdf_urls: [],
          prazo_continuo: false,
          subiu_no_site: false,
          // Fonte = quem cadastrou, quando o nome está na lista.
          fonte: valoresDe(listas, "fonte").find((n) => n.toLowerCase() === pessoa?.nome.toLowerCase()) ?? null,
        },
  );
  const definir = (chave: keyof Edital, v: unknown) => setF((x) => ({ ...x, [chave]: v }));

  const { valores, problemas } = useMemo(() => avaliarRegras(f, regras), [f, regras]);
  const erros = problemas.filter((p) => p.severidade === "erro");
  const avisos = problemas.filter((p) => p.severidade === "aviso");
  const doCampo = (c: keyof Edital) => problemas.filter((p) => p.campo === c);
  const valor = interpretarValor(f.valor_incentivo);

  const dadosParaGravar = () => {
    const dados = prepararEdital(completarValores(valores));
    const { id: _id, created_at: _c, updated_at: _u, situacao: _s, created_by: _cb, ...resto } = dados as Partial<Edital> & { chave_site?: string };
    delete resto.chave_site; // coluna gerada pelo banco
    return resto;
  };

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (erros.length || travado) return;
    if (onLocal) {
      onLocal(prepararEdital(completarValores(valores)));
      onFechar();
      return;
    }
    if (!edital) {
      // Detector de duplicados antes de cadastrar (5.4.5).
      setSalvando(true);
      try {
        const [c] = await detectarDuplicados([{ idx: 0, site: valores.site, titulo: valores.titulo, hub: valores.hub }]);
        if (c) {
          setSuspeita(c);
          return;
        }
      } catch (erro) {
        toast.error(mensagemErro(erro));
        return;
      } finally {
        setSalvando(false);
      }
    }
    await gravar();
  }

  async function enviarParaDuplicados() {
    if (!suspeita) return;
    setSalvando(true);
    const { error } = await supabase.from("editais_duplicados").insert({
      dados: dadosParaGravar(),
      original_id: suspeita.original_id,
      motivo: suspeita.motivo,
      similaridade: suspeita.similaridade,
    });
    setSalvando(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Enviado para a aba Duplicados.");
    await qc.invalidateQueries({ queryKey: chavesCsv.duplicados });
    onFechar();
  }

  async function gravar() {
    setSalvando(true);
    try {
      const resto = dadosParaGravar();
      const r = edital
        ? await supabase.from("editais").update(resto).eq("id", edital.id)
        : await supabase.from("editais").insert(resto);
      if (r.error) throw r.error;
      toast.success(edital ? "Edital atualizado." : "Edital cadastrado.");
      await qc.invalidateQueries({ queryKey: chavesPlanilha.editais });
      onFechar();
    } catch (erro) {
      toast.error(mensagemErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!edital || !confirm(`Excluir "${edital.titulo}"? Fica registrado na auditoria.`)) return;
    const { error } = await supabase.from("editais").delete().eq("id", edital.id);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Edital excluído.");
    await qc.invalidateQueries({ queryKey: chavesPlanilha.editais });
    onFechar();
  }

  const campo = (chave: keyof Edital) => {
    const c = campoPorChave(chave)!;
    const id = `ed-${chave}`;
    const meus = tentou ? doCampo(chave) : doCampo(chave).filter((p) => p.severidade === "aviso");
    return (
      <div key={chave} className={cn(LARGOS.has(chave) && "sm:col-span-2")}>
        <CampoForm id={id} rotulo={c.rotulo}>
          <EditorCampo
            id={id}
            campo={c}
            valor={(f as Partial<Edital>)[chave]}
            continuo={f.prazo_continuo}
            listas={listas}
            onChange={(v) => definir(chave, v)}
            onContinuo={(v) => setF((x) => ({ ...x, prazo_continuo: v, deadline: v ? null : x.deadline }))}
          />
        </CampoForm>
        {chave === "valor_incentivo" && f.valor_incentivo ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Lido como: {valor.maximo !== null ? `${valor.moeda ?? "?"} ${valor.minimo !== null ? `${valor.minimo.toLocaleString("pt-BR")} a ` : ""}${valor.maximo.toLocaleString("pt-BR")}` : "sem número"}
            {valor.obs ? ` · ${valor.obs}` : ""}
          </p>
        ) : null}
        {meus.map((p) => (
          <p key={p.mensagem} className={cn("mt-1 flex items-center gap-1 text-xs", p.severidade === "erro" ? "text-ink-danger" : "text-ink-warning")}>
            {p.severidade === "erro" ? <CircleAlert className="size-3.5" /> : <AlertTriangle className="size-3.5" />} {p.mensagem}
          </p>
        ))}
      </div>
    );
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent largura="max-w-[860px]">
        <DialogHeader>
          <DialogTitle>{titulo ?? (edital ? "Editar edital" : "Novo edital")}</DialogTitle>
          <DialogDescription>
            {travado ? (
              <span className="flex items-center gap-1.5 text-ink-warning">
                <Lock className="size-4" /> Edital protegido (linha antiga da planilha): só líder e acima editam.
              </span>
            ) : (
              "Campos obrigatórios primeiro. Listas e regras vêm de \"Listas e regras\"."
            )}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-5">
          <fieldset disabled={travado} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">{PRINCIPAIS.map(campo)}</div>
            <div>
              <button
                type="button"
                aria-expanded={maisDetalhes}
                onClick={() => setMaisDetalhes((v) => !v)}
                className="flex items-center gap-1.5 text-sm font-semibold text-primary"
              >
                <ChevronRight className={cn("size-4 transition-transform", maisDetalhes && "rotate-90")} /> Mais detalhes (descrição e campos da plataforma)
              </button>
              {maisDetalhes ? <div className="mt-4 grid gap-4 sm:grid-cols-2">{DETALHES.map(campo)}</div> : null}
            </div>
          </fieldset>
          {suspeita ? (
            <div role="alert" className="space-y-3 rounded-field border border-info/40 bg-info/10 p-3 text-sm">
              <p className="flex items-start gap-2">
                <CopyCheck className="mt-0.5 size-4 shrink-0 text-ink-info" />
                <span>
                  Possível duplicado de <strong>{suspeita.original_titulo}</strong> (
                  {suspeita.motivo === "url" ? "mesmo site" : `título ${Math.round(suspeita.similaridade * 100)}% igual no mesmo hub`}).
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" disabled={salvando} onClick={() => void enviarParaDuplicados()}>
                  Enviar para Duplicados
                </Button>
                <Button type="button" size="sm" variant="secondary" disabled={salvando} onClick={() => void gravar()}>
                  Cadastrar mesmo assim
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSuspeita(null)}>
                  Voltar e revisar
                </Button>
              </div>
            </div>
          ) : null}
          {tentou && erros.length ? (
            <p role="alert" className="rounded-field bg-danger/10 p-3 text-sm text-ink-danger">
              Corrija antes de salvar: {erros.map((p) => p.mensagem).join("; ")}.
            </p>
          ) : avisos.length ? (
            <p className="rounded-field bg-warning/10 p-3 text-sm text-ink-warning">Avisos: {avisos.map((p) => p.mensagem).join("; ")}.</p>
          ) : null}
          <DialogFooter className="sm:justify-between">
            {edital && nivel >= 3 && !onLocal ? (
              <Button type="button" variant="ghost" className="text-ink-danger" onClick={() => void excluir()}>
                <Trash2 /> Excluir
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onFechar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={salvando || travado || Boolean(suspeita)}>
                {salvando ? <Loader2 className="animate-spin" /> : null} {onLocal ? "Aplicar correção" : edital ? "Salvar" : "Cadastrar"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

