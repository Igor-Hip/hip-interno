import { useMemo, useState } from "react";
import { BookOpen, FileText, Plus, Search, Star } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { useSessao } from "@/core/auth/AuthProvider";
import { FERRAMENTAS, ferramentaPorId } from "@/core/ferramentas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { DialogoManual } from "./DialogoManual";
import { FormManual } from "./FormManual";
import {
  escreveManuais,
  SITUACAO_MANUAL_LABEL,
  tamanhoLegivel,
  useFavoritos,
  useLeituras,
  useManuais,
  type Manual,
  type SituacaoManual,
} from "./dados";

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export default function Pagina() {
  const { ctx } = useSessao();
  const escreve = escreveManuais(ctx.cargo);
  const { data: manuais = [], isLoading, error, refetch } = useManuais();
  const { data: favoritos } = useFavoritos();
  const { data: leituras = [] } = useLeituras();
  const [busca, setBusca] = useState("");
  const [escopo, setEscopo] = useState("");
  const [situacao, setSituacao] = useState<SituacaoManual | "">(escreve ? "" : "publicado");
  const [soFavoritos, setSoFavoritos] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);

  const todasTags = useMemo(() => [...new Set(manuais.flatMap((m) => m.tags))].sort((a, b) => a.localeCompare(b, "pt-BR")), [manuais]);

  const termo = normalizar(busca.trim());
  const visiveis = manuais.filter((m) => {
    if (situacao && m.situacao !== situacao) return false;
    if (soFavoritos && !favoritos?.has(m.id)) return false;
    if (tag && !m.tags.includes(tag)) return false;
    if (escopo) {
      const [tipo, valor] = escopo.split(":");
      if (
        !m.escopos.some(
          (e) => e.tipo === tipo && (tipo === "geral" || e.equipe_id === valor || e.ferramenta === valor),
        )
      )
        return false;
    }
    if (termo && !normalizar(`${m.titulo} ${m.resumo} ${m.tags.join(" ")} ${m.arquivo_nome}`).includes(termo)) return false;
    return true;
  });
  const manual = manuais.find((m) => m.id === aberto);

  return (
    <div>
      <PageHeader
        rotulo="Geral"
        titulo="Manuais"
        descricao="Procedimentos e guias da HIP. Os de equipe aparecem também no espaço de cada equipe."
        acoes={
          escreve ? (
            <Button onClick={() => setNovo(true)}>
              <Plus /> Anexar manual
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input aria-label="Buscar manual" placeholder="Buscar por título, resumo ou tag" className="w-72 pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <NativeSelect aria-label="Onde aparece" className="w-56" value={escopo} onChange={(e) => setEscopo(e.target.value)}>
          <option value="">Todos os escopos</option>
          <option value="geral:">Geral</option>
          <optgroup label="Equipes">
            {ctx.equipes.map((e) => (
              <option key={e.id} value={`equipe:${e.id}`}>
                {e.nome}
              </option>
            ))}
          </optgroup>
          <optgroup label="Ferramentas">
            {FERRAMENTAS.map((f) => (
              <option key={f.id} value={`ferramenta:${f.id}`}>
                {f.label}
              </option>
            ))}
          </optgroup>
        </NativeSelect>
        {escreve ? (
          <NativeSelect aria-label="Situação" className="w-44" value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoManual | "")}>
            <option value="">Todas as situações</option>
            {(Object.keys(SITUACAO_MANUAL_LABEL) as SituacaoManual[]).map((s) => (
              <option key={s} value={s}>
                {SITUACAO_MANUAL_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <Button variant={soFavoritos ? "primary" : "secondary"} aria-pressed={soFavoritos} onClick={() => setSoFavoritos((v) => !v)}>
          <Star /> Favoritos
        </Button>
      </div>
      {todasTags.length ? (
        <div className="mb-4 flex flex-wrap gap-1.5" aria-label="Filtrar por tag">
          {todasTags.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tag === t}
              onClick={() => setTag(tag === t ? null : t)}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                tag === t ? "bg-primary text-white" : "bg-surface-2 text-muted-foreground hover:text-foreground",
              )}
            >
              #{t}
            </button>
          ))}
        </div>
      ) : null}

      {isLoading ? (
        <Carregando />
      ) : error ? (
        <Erro erro={error} tentar={() => void refetch()} />
      ) : visiveis.length === 0 ? (
        <Vazio titulo={manuais.length ? "Nenhum manual com esses filtros." : "Nenhum manual anexado ainda."} icone={<BookOpen className="size-8" />}>
          {escreve && !manuais.length ? "Use \"Anexar manual\" para subir os arquivos que a HIP já tem." : null}
        </Vazio>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visiveis.map((m) => (
            <CartaoManual
              key={m.id}
              m={m}
              favorito={favoritos?.has(m.id) ?? false}
              pendente={m.obrigatorio && !leituras.some((l) => l.manual_id === m.id && l.versao === m.versao && l.pessoa_id === ctx.pessoaId)}
              nomeEquipe={(id) => ctx.equipes.find((e) => e.id === id)?.nome ?? "Equipe"}
              onAbrir={() => setAberto(m.id)}
            />
          ))}
        </div>
      )}

      {manual ? <DialogoManual manual={manual} onFechar={() => setAberto(null)} /> : null}
      {novo ? <FormManual onFechar={() => setNovo(false)} /> : null}
    </div>
  );
}

function CartaoManual({
  m,
  favorito,
  pendente,
  nomeEquipe,
  onAbrir,
}: {
  m: Manual;
  favorito: boolean;
  pendente: boolean;
  nomeEquipe: (id: string | null) => string;
  onAbrir: () => void;
}) {
  return (
    <Card className="flex cursor-pointer flex-col gap-3 p-5 transition hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(10,33,78,.12)]">
      <button type="button" onClick={onAbrir} className="flex flex-1 flex-col gap-3 text-left outline-none">
        <div className="flex items-start gap-3">
          <FileText className="mt-0.5 size-6 shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <p className="font-display font-bold leading-snug">{m.titulo}</p>
            {m.resumo ? <p className="line-clamp-2 text-sm text-muted-foreground">{m.resumo}</p> : null}
          </div>
          {favorito ? <Star className="size-4 shrink-0 fill-current text-ink-attention" aria-label="favorito" /> : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {m.situacao !== "publicado" ? <Chip tom="aviso">{SITUACAO_MANUAL_LABEL[m.situacao]}</Chip> : null}
          {pendente ? <Chip tom="info">Leitura obrigatória</Chip> : null}
          {m.escopos.map((e) => (
            <Chip key={e.id}>
              {e.tipo === "geral" ? "Geral" : e.tipo === "equipe" ? nomeEquipe(e.equipe_id) : ferramentaPorId(e.ferramenta ?? "")?.label ?? e.ferramenta}
            </Chip>
          ))}
        </div>
        <p className="mt-auto text-[11px] text-muted-foreground">
          v{m.versao} · {formatarData(m.updated_at)} · {m.arquivo_nome} {tamanhoLegivel(m.arquivo_tamanho)}
        </p>
      </button>
    </Card>
  );
}
