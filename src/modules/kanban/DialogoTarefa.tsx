import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Handshake, MessageSquare, Paperclip, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { Equipe, Pessoa } from "@/lib/dominio";
import { cn, formatarDataHora } from "@/lib/utils";
import type { ContextoAcesso } from "@/core/modules/types";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Campo, Label } from "@/components/ui/label";
import { ChipPrazo, SeloAprovacao } from "./CartaoTarefa";
import {
  abrirAnexo,
  chavesKanban,
  executar,
  STATUS_APROVACAO_LABEL,
  URGENCIA_LABEL,
  useAprovacoesDaTarefa,
  useComentarios,
  type Anexo,
  type Quadro,
  type Subtarefa,
  type Tarefa,
  type TipoAprovacao,
  type Urgencia,
} from "./dados";
import { caminhoAnexo, hojeSP, lerEtiquetas } from "./regras";

const nivel = (ctx: ContextoAcesso, equipe: string | null) => (equipe ? (ctx.niveis[equipe] ?? 0) : 0);

export function DialogoTarefa({
  tarefaId,
  quadro,
  equipeQuadroId,
  pessoas,
  equipes,
  ctx,
  onFechar,
}: {
  tarefaId: string;
  quadro: Quadro;
  equipeQuadroId: string;
  pessoas: Pessoa[];
  equipes: Equipe[];
  ctx: ContextoAcesso;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const tarefa = quadro.tarefas.find((t) => t.id === tarefaId);
  const subs = quadro.subtarefas.filter((s) => s.tarefa_id === tarefaId);
  const [novaSub, setNovaSub] = useState("");
  const [formAprovacao, setFormAprovacao] = useState(false);
  const [formColab, setFormColab] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesKanban.quadro(equipeQuadroId) });

  if (!tarefa) {
    return (
      <Dialog open onOpenChange={(o) => !o && onFechar()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tarefa não encontrada</DialogTitle>
            <DialogDescription>Ela pode ter sido excluída ou você não tem acesso à equipe dela.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  const ehDona = tarefa.equipe_id === equipeQuadroId;
  const nivelDona = nivel(ctx, tarefa.equipe_id);
  const podeEditar = Math.max(nivelDona, nivel(ctx, tarefa.equipe_colab_id)) >= 2;
  const podeMoverColuna = ehDona && nivelDona >= 2;
  const podeGerirTarefa = nivelDona >= 2;
  const equipeDona = equipes.find((e) => e.id === tarefa.equipe_id);
  const equipeColab = equipes.find((e) => e.id === tarefa.equipe_colab_id);
  const coluna = quadro.colunas.find((c) => c.id === tarefa.coluna_id);
  const ativos = pessoas.filter((p) => p.situacao !== "desligado");

  async function atualizar(patch: Partial<Tarefa>) {
    await executar(supabase.from("tarefas").update(patch).eq("id", tarefaId));
    void recarregar();
  }
  async function atualizarSub(id: string, patch: Partial<Subtarefa>) {
    await executar(supabase.from("subtarefas").update(patch).eq("id", id));
    void recarregar();
  }
  async function adicionarSub() {
    const titulo = novaSub.trim();
    if (!titulo) return;
    const ok = await executar(
      supabase.from("subtarefas").insert({ tarefa_id: tarefaId, titulo, posicao: (subs.at(-1)?.posicao ?? 0) + 1 }),
    );
    if (ok) setNovaSub("");
    void recarregar();
  }
  async function excluir() {
    if (!confirm(`Excluir a tarefa "${tarefa!.titulo}"? Isso não pode ser desfeito.`)) return;
    if (await executar(supabase.from("tarefas").delete().eq("id", tarefaId), "Tarefa excluída.")) {
      void recarregar();
      onFechar();
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent largura="max-w-[800px]">
        <DialogHeader>
          <DialogTitle className="sr-only">Tarefa: {tarefa.titulo}</DialogTitle>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {equipeDona ? (
              <Chip>
                <span aria-hidden className="size-2 rounded-full" style={{ background: equipeDona.cor }} /> {equipeDona.nome}
              </Chip>
            ) : null}
            {equipeColab ? (
              <Chip tom="ciano">
                <Handshake /> com {equipeColab.nome}
              </Chip>
            ) : null}
            <SeloAprovacao situacao={tarefa.situacao_aprovacao} />
            {tarefa.prazo ? <ChipPrazo prazo={tarefa.prazo} hoje={hojeSP()} concluida={Boolean(tarefa.concluida_em)} /> : null}
          </div>
          <Input
            aria-label="Título da tarefa"
            defaultValue={tarefa.titulo}
            disabled={!podeEditar}
            maxLength={200}
            className="h-auto border-0 px-0 py-1 font-display text-xl font-bold shadow-none focus-visible:ring-0 disabled:opacity-100"
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== tarefa.titulo) void atualizar({ titulo: v });
            }}
          />
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-[1fr_15rem]">
          <div className="min-w-0 space-y-6">
            <Campo id="descricao" rotulo="Descrição">
              <Textarea
                id="descricao"
                rows={4}
                disabled={!podeEditar}
                defaultValue={tarefa.descricao}
                placeholder="Detalhes da tarefa…"
                onBlur={(e) => e.target.value !== tarefa.descricao && void atualizar({ descricao: e.target.value })}
              />
            </Campo>

            <section className="space-y-2" aria-labelledby="titulo-subtarefas">
              <h3 id="titulo-subtarefas" className="font-sans text-sm font-semibold">
                Subtarefas <span className="num text-muted-foreground">({subs.filter((s) => s.feita).length}/{subs.length})</span>
              </h3>
              {subs.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-field border border-border bg-surface-2/60 p-2">
                  <Checkbox
                    aria-label={`Marcar "${s.titulo}" como feita`}
                    disabled={!podeEditar}
                    checked={s.feita}
                    onCheckedChange={(v) => void atualizarSub(s.id, { feita: v === true })}
                  />
                  <Input
                    aria-label="Título da subtarefa"
                    defaultValue={s.titulo}
                    disabled={!podeEditar}
                    className={cn("h-8 min-w-[8rem] flex-1 border-0 bg-transparent shadow-none", s.feita && "text-muted-foreground line-through")}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== s.titulo) void atualizarSub(s.id, { titulo: v });
                    }}
                  />
                  <NativeSelect
                    aria-label="Responsável da subtarefa"
                    disabled={!podeEditar}
                    className="h-8 w-32 text-xs"
                    value={s.responsavel_id ?? ""}
                    onChange={(e) => void atualizarSub(s.id, { responsavel_id: e.target.value || null })}
                  >
                    <option value="">Sem responsável</option>
                    {ativos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    aria-label="Prioridade da subtarefa"
                    disabled={!podeEditar || !ehDona}
                    className="h-8 w-28 text-xs"
                    value={s.prioridade_id ?? ""}
                    onChange={(e) => void atualizarSub(s.id, { prioridade_id: e.target.value || null })}
                  >
                    <option value="">Sem prioridade</option>
                    {quadro.prioridades.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </NativeSelect>
                  {podeEditar ? (
                    <button
                      type="button"
                      aria-label={`Excluir subtarefa "${s.titulo}"`}
                      className="p-1 text-muted-foreground hover:text-ink-danger"
                      onClick={async () => {
                        await executar(supabase.from("subtarefas").delete().eq("id", s.id));
                        void recarregar();
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              {podeEditar ? (
                <div className="flex gap-2">
                  <Input
                    aria-label="Nova subtarefa"
                    value={novaSub}
                    onChange={(e) => setNovaSub(e.target.value)}
                    placeholder="Nova subtarefa"
                    onKeyDown={(e) => e.key === "Enter" && void adicionarSub()}
                  />
                  <Button variant="secondary" size="icon" aria-label="Adicionar subtarefa" onClick={() => void adicionarSub()}>
                    <Plus />
                  </Button>
                </div>
              ) : subs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sem subtarefas.</p>
              ) : null}
            </section>

            <HistoricoEsteira tarefaId={tarefaId} pessoas={pessoas} />
            <Comentarios tarefaId={tarefaId} pessoas={pessoas} ctx={ctx} />
          </div>

          <div className="space-y-4">
            <Campo id="coluna" rotulo="Coluna">
              <NativeSelect
                id="coluna"
                disabled={!podeMoverColuna}
                value={tarefa.coluna_id ?? ""}
                onChange={(e) => void atualizar({ coluna_id: e.target.value })}
              >
                {!ehDona ? <option value="">Quadro de {equipeDona?.nome ?? "outra equipe"}</option> : null}
                {ehDona
                  ? quadro.colunas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))
                  : null}
              </NativeSelect>
            </Campo>
            <Campo id="prioridade" rotulo="Prioridade">
              <NativeSelect
                id="prioridade"
                disabled={!podeEditar || !ehDona}
                value={tarefa.prioridade_id ?? ""}
                onChange={(e) => void atualizar({ prioridade_id: e.target.value || null })}
              >
                <option value="">Sem prioridade</option>
                {quadro.prioridades.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="responsavel" rotulo="Responsável">
              <NativeSelect
                id="responsavel"
                disabled={!podeEditar}
                value={tarefa.responsavel_id ?? ""}
                onChange={(e) => void atualizar({ responsavel_id: e.target.value || null })}
              >
                <option value="">Sem responsável</option>
                {ativos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="prazo" rotulo="Prazo">
              <Input
                id="prazo"
                type="date"
                disabled={!podeEditar}
                defaultValue={tarefa.prazo ?? ""}
                onBlur={(e) => (e.target.value || null) !== tarefa.prazo && void atualizar({ prazo: e.target.value || null })}
              />
            </Campo>
            <Campo id="etiquetas" rotulo="Etiquetas" ajuda="Separe por vírgula.">
              <Input
                id="etiquetas"
                disabled={!podeEditar}
                defaultValue={tarefa.etiquetas.join(", ")}
                onBlur={(e) => {
                  const novas = lerEtiquetas(e.target.value);
                  if (novas.join("|") !== tarefa.etiquetas.join("|")) void atualizar({ etiquetas: novas });
                }}
              />
            </Campo>
            {coluna?.concluida && tarefa.concluida_em ? (
              <p className="text-xs text-muted-foreground">Concluída em {formatarDataHora(tarefa.concluida_em)}</p>
            ) : null}

            {podeEditar ? (
              <div className="space-y-2 border-t border-border pt-4">
                <Button className="w-full" disabled={tarefa.situacao_aprovacao === "pendente"} onClick={() => setFormAprovacao(true)}>
                  <Send />
                  {tarefa.situacao_aprovacao === "pendente" ? "Aguardando a diretoria" : "Enviar para aprovação"}
                </Button>
                {podeGerirTarefa ? (
                  <Button className="w-full" variant="secondary" onClick={() => setFormColab(true)}>
                    <Handshake /> Solicitar colaboração
                  </Button>
                ) : null}
                {podeGerirTarefa ? (
                  <Button className="w-full" variant="destructive-text" onClick={() => void excluir()}>
                    <Trash2 /> Excluir tarefa
                  </Button>
                ) : null}
              </div>
            ) : (
              <p className="border-t border-border pt-4 text-xs text-muted-foreground">
                Você tem acesso de leitura nesta equipe: pode ver e comentar.
              </p>
            )}
          </div>
        </div>

        {formAprovacao ? (
          <FormAprovacao
            tarefaId={tarefaId}
            onFechar={(enviada) => {
              setFormAprovacao(false);
              if (enviada) {
                void recarregar();
                void qc.invalidateQueries({ queryKey: chavesKanban.aprovacoes });
              }
            }}
          />
        ) : null}
        {formColab ? (
          <FormColaboracao
            tarefa={tarefa}
            equipes={equipes.filter((e) => e.ativa && e.id !== tarefa.equipe_id && e.id !== tarefa.equipe_colab_id)}
            onFechar={() => setFormColab(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function HistoricoEsteira({ tarefaId, pessoas }: { tarefaId: string; pessoas: Pessoa[] }) {
  const { data = [] } = useAprovacoesDaTarefa(tarefaId);
  if (data.length === 0) return null;
  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "—";
  return (
    <section className="space-y-2" aria-labelledby="titulo-esteira">
      <h3 id="titulo-esteira" className="font-sans text-sm font-semibold">
        Esteira de aprovação
      </h3>
      <ul className="space-y-2">
        {data.map((a) => (
          <li key={a.id} className="rounded-field border border-border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tom={a.status === "pendente" ? "aviso" : a.status === "aprovada" || a.status === "decidida" ? "sucesso" : a.status === "ajustes" ? "atencao" : "perigo"}>
                {STATUS_APROVACAO_LABEL[a.status]}
              </Chip>
              <span className="text-xs text-muted-foreground">
                {a.tipo === "decisao" ? "Decisão" : "Aprovação"} · enviada por {nome(a.solicitado_por)} em {formatarDataHora(a.created_at)}
              </span>
            </div>
            {a.opcao_escolhida ? <p className="mt-2">Opção escolhida: <b>{a.opcao_escolhida}</b></p> : null}
            {a.parecer ? (
              <p className="mt-2 whitespace-pre-wrap rounded-md bg-surface-2 p-2">
                <b>Parecer de {nome(a.decidido_por)}:</b> {a.parecer}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Comentarios({ tarefaId, pessoas, ctx }: { tarefaId: string; pessoas: Pessoa[]; ctx: ContextoAcesso }) {
  const qc = useQueryClient();
  const { data = [], isLoading } = useComentarios(tarefaId);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: chavesKanban.comentarios(tarefaId) });

  async function enviar() {
    const t = texto.trim();
    if (!t) return;
    setEnviando(true);
    const ok = await executar(supabase.from("tarefa_comentarios").insert({ tarefa_id: tarefaId, texto: t.slice(0, 4000) }));
    setEnviando(false);
    if (ok) setTexto("");
    void recarregar();
  }

  return (
    <section className="space-y-3" aria-labelledby="titulo-comentarios">
      <h3 id="titulo-comentarios" className="flex items-center gap-1.5 font-sans text-sm font-semibold">
        <MessageSquare className="size-4" /> Comentários <span className="num text-muted-foreground">({data.length})</span>
      </h3>
      {isLoading ? null : (
        <ul className="space-y-3">
          {data.map((c) => {
            const autor = pessoas.find((p) => p.id === c.autor_id);
            return (
              <li key={c.id} className="flex gap-2.5">
                <Avatar nome={autor?.nome ?? "?"} foto={autor?.foto_url} cor={autor?.cor} tamanho={28} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs">
                    <b>{autor?.nome ?? "Pessoa removida"}</b>{" "}
                    <span className="text-muted-foreground">{formatarDataHora(c.created_at)}</span>
                    {c.autor_id === ctx.pessoaId ? (
                      <button
                        type="button"
                        className="ml-2 text-muted-foreground hover:text-ink-danger"
                        onClick={async () => {
                          if (!confirm("Apagar este comentário?")) return;
                          await executar(supabase.from("tarefa_comentarios").delete().eq("id", c.id));
                          void recarregar();
                        }}
                      >
                        apagar
                      </button>
                    ) : null}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm">{c.texto}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="space-y-2">
        <Textarea
          aria-label="Novo comentário"
          rows={2}
          value={texto}
          maxLength={4000}
          placeholder="Escreva um comentário…"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void enviar();
          }}
        />
        <div className="flex justify-end">
          <Button size="sm" variant="secondary" disabled={!texto.trim() || enviando} onClick={() => void enviar()}>
            Comentar
          </Button>
        </div>
      </div>
    </section>
  );
}

function FormAprovacao({ tarefaId, onFechar }: { tarefaId: string; onFechar: (enviada: boolean) => void }) {
  const [tipo, setTipo] = useState<TipoAprovacao>("aprovacao");
  const [contexto, setContexto] = useState("");
  const [opcoes, setOpcoes] = useState<string[]>(["", ""]);
  const [urgencia, setUrgencia] = useState<Urgencia>("normal");
  const [prazo, setPrazo] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    setErro(null);
    if (contexto.trim().length < 3) return setErro("Explique o que a diretoria precisa avaliar.");
    const opcoesLimpas = opcoes.map((o) => o.trim()).filter(Boolean);
    if (tipo === "decisao" && opcoesLimpas.length < 2) return setErro("Uma decisão precisa de pelo menos duas opções.");
    const grande = arquivos.find((f) => f.size > 20 * 1024 * 1024);
    if (grande) return setErro(`"${grande.name}" passa de 20 MB.`);
    setEnviando(true);
    const anexos: Anexo[] = [];
    for (const f of arquivos) {
      const caminho = caminhoAnexo(tarefaId, f.name);
      const { error } = await supabase.storage.from("anexos").upload(caminho, f);
      if (error) {
        setEnviando(false);
        return setErro(`Não foi possível anexar "${f.name}". Tente de novo.`);
      }
      anexos.push({ nome: f.name, caminho, tamanho: f.size });
    }
    const ok = await executar(
      supabase.from("aprovacoes").insert({
        tarefa_id: tarefaId,
        tipo,
        contexto: contexto.trim().slice(0, 4000),
        opcoes: tipo === "decisao" ? opcoesLimpas : [],
        urgencia,
        prazo_desejado: prazo || null,
        anexos,
      }),
      "Enviado para a esteira da diretoria.",
    );
    setEnviando(false);
    if (ok) onFechar(true);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar para a diretoria</DialogTitle>
          <DialogDescription>Direção e PM decidem. Você acompanha em Kanban → Aprovações.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-semibold">O que você precisa?</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["aprovacao", "Aprovação", "Sim ou não, com parecer"],
                  ["decisao", "Decisão", "Escolher entre opções"],
                ] as const
              ).map(([v, rotulo, desc]) => (
                <label
                  key={v}
                  className={cn(
                    "cursor-pointer rounded-field border p-3 text-sm",
                    tipo === v ? "border-primary bg-primary/[.06]" : "border-border",
                  )}
                >
                  <input type="radio" name="tipo" value={v} checked={tipo === v} onChange={() => setTipo(v)} className="sr-only" />
                  <span className="block font-semibold">{rotulo}</span>
                  <span className="block text-xs text-muted-foreground">{desc}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Campo id="contexto" rotulo="Contexto">
            <Textarea
              id="contexto"
              rows={5}
              maxLength={4000}
              value={contexto}
              placeholder="O que deve ser avaliado e por quê."
              onChange={(e) => setContexto(e.target.value)}
            />
          </Campo>
          {tipo === "decisao" ? (
            <div className="space-y-2">
              <Label>Opções</Label>
              {opcoes.map((o, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    aria-label={`Opção ${i + 1}`}
                    value={o}
                    maxLength={200}
                    placeholder={`Opção ${i + 1}`}
                    onChange={(e) => setOpcoes(opcoes.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                  {opcoes.length > 2 ? (
                    <Button variant="ghost" size="icon" aria-label={`Remover opção ${i + 1}`} onClick={() => setOpcoes(opcoes.filter((_, j) => j !== i))}>
                      <X />
                    </Button>
                  ) : null}
                </div>
              ))}
              {opcoes.length < 6 ? (
                <Button variant="secondary" size="sm" onClick={() => setOpcoes([...opcoes, ""])}>
                  <Plus /> Opção
                </Button>
              ) : null}
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <Campo id="urgencia" rotulo="Urgência">
              <NativeSelect id="urgencia" value={urgencia} onChange={(e) => setUrgencia(e.target.value as Urgencia)}>
                {(Object.keys(URGENCIA_LABEL) as Urgencia[]).map((u) => (
                  <option key={u} value={u}>
                    {URGENCIA_LABEL[u]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="prazo-desejado" rotulo="Precisa até">
              <Input id="prazo-desejado" type="date" min={hojeSP()} value={prazo} onChange={(e) => setPrazo(e.target.value)} />
            </Campo>
          </div>
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-field border border-dashed border-border p-3 text-sm text-muted-foreground hover:border-primary hover:text-primary">
              <Paperclip className="size-4" /> Anexar arquivos
              <input
                type="file"
                multiple
                className="sr-only"
                onChange={(e) => {
                  setArquivos([...arquivos, ...Array.from(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </label>
            {arquivos.map((f, i) => (
              <div key={i} className="flex items-center justify-between rounded-md bg-surface-2 px-2 py-1 text-xs">
                <span className="truncate">{f.name}</span>
                <button type="button" aria-label={`Remover ${f.name}`} onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))}>
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
          {erro ? (
            <p role="alert" className="text-sm font-medium text-ink-danger">
              {erro}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onFechar(false)}>
            Cancelar
          </Button>
          <Button onClick={() => void enviar()} disabled={enviando}>
            <Send /> {enviando ? "Enviando…" : "Enviar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FormColaboracao({ tarefa, equipes, onFechar }: { tarefa: Tarefa; equipes: Equipe[]; onFechar: () => void }) {
  const [destino, setDestino] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function enviar() {
    if (!destino) return toast.error("Escolha a equipe.");
    setEnviando(true);
    const ok = await executar(
      supabase.from("colaboracoes").insert({
        tarefa_id: tarefa.id,
        equipe_origem_id: tarefa.equipe_id,
        equipe_destino_id: destino,
        mensagem: mensagem.trim().slice(0, 1000),
      }),
      "Pedido enviado. O líder e a coordenação da equipe foram avisados.",
    );
    setEnviando(false);
    if (ok) onFechar();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Solicitar colaboração</DialogTitle>
          <DialogDescription>
            Se a equipe aceitar, a tarefa aparece no quadro dela também, e quem opera lá pode editá-la.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Campo id="equipe-destino" rotulo="Equipe">
            <NativeSelect id="equipe-destino" value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Selecione</option>
              {equipes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </NativeSelect>
          </Campo>
          <Campo id="mensagem-colab" rotulo="Mensagem">
            <Textarea id="mensagem-colab" rows={4} maxLength={1000} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
          </Campo>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button onClick={() => void enviar()} disabled={enviando}>
            Enviar pedido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lista de anexos de uma solicitação (usada na esteira). */
export function ListaAnexos({ anexos }: { anexos: Anexo[] }) {
  if (!anexos.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {anexos.map((f) => (
        <button
          key={f.caminho}
          type="button"
          onClick={() => void abrirAnexo(f.caminho)}
          className="flex items-center gap-1 rounded-field border border-border px-2 py-1 text-xs hover:border-primary hover:text-primary"
        >
          <Paperclip className="size-3.5" /> {f.nome}
        </button>
      ))}
    </div>
  );
}

export const linkTarefa = (id: string) => `/kanban/quadro?tarefa=${id}`;
export function LinkTarefa({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Link to={linkTarefa(id)} className="hover:underline">
      {children}
    </Link>
  );
}
