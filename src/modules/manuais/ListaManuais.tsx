import { useState } from "react";
import { BookOpen, FileText, Star } from "lucide-react";
import { formatarData } from "@/lib/utils";
import { Chip } from "@/components/ui/chip";
import { Vazio } from "@/components/ui/estados";
import { DialogoManual } from "./DialogoManual";
import { tamanhoLegivel, useFavoritos, useLeituras, type Manual } from "./dados";
import { useSessao } from "@/core/auth/AuthProvider";

/** Lista compacta de manuais (perfil, espaço da equipe). Clique abre o detalhe. */
export function ListaManuais({ manuais, vazio = "Nenhum manual por aqui ainda." }: { manuais: Manual[]; vazio?: string }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const { data: favoritos } = useFavoritos();
  const { data: leituras = [] } = useLeituras();
  const { ctx } = useSessao();
  const manual = manuais.find((m) => m.id === aberto);

  if (manuais.length === 0) return <Vazio titulo={vazio} icone={<BookOpen className="size-8" />} />;
  return (
    <>
      <ul className="divide-y divide-border">
        {manuais.map((m) => {
          const pendente =
            m.obrigatorio && !leituras.some((l) => l.manual_id === m.id && l.versao === m.versao && l.pessoa_id === ctx.pessoaId);
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setAberto(m.id)}
                className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-field px-2 py-2.5 text-left hover:bg-surface-2"
              >
                <FileText className="mt-0.5 size-5 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{m.titulo}</span>
                    {favoritos?.has(m.id) ? <Star className="size-3.5 fill-current text-ink-attention" aria-label="favorito" /> : null}
                    {pendente ? <Chip tom="aviso">Leitura obrigatória</Chip> : null}
                  </span>
                  {m.resumo ? <span className="block truncate text-xs text-muted-foreground">{m.resumo}</span> : null}
                  <span className="block text-[11px] text-muted-foreground">
                    v{m.versao} · {formatarData(m.updated_at)} {m.arquivo_tamanho ? `· ${tamanhoLegivel(m.arquivo_tamanho)}` : ""}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {manual ? <DialogoManual manual={manual} onFechar={() => setAberto(null)} /> : null}
    </>
  );
}
