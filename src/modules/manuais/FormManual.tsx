import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Paperclip, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { FERRAMENTAS } from "@/core/ferramentas";
import { podeConcederEm } from "@/core/modules/visibilidade";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { lerEtiquetas } from "@/modules/kanban/regras";
import { caminhoManual, chavesManuais, SITUACAO_MANUAL_LABEL, tamanhoLegivel, type Manual, type SituacaoManual } from "./dados";

const LIMITE = 50 * 1024 * 1024;

/** Anexar um manual novo (sem `manual`) ou editar um existente (trocar o arquivo cria nova versão). */
export function FormManual({
  manual,
  onFechar,
  equipeInicial,
}: {
  manual?: Manual;
  onFechar: () => void;
  equipeInicial?: string;
}) {
  const { ctx } = useSessao();
  const qc = useQueryClient();
  const { data: pessoas = [] } = usePessoas();
  const [titulo, setTitulo] = useState(manual?.titulo ?? "");
  const [resumo, setResumo] = useState(manual?.resumo ?? "");
  const [tags, setTags] = useState(manual?.tags.join(", ") ?? "");
  const [situacao, setSituacao] = useState<SituacaoManual>(manual?.situacao ?? "publicado");
  const [obrigatorio, setObrigatorio] = useState(manual?.obrigatorio ?? false);
  const [responsavel, setResponsavel] = useState(manual?.responsavel_id ?? ctx.pessoaId);
  const [geral, setGeral] = useState(manual ? manual.escopos.some((e) => e.tipo === "geral") : !equipeInicial);
  const [equipes, setEquipes] = useState<string[]>(
    manual ? manual.escopos.filter((e) => e.tipo === "equipe").map((e) => e.equipe_id!) : equipeInicial ? [equipeInicial] : [],
  );
  const [ferramentas, setFerramentas] = useState<string[]>(
    manual?.escopos.filter((e) => e.tipo === "ferramenta").map((e) => e.ferramenta!) ?? [],
  );
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const alternar = (lista: string[], v: string) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

  async function salvar() {
    setErro(null);
    if (!titulo.trim()) return setErro("Dê um título ao manual.");
    if (!manual && !arquivo) return setErro("Anexe o arquivo do manual.");
    if (!geral && equipes.length === 0 && ferramentas.length === 0) return setErro("Escolha onde o manual aparece.");
    if (arquivo && arquivo.size > LIMITE) return setErro("O arquivo passa de 50 MB.");
    setSalvando(true);
    try {
      const id = manual?.id ?? crypto.randomUUID();
      let dadosArquivo = {};
      if (arquivo) {
        const caminho = caminhoManual(id, arquivo.name);
        const up = await supabase.storage.from("manuais").upload(caminho, arquivo, { contentType: arquivo.type || undefined });
        if (up.error) throw up.error;
        dadosArquivo = {
          arquivo_caminho: caminho,
          arquivo_nome: arquivo.name,
          arquivo_tipo: arquivo.type || null,
          arquivo_tamanho: arquivo.size,
        };
      }
      const campos = {
        titulo: titulo.trim(),
        resumo: resumo.trim(),
        tags: lerEtiquetas(tags),
        situacao,
        obrigatorio,
        responsavel_id: responsavel || null,
        ...dadosArquivo,
      };
      const r = manual
        ? await supabase.from("manuais").update(campos).eq("id", id)
        : await supabase.from("manuais").insert({ id, ...campos });
      if (r.error) throw r.error;

      // Escopos: apaga os retirados e insere os novos.
      const desejados = [
        ...(geral ? [{ tipo: "geral", equipe_id: null, ferramenta: null }] : []),
        ...equipes.map((e) => ({ tipo: "equipe", equipe_id: e, ferramenta: null })),
        ...ferramentas.map((f) => ({ tipo: "ferramenta", equipe_id: null, ferramenta: f })),
      ];
      const chave = (e: { tipo: string; equipe_id: string | null; ferramenta: string | null }) =>
        `${e.tipo}|${e.equipe_id ?? ""}|${e.ferramenta ?? ""}`;
      const atuais = manual?.escopos ?? [];
      const remover = atuais.filter((a) => !desejados.some((d) => chave(d) === chave(a)));
      const inserir = desejados.filter((d) => !atuais.some((a) => chave(a) === chave(d)));
      if (remover.length) {
        const d = await supabase.from("manual_escopos").delete().in("id", remover.map((x) => x.id));
        if (d.error) throw d.error;
      }
      if (inserir.length) {
        const i = await supabase.from("manual_escopos").insert(inserir.map((x) => ({ ...x, manual_id: id })));
        if (i.error) throw i.error;
      }
      await qc.invalidateQueries({ queryKey: chavesManuais.lista });
      void qc.invalidateQueries({ queryKey: ["manuais", "versoes"] });
      onFechar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  // Coordenador só põe manual nas equipes que coordena (a RLS garante o mesmo).
  const equipesPermitidas = ctx.equipes.filter((e) => podeConcederEm(ctx, e.id));

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent largura="max-w-[680px]">
        <DialogHeader>
          <DialogTitle>{manual ? "Editar manual" : "Anexar manual"}</DialogTitle>
          <DialogDescription>
            {manual ? "Trocar o arquivo cria uma nova versão; as anteriores ficam no histórico." : "PDF, Word, planilha, apresentação ou imagem, até 50 MB."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="flex cursor-pointer items-center gap-3 rounded-field border border-dashed border-border p-4 text-sm hover:border-primary">
            {arquivo ? <Paperclip className="size-5 text-primary" /> : <Upload className="size-5 text-muted-foreground" />}
            <span className="min-w-0 flex-1">
              {arquivo ? (
                <>
                  <b>{arquivo.name}</b> <span className="text-muted-foreground">{tamanhoLegivel(arquivo.size)}</span>
                </>
              ) : manual ? (
                <>
                  Atual: <b>{manual.arquivo_nome}</b>. <span className="text-primary">Escolher outro arquivo</span>
                </>
              ) : (
                <span className="text-primary">Escolher arquivo</span>
              )}
            </span>
            <input
              type="file"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setArquivo(f);
                if (f && !titulo) setTitulo(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
              }}
            />
          </label>
          <Campo id="m-titulo" rotulo="Título">
            <Input id="m-titulo" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />
          </Campo>
          <Campo id="m-resumo" rotulo="Resumo">
            <Textarea id="m-resumo" rows={2} value={resumo} maxLength={2000} onChange={(e) => setResumo(e.target.value)} />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="m-tags" rotulo="Tags" ajuda="Separe por vírgula.">
              <Input id="m-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
            </Campo>
            <Campo id="m-resp" rotulo="Responsável">
              <NativeSelect id="m-resp" value={responsavel ?? ""} onChange={(e) => setResponsavel(e.target.value)}>
                <option value="">—</option>
                {pessoas
                  .filter((p) => p.situacao !== "desligado")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
              </NativeSelect>
            </Campo>
            <Campo id="m-sit" rotulo="Situação" ajuda="Rascunho e arquivado só aparecem para quem edita manuais.">
              <NativeSelect id="m-sit" value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoManual)}>
                {(Object.keys(SITUACAO_MANUAL_LABEL) as SituacaoManual[]).map((s) => (
                  <option key={s} value={s}>
                    {SITUACAO_MANUAL_LABEL[s]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <Checkbox checked={obrigatorio} onCheckedChange={(v) => setObrigatorio(v === true)} />
              Leitura obrigatória ("Li e entendi")
            </label>
          </div>

          <fieldset className="space-y-2 rounded-field border border-border p-3">
            <legend className="px-1 text-sm font-semibold">Onde aparece</legend>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={geral} onCheckedChange={(v) => setGeral(v === true)} />
              Geral: todos os funcionários (também em "Meu perfil")
            </label>
            <p className="pt-1 text-xs font-semibold text-muted-foreground">Espaços de equipe</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {ctx.equipes.map((e) => {
                const pode = equipesPermitidas.some((x) => x.id === e.id);
                return (
                  <label key={e.id} className="flex items-center gap-2 text-sm" title={pode ? undefined : "Você não coordena esta equipe"}>
                    <Checkbox
                      disabled={!pode}
                      checked={equipes.includes(e.id)}
                      onCheckedChange={() => setEquipes(alternar(equipes, e.id))}
                    />
                    <span aria-hidden className="size-2 rounded-full" style={{ background: e.cor }} />
                    <span className={pode ? undefined : "text-muted-foreground"}>{e.nome}</span>
                  </label>
                );
              })}
            </div>
            <p className="pt-1 text-xs font-semibold text-muted-foreground">Ferramentas</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {FERRAMENTAS.map((f) => (
                <label key={f.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={ferramentas.includes(f.id)} onCheckedChange={() => setFerramentas(alternar(ferramentas, f.id))} />
                  {f.label}
                </label>
              ))}
            </div>
          </fieldset>

          {erro ? (
            <p role="alert" className="text-sm font-medium text-ink-danger">
              {erro}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando}>
            {salvando ? "Salvando…" : manual ? "Salvar" : "Anexar manual"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
