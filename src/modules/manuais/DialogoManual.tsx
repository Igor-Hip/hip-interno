import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, ExternalLink, History, Pencil, RotateCcw, Star } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { ferramentaPorId } from "@/core/ferramentas";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { executar } from "@/modules/kanban/dados";
import { FormManual } from "./FormManual";
import {
  abrirArquivo,
  chavesManuais,
  escreveManuais,
  SITUACAO_MANUAL_LABEL,
  tamanhoLegivel,
  useFavoritos,
  useLeituras,
  useVersoes,
  type Manual,
} from "./dados";

export function DialogoManual({ manual, onFechar }: { manual: Manual; onFechar: () => void }) {
  const { ctx } = useSessao();
  const qc = useQueryClient();
  const escreve = escreveManuais(ctx.cargo, ctx.adminSistema);
  const { data: pessoas = [] } = usePessoas();
  const { data: favoritos } = useFavoritos();
  const { data: leituras = [] } = useLeituras();
  const versoes = useVersoes(manual.id, escreve);
  const [editando, setEditando] = useState(false);
  const nome = (id: string | null) => pessoas.find((p) => p.id === id)?.nome ?? "—";
  const favorito = favoritos?.has(manual.id) ?? false;
  const confirmouAtual = leituras.some((l) => l.manual_id === manual.id && l.versao === manual.versao && l.pessoa_id === ctx.pessoaId);
  const confirmacoes = leituras.filter((l) => l.manual_id === manual.id && l.versao === manual.versao);

  async function alternarFavorito() {
    await executar(
      favorito
        ? supabase.from("manual_favoritos").delete().eq("manual_id", manual.id).eq("pessoa_id", ctx.pessoaId)
        : supabase.from("manual_favoritos").insert({ manual_id: manual.id }),
    );
    void qc.invalidateQueries({ queryKey: chavesManuais.favoritos });
  }
  async function confirmarLeitura() {
    if (await executar(supabase.from("manual_leituras").insert({ manual_id: manual.id, versao: manual.versao }), "Leitura confirmada.")) {
      void qc.invalidateQueries({ queryKey: chavesManuais.leituras });
    }
  }
  async function restaurar(v: { versao: number; arquivo_caminho: string; arquivo_nome: string; arquivo_tipo: string | null; arquivo_tamanho: number | null }) {
    if (!confirm(`Restaurar a versão ${v.versao}? Ela vira a versão ${manual.versao + 1}.`)) return;
    const ok = await executar(
      supabase
        .from("manuais")
        .update({
          arquivo_caminho: v.arquivo_caminho,
          arquivo_nome: v.arquivo_nome,
          arquivo_tipo: v.arquivo_tipo,
          arquivo_tamanho: v.arquivo_tamanho,
        })
        .eq("id", manual.id),
      "Versão restaurada.",
    );
    if (ok) {
      void qc.invalidateQueries({ queryKey: chavesManuais.lista });
      void qc.invalidateQueries({ queryKey: chavesManuais.versoes(manual.id) });
    }
  }

  if (editando) return <FormManual manual={manual} onFechar={() => setEditando(false)} />;

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent largura="max-w-[680px]">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-1.5">
            {manual.situacao !== "publicado" ? <Chip tom="aviso">{SITUACAO_MANUAL_LABEL[manual.situacao]}</Chip> : null}
            {manual.obrigatorio ? <Chip tom="info">Leitura obrigatória</Chip> : null}
            {manual.escopos.map((e) => (
              <Chip key={e.id}>
                {e.tipo === "geral"
                  ? "Geral"
                  : e.tipo === "equipe"
                    ? ctx.equipes.find((x) => x.id === e.equipe_id)?.nome ?? "Equipe"
                    : ferramentaPorId(e.ferramenta ?? "")?.label ?? e.ferramenta}
              </Chip>
            ))}
          </div>
          <DialogTitle>{manual.titulo}</DialogTitle>
          <DialogDescription>
            Versão {manual.versao} · atualizado em {formatarData(manual.updated_at)} · responsável {nome(manual.responsavel_id)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {manual.resumo ? <p className="whitespace-pre-wrap text-sm">{manual.resumo}</p> : null}
          {manual.tags.length ? (
            <div className="flex flex-wrap gap-1">
              {manual.tags.map((t) => (
                <span key={t} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  #{t}
                </span>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 rounded-field border border-border p-3">
            <span className="min-w-0 flex-1 truncate text-sm">
              {manual.arquivo_nome} <span className="text-muted-foreground">{tamanhoLegivel(manual.arquivo_tamanho)}</span>
            </span>
            <Button size="sm" onClick={() => void abrirArquivo(manual.arquivo_caminho)}>
              <ExternalLink /> Abrir
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void abrirArquivo(manual.arquivo_caminho, true, manual.arquivo_nome)}>
              <Download /> Baixar
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void alternarFavorito()} aria-pressed={favorito}>
              <Star className={favorito ? "fill-current text-ink-attention" : undefined} /> {favorito ? "Favorito" : "Favoritar"}
            </Button>
            {manual.obrigatorio ? (
              confirmouAtual ? (
                <Chip tom="sucesso" className="py-1.5">
                  <CheckCircle2 /> Você confirmou a leitura desta versão
                </Chip>
              ) : (
                <Button size="sm" onClick={() => void confirmarLeitura()}>
                  <CheckCircle2 /> Li e entendi
                </Button>
              )
            ) : null}
            {escreve ? (
              <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setEditando(true)}>
                <Pencil /> Editar ou trocar arquivo
              </Button>
            ) : null}
          </div>

          {escreve && manual.obrigatorio ? (
            <section className="space-y-1.5">
              <h3 className="font-sans text-sm font-semibold">
                Confirmaram a versão {manual.versao} <span className="num text-muted-foreground">({confirmacoes.length})</span>
              </h3>
              {confirmacoes.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {confirmacoes.map((l) => (
                    <li key={l.pessoa_id}>
                      <Chip title={formatarDataHora(l.confirmado_em)}>{nome(l.pessoa_id)}</Chip>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Ninguém confirmou ainda.</p>
              )}
            </section>
          ) : null}

          {escreve && (versoes.data?.length ?? 0) > 1 ? (
            <section className="space-y-1.5">
              <h3 className="flex items-center gap-1.5 font-sans text-sm font-semibold">
                <History className="size-4" /> Versões
              </h3>
              <ul className="divide-y divide-border text-sm">
                {versoes.data!.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="num font-semibold">v{v.versao}</span>
                    <span className="min-w-0 flex-1 truncate">{v.arquivo_nome}</span>
                    <span className="text-xs text-muted-foreground">
                      {nome(v.enviado_por)} · {formatarDataHora(v.created_at)}
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => void abrirArquivo(v.arquivo_caminho)}>
                      Abrir
                    </Button>
                    {v.arquivo_caminho !== manual.arquivo_caminho ? (
                      <Button variant="ghost" size="sm" onClick={() => void restaurar(v)}>
                        <RotateCcw /> Restaurar
                      </Button>
                    ) : (
                      <Chip tom="azul">Atual</Chip>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
