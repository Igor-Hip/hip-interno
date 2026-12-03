import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ChevronRight, CircleAlert, Columns2, CopyCheck, Loader2, Lock, Trash2 } from "lucide-react";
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
import { chavesCsv, detectarDuplicados, itemDeteccao, type Candidato } from "./dadosCsv";
import { ChipPontuacao, CompararComCadastrado } from "./Comparar";
import { SINAL_LABEL, type Sinal } from "./duplicidade";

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
  const [suspeitas, setSuspeitas] = useState<Candidato[] | null>(null);
  const [comparando, setComparando] = useState<Candidato | null>(null);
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
    const { id: _id, created_at: _c, updated_at: _u, situacao: _s, created_by: _cb, ...resto } = dados as Partial<Edital> & {
      chave_site?: string;
      titulo_norm?: string;
      dominio?: string;
    };
    // colunas geradas pelo banco
    delete resto.chave_site;
    delete resto.titulo_norm;
    delete resto.dominio;
    return resto;
  };

  const alto = suspeitas?.some((s) => s.nivel === "alto") ?? false;
  const podeIgnorar = !alto || nivel >= 3;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setTentou(true);
    if (erros.length || travado) return;
    if (onLocal) {
      onLocal(prepararEdital(completarValores(valores)));
      onFechar();
      return;
    }
    // Detector de duplicados por pontuação: no cadastro, e na edição quando muda o que identifica o edital.
    const mudouIdentidade =
      !edital ||
      edital.titulo !== valores.titulo ||
      (edital.site ?? "") !== (valores.site ?? "") ||
      (edital.pdf_urls ?? []).join() !== (valores.pdf_urls ?? []).join();
    if (mudouIdentidade) {
      setSalvando(true);
      try {
        const achados = await detectarDuplicados([itemDeteccao(0, prepararEdital(completarValores(valores)), edital?.id)]);
        if (achados.length) {
          setSuspeitas(achados);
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
    const s = suspeitas?.[0];
    if (!s) return;
    setSalvando(true);
    const { error } = await supabase.from("editais_duplicados").insert({
      dados: dadosParaGravar(),
      original_id: s.original_id,
      motivo: "pontuacao",
      pontos: s.pontos,
      sinais: s.sinais,
    });
    setSalvando(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Enviado para revisão na aba Duplicados.");
    await qc.invalidateQueries({ queryKey: chavesCsv.duplicados });
    onFechar();
  }

  async function gravar(distintos: string[] = []) {
    setSalvando(true);
    try {
      const resto = dadosParaGravar();
      const r = edital
        ? await supabase.from("editais").update(resto).eq("id", edital.id).select("id").single()
        : await supabase.from("editais").insert(resto).select("id").single();
      if (r.error) throw r.error;
      // "Não é o mesmo": o detector não volta a acusar esses pares.
      for (const outro of distintos) {
        const { error } = await supabase.rpc("marcar_distintos", { p_a: r.data.id, p_b: outro });
        if (error) throw error;
      }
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
          {suspeitas ? (
            <div role="alert" className={cn("space-y-3 rounded-field border p-3 text-sm", alto ? "border-danger/40 bg-danger/10" : "border-warning/40 bg-warning/10")}>
              <p className="flex items-start gap-2">
                <CopyCheck className={cn("mt-0.5 size-4 shrink-0", alto ? "text-ink-danger" : "text-ink-warning")} />
                <span>
                  {alto ? "Este edital muito provavelmente já foi inserido." : "Este edital pode já ter sido inserido."} Compare antes de
                  {edital ? " salvar" : " cadastrar"}:
                </span>
              </p>
              <ul className="space-y-1.5">
                {suspeitas.map((s) => (
                  <li key={s.original_id} className="flex flex-wrap items-center gap-2">
                    <ChipPontuacao pontos={s.pontos} alto={s.nivel === "alto"} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{s.original_titulo}</span>
                    <span className="text-xs text-muted-foreground">{Object.keys(s.sinais).map((k) => SINAL_LABEL[k as Sinal]).join(" · ")}</span>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setComparando(s)}>
                      <Columns2 /> Comparar
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                {!edital ? (
                  <Button type="button" size="sm" disabled={salvando} onClick={() => void enviarParaDuplicados()}>
                    Enviar para revisão (Duplicados)
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={salvando || !podeIgnorar}
                  title={podeIgnorar ? undefined : "Pontuação alta: só líder e acima confirmam que não é o mesmo. Envie para revisão."}
                  onClick={() => void gravar(suspeitas.map((s) => s.original_id))}
                >
                  Não é o mesmo, {edital ? "salvar" : "cadastrar"}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSuspeitas(null)}>
                  Voltar e revisar
                </Button>
              </div>
            </div>
          ) : null}
          {comparando ? (
            <CompararComCadastrado
              novo={valores}
              id={comparando.original_id}
              rotuloA={edital ? "Este edital (editado)" : "Novo"}
              onFechar={() => setComparando(null)}
            />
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
              <Button type="submit" disabled={salvando || travado || Boolean(suspeitas)}>
                {salvando ? <Loader2 className="animate-spin" /> : null} {onLocal ? "Aplicar correção" : edital ? "Salvar" : "Cadastrar"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

