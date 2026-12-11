import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BarChart3, BookOpen, Gauge, KanbanSquare, LayoutDashboard, Plus, Wrench } from "lucide-react";
import { useSessao } from "@/core/auth/AuthProvider";
import { useCoordenadores, useEquipes, useMembros, usePessoas } from "@/core/data/org";
import { useMontagens } from "@/core/ferramentas";
import { nivelNaEquipe, podeConcederEm } from "@/core/modules/visibilidade";
import { CARGO_LABEL, NIVEL } from "@/lib/dominio";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NaoEncontrado, SemAcesso } from "@/pages/Estados";
import { ChipNivel } from "@/modules/admin-acessos/ChipNivel";
import { QuadroEquipe } from "@/modules/kanban/Quadro";
import { ListaManuais } from "@/modules/manuais/ListaManuais";
import { FormManual } from "@/modules/manuais/FormManual";
import { escreveManuais, filtrarPorEscopo, useManuais } from "@/modules/manuais/dados";
import { Avisos } from "./Avisos";
import { Ferramentas } from "./Ferramentas";
import { Indicadores } from "./Indicadores";
import { Paineis } from "@/modules/paineis/Paineis";

const ABAS = ["geral", "indicadores", "quadro", "ferramentas", "paineis", "manuais"] as const;
type Aba = (typeof ABAS)[number];

export default function Pagina() {
  const slug = useParams()["*"]?.split("/")[0] ?? "";
  const [params, setParams] = useSearchParams();
  const aba: Aba = (ABAS as readonly string[]).includes(params.get("aba") ?? "") ? (params.get("aba") as Aba) : "geral";
  const { ctx } = useSessao();
  const equipes = useEquipes();
  const pessoas = usePessoas();
  const membros = useMembros();
  const coordenadores = useCoordenadores();
  const montagens = useMontagens();
  const manuais = useManuais();
  const [novoManual, setNovoManual] = useState(false);

  const consultas = [equipes, pessoas, membros, coordenadores];
  const erro = consultas.find((q) => q.error)?.error;
  if (erro) return <Erro erro={erro} tentar={() => consultas.forEach((q) => q.refetch())} />;
  if (consultas.some((q) => q.isLoading)) return <Carregando linhas={6} />;

  const equipe = equipes.data!.find((e) => e.slug === slug);
  if (!equipe) return <NaoEncontrado />;
  const nivel = nivelNaEquipe(ctx, equipe.id);
  if (nivel < NIVEL.LEITOR) return <SemAcesso />;
  const concede = podeConcederEm(ctx, equipe.id);

  const pessoa = (id: string | null) => pessoas.data!.find((p) => p.id === id);
  const lider = pessoa(equipe.lider_id);
  const coords = coordenadores.data!.filter((c) => c.equipe_id === equipe.id).map((c) => pessoa(c.pessoa_id)).filter(Boolean);
  const lista = membros.data!
    .filter((m) => m.equipe_id === equipe.id)
    .map((m) => pessoa(m.pessoa_id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .sort((a, b) => (a.id === equipe.lider_id ? -1 : b.id === equipe.lider_id ? 1 : a.nome.localeCompare(b.nome, "pt-BR")));
  const ferramentasMontadas = (montagens.data ?? []).filter((m) => m.equipe_id === equipe.id).map((m) => m.ferramenta);
  const temPaineis = ferramentasMontadas.includes("paineis-looker");
  const manuaisDaEquipe =filtrarPorEscopo(manuais.data ?? [], { equipe: equipe.id, ferramentas: ferramentasMontadas });

  return (
    <>
      <PageHeader
        rotulo="Equipe"
        titulo={
          <span className="flex items-center gap-3">
            <span className="size-3.5 rounded-full" style={{ backgroundColor: equipe.cor }} />
            {equipe.nome}
          </span>
        }
        descricao={equipe.descricao}
        acoes={<ChipNivel nivel={nivel} rotuloPrefixo="Seu nível: " />}
      />
      <Tabs value={aba} onValueChange={(v) => setParams(v === "geral" ? {} : { aba: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="geral">
            <LayoutDashboard className="size-4" /> Visão geral
          </TabsTrigger>
          <TabsTrigger value="indicadores">
            <Gauge className="size-4" /> Indicadores e metas
          </TabsTrigger>
          <TabsTrigger value="quadro">
            <KanbanSquare className="size-4" /> Quadro
          </TabsTrigger>
          <TabsTrigger value="ferramentas">
            <Wrench className="size-4" /> Ferramentas
          </TabsTrigger>
          {temPaineis ? (
            <TabsTrigger value="paineis">
              <BarChart3 className="size-4" /> Painéis
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="manuais">
            <BookOpen className="size-4" /> Manuais
          </TabsTrigger>
        </TabsList>

        <TabsContent value="geral">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Avisos equipeId={equipe.id} podeEscrever={nivel >= NIVEL.GESTAO} pessoas={pessoas.data!} />
              <Card>
                <CardHeader>
                  <CardTitle>Membros</CardTitle>
                  <CardDescription>
                    {lista.length} {lista.length === 1 ? "pessoa" : "pessoas"}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {lista.length === 0 ? (
                    <Vazio titulo="Nenhum membro ainda." />
                  ) : (
                    <ul className="grid gap-1 sm:grid-cols-2">
                      {lista.map((p) => (
                        <li key={p.id}>
                          <Link to={`/perfil/${p.id}`} className="flex items-center gap-3 rounded-field px-2 py-2 hover:bg-surface-2">
                            <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">{p.nome}</span>
                              <span className="block text-xs text-muted-foreground">{CARGO_LABEL[p.cargo]}</span>
                            </span>
                            {p.id === equipe.lider_id ? <Chip tom="ciano">Líder</Chip> : null}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
            <Card className="self-start">
              <CardHeader>
                <CardTitle>Responsáveis</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <p className="text-muted-foreground">Líder</p>
                  <p className="font-semibold">{lider?.nome ?? "Sem líder definido"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Coordenação</p>
                  <p className="font-semibold">{coords.map((c) => c!.nome).join(", ") || "—"}</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="indicadores">
          {aba === "indicadores" ? <Indicadores equipeId={equipe.id} podeDefinirMetas={concede} /> : null}
        </TabsContent>

        <TabsContent value="quadro">{aba === "quadro" ? <QuadroEquipe equipeId={equipe.id} /> : null}</TabsContent>

        <TabsContent value="ferramentas">
          <Ferramentas equipeId={equipe.id} montagens={montagens.data ?? []} podeMontar={concede} podeCadastrar={nivel >= NIVEL.GESTAO} />
        </TabsContent>

        <TabsContent value="paineis">
          {aba === "paineis" && temPaineis ? <Paineis equipeId={equipe.id} podeEditar={nivel >= NIVEL.OPERADOR} /> : null}
        </TabsContent>

        <TabsContent value="manuais">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-3">
              <div>
                <CardTitle>Manuais da equipe</CardTitle>
                <CardDescription>Da equipe e das ferramentas montadas neste espaço.</CardDescription>
              </div>
              {escreveManuais(ctx.cargo, ctx.adminSistema) && concede ? (
                <Button size="sm" onClick={() => setNovoManual(true)}>
                  <Plus /> Anexar manual
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {manuais.isLoading ? <Carregando linhas={3} /> : <ListaManuais manuais={manuaisDaEquipe} vazio="Nenhum manual desta equipe ainda." />}
            </CardContent>
          </Card>
          {novoManual ? <FormManual equipeInicial={equipe.id} onFechar={() => setNovoManual(false)} /> : null}
        </TabsContent>
      </Tabs>
    </>
  );
}
