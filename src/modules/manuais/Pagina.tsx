import { useMemo, useState, type DragEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, Check, ChevronRight, FileText, FolderInput, Plus, Search, Star } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { mensagemErro } from "@/lib/erros";
import { useSessao } from "@/core/auth/AuthProvider";
import { podeConcederEm } from "@/core/modules/visibilidade";
import { FERRAMENTAS, ferramentaPorId } from "@/core/ferramentas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { DialogoManual } from "./DialogoManual";
import { FormManual } from "./FormManual";
import {
  alternarGrupo,
  chavesManuais,
  chaveDoEscopo,
  escreveManuais,
  moverGrupo,
  SITUACAO_MANUAL_LABEL,
  tamanhoLegivel,
  useFavoritos,
  useLeituras,
  useManuais,
  type ChaveGrupo,
  type Manual,
  type SituacaoManual,
} from "./dados";

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

interface Grupo {
  chave: ChaveGrupo;
  nome: string;
  descricao: string;
  cor?: string;
  /** quem está logado pode pôr/tirar manuais deste grupo */
  editavel: boolean;
}

export default function Pagina() {
  const { ctx } = useSessao();
  const qc = useQueryClient();
  const escreve = escreveManuais(ctx.cargo, ctx.adminSistema);
  const { data: manuais = [], isLoading, error, refetch } = useManuais();
  const { data: favoritos } = useFavoritos();
  const { data: leituras = [] } = useLeituras();
  const [busca, setBusca] = useState("");
  const [filtroGrupo, setFiltroGrupo] = useState("");
  const [situacao, setSituacao] = useState<SituacaoManual | "">(escreve ? "" : "publicado");
  const [soFavoritos, setSoFavoritos] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [novo, setNovo] = useState<ChaveGrupo | null>(null);
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  const [arrastando, setArrastando] = useState<{ id: string; de: ChaveGrupo | null } | null>(null);
  const [alvo, setAlvo] = useState<ChaveGrupo | null>(null);

  const todasTags = useMemo(() => [...new Set(manuais.flatMap((m) => m.tags))].sort((a, b) => a.localeCompare(b, "pt-BR")), [manuais]);

  // Grupos: Geral, cada equipe e, se houver manuais nelas, as ferramentas.
  const grupos: Grupo[] = [
    { chave: "geral", nome: "Geral", descricao: "Para todos. Aparecem também em Meu perfil.", editavel: escreve },
    ...ctx.equipes.map((e) => ({
      chave: `equipe:${e.id}`,
      nome: e.nome,
      descricao: "Aparecem na aba Manuais do espaço da equipe.",
      cor: e.cor,
      editavel: escreve && podeConcederEm(ctx, e.id),
    })),
    ...FERRAMENTAS.filter((f) => manuais.some((m) => m.escopos.some((e) => e.ferramenta === f.id))).map((f) => ({
      chave: `ferramenta:${f.id}`,
      nome: f.label,
      descricao: "Ferramenta: aparecem nos espaços onde ela está montada.",
      editavel: escreve,
    })),
  ];

  const termo = normalizar(busca.trim());
  const visiveis = manuais.filter((m) => {
    if (situacao && m.situacao !== situacao) return false;
    if (soFavoritos && !favoritos?.has(m.id)) return false;
    if (tag && !m.tags.includes(tag)) return false;
    if (termo && !normalizar(`${m.titulo} ${m.resumo} ${m.tags.join(" ")} ${m.arquivo_nome}`).includes(termo)) return false;
    return true;
  });
  const filtrando = Boolean(termo || tag || soFavoritos);
  const doGrupo = (chave: ChaveGrupo) => visiveis.filter((m) => m.escopos.some((e) => chaveDoEscopo(e) === chave));
  const semGrupo = visiveis.filter((m) => m.escopos.length === 0);
  const manual = manuais.find((m) => m.id === aberto);

  async function organizar(acao: () => Promise<void>) {
    try {
      await acao();
    } catch (e) {
      toast.error(mensagemErro(e));
    }
    await qc.invalidateQueries({ queryKey: chavesManuais.lista });
  }

  function soltar(e: DragEvent, chave: ChaveGrupo) {
    e.preventDefault();
    setAlvo(null);
    const m = arrastando && manuais.find((x) => x.id === arrastando.id);
    setArrastando(null);
    if (!m || arrastando!.de === chave) return;
    void organizar(async () => {
      await moverGrupo(m, arrastando!.de, chave);
      toast.success(`"${m.titulo}" movido para ${grupos.find((g) => g.chave === chave)?.nome}.`);
    });
  }

  const alternarRecolhido = (chave: string) =>
    setRecolhidos((s) => {
      const novo = new Set(s);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });

  const cartao = (m: Manual, de: ChaveGrupo | null) => (
    <CartaoManual
      key={m.id}
      m={m}
      favorito={favoritos?.has(m.id) ?? false}
      pendente={m.obrigatorio && !leituras.some((l) => l.manual_id === m.id && l.versao === m.versao && l.pessoa_id === ctx.pessoaId)}
      nomeEquipe={(id) => ctx.equipes.find((e) => e.id === id)?.nome ?? "Equipe"}
      onAbrir={() => setAberto(m.id)}
      grupos={escreve ? grupos : null}
      onAlternarGrupo={(chave) => void organizar(() => alternarGrupo(m, chave))}
      arrastavel={escreve}
      onArrastar={() => setArrastando({ id: m.id, de })}
      onSoltar={() => {
        setArrastando(null);
        setAlvo(null);
      }}
    />
  );

  const listaGrupos = grupos
    .filter((g) => !filtroGrupo || g.chave === filtroGrupo)
    .map((g) => ({ g, itens: doGrupo(g.chave) }))
    // Quem só lê não vê grupos vazios; quem organiza vê os que pode usar (para arrastar para eles).
    .filter(({ g, itens }) => itens.length > 0 || (!filtrando && g.editavel && escreve));

  return (
    <div>
      <PageHeader
        rotulo="Geral"
        titulo="Manuais"
        descricao="Organizados em Geral e por equipe. Os gerais aparecem nos perfis; os de cada equipe, na aba da equipe."
        acoes={
          escreve ? (
            <Button onClick={() => setNovo("geral")}>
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
        <NativeSelect aria-label="Grupo" className="w-56" value={filtroGrupo} onChange={(e) => setFiltroGrupo(e.target.value)}>
          <option value="">Todos os grupos</option>
          {grupos.map((g) => (
            <option key={g.chave} value={g.chave}>
              {g.nome}
            </option>
          ))}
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
      {escreve ? (
        <p className="mb-4 text-xs text-muted-foreground">
          Para organizar, arraste um manual para outro grupo ou use o botão de grupos no cartão (um manual pode ficar em mais de um).
        </p>
      ) : null}

      {isLoading ? (
        <Carregando />
      ) : error ? (
        <Erro erro={error} tentar={() => void refetch()} />
      ) : listaGrupos.length === 0 && semGrupo.length === 0 ? (
        <Vazio titulo={manuais.length ? "Nenhum manual com esses filtros." : "Nenhum manual anexado ainda."} icone={<BookOpen className="size-8" />}>
          {escreve && !manuais.length ? "Use \"Anexar manual\" para subir os arquivos que a HIP já tem." : null}
        </Vazio>
      ) : (
        <div className="space-y-4">
          {listaGrupos.map(({ g, itens }) => {
            const fechado = recolhidos.has(g.chave);
            const podeSoltar = Boolean(arrastando) && g.editavel;
            return (
              <section
                key={g.chave}
                aria-label={g.nome}
                onDragOver={(e) => {
                  if (!podeSoltar) return;
                  e.preventDefault();
                  setAlvo(g.chave);
                }}
                onDragLeave={() => setAlvo((a) => (a === g.chave ? null : a))}
                onDrop={(e) => (podeSoltar ? soltar(e, g.chave) : undefined)}
                className={cn(
                  "rounded-card border border-border bg-surface/60 p-4 transition",
                  alvo === g.chave && "border-primary bg-primary/5 ring-2 ring-primary/30",
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    aria-expanded={!fechado}
                    onClick={() => alternarRecolhido(g.chave)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !fechado && "rotate-90")} />
                    {g.cor ? <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: g.cor }} /> : null}
                    <span className="font-display text-lg font-bold">{g.nome}</span>
                    <span className="text-sm text-muted-foreground">
                      · {itens.length} {itens.length === 1 ? "manual" : "manuais"}
                    </span>
                    <span className="hidden truncate text-xs text-muted-foreground md:inline">— {g.descricao}</span>
                  </button>
                  {g.editavel ? (
                    <Button size="sm" variant="ghost" onClick={() => setNovo(g.chave)}>
                      <Plus /> Anexar aqui
                    </Button>
                  ) : null}
                </div>
                {fechado ? null : itens.length === 0 ? (
                  <p className="mt-3 rounded-field border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                    Nenhum manual neste grupo. Arraste um para cá ou use "Anexar aqui".
                  </p>
                ) : (
                  <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{itens.map((m) => cartao(m, g.chave))}</div>
                )}
              </section>
            );
          })}
          {semGrupo.length && !filtroGrupo ? (
            <section aria-label="Sem grupo" className="rounded-card border border-dashed border-border p-4">
              <p className="font-display text-lg font-bold">Sem grupo</p>
              <p className="mb-3 text-xs text-muted-foreground">Só quem edita manuais vê. Arraste para um grupo para publicar no lugar certo.</p>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{semGrupo.map((m) => cartao(m, null))}</div>
            </section>
          ) : null}
        </div>
      )}

      {manual ? <DialogoManual manual={manual} onFechar={() => setAberto(null)} /> : null}
      {novo ? (
        <FormManual
          equipeInicial={novo.startsWith("equipe:") ? novo.slice(7) : undefined}
          onFechar={() => setNovo(null)}
        />
      ) : null}
    </div>
  );
}

function CartaoManual({
  m,
  favorito,
  pendente,
  nomeEquipe,
  onAbrir,
  grupos,
  onAlternarGrupo,
  arrastavel,
  onArrastar,
  onSoltar,
}: {
  m: Manual;
  favorito: boolean;
  pendente: boolean;
  nomeEquipe: (id: string | null) => string;
  onAbrir: () => void;
  grupos: Grupo[] | null;
  onAlternarGrupo: (chave: ChaveGrupo) => void;
  arrastavel: boolean;
  onArrastar: () => void;
  onSoltar: () => void;
}) {
  const chaves = new Set(m.escopos.map(chaveDoEscopo));
  return (
    <Card
      draggable={arrastavel}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", m.id);
        onArrastar();
      }}
      onDragEnd={onSoltar}
      className={cn(
        "relative flex flex-col gap-3 p-5 transition hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(10,33,78,.12)]",
        arrastavel ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
      )}
    >
      <button type="button" onClick={onAbrir} className="flex flex-1 flex-col gap-3 text-left outline-none">
        <div className="flex items-start gap-3 pr-8">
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
      {grupos ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Grupos de ${m.titulo}`}
            title="Grupos"
            className="absolute right-3 top-3 rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <FolderInput className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <p className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground">Aparece em</p>
            {grupos.map((g, i) => (
              <div key={g.chave}>
                {i === 1 ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  disabled={!g.editavel}
                  onSelect={(e) => {
                    e.preventDefault();
                    onAlternarGrupo(g.chave);
                  }}
                >
                  <Check className={cn(!chaves.has(g.chave) && "invisible")} />
                  {g.nome}
                </DropdownMenuItem>
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </Card>
  );
}
