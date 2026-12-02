import { Link, useParams } from "react-router-dom";
import { BookOpen, KanbanSquare, Sheet, Wrench } from "lucide-react";
import { useSessao } from "@/core/auth/AuthProvider";
import { useCoordenadores, useEquipes, useMembros, usePessoas } from "@/core/data/org";
import { nivelNaEquipe } from "@/core/modules/visibilidade";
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

// Ferramentas montadas em cada espaço. Na fase 3 isto vira a tabela espaco_ferramentas.
const FERRAMENTAS: Record<string, { label: string; rota: string; icone: typeof Sheet; descricao: string }[]> = {
  dados: [
    {
      label: "Planilha Mãe",
      rota: "/planilha-mae",
      icone: Sheet,
      descricao: "Base de editais, importação e exportação de CSV.",
    },
  ],
};

export default function Pagina() {
  const slug = useParams()["*"]?.split("/")[0] ?? "";
  const { ctx } = useSessao();
  const equipes = useEquipes();
  const pessoas = usePessoas();
  const membros = useMembros();
  const coordenadores = useCoordenadores();

  const consultas = [equipes, pessoas, membros, coordenadores];
  const erro = consultas.find((q) => q.error)?.error;
  if (erro) return <Erro erro={erro} tentar={() => consultas.forEach((q) => q.refetch())} />;
  if (consultas.some((q) => q.isLoading)) return <Carregando linhas={6} />;

  const equipe = equipes.data!.find((e) => e.slug === slug);
  if (!equipe) return <NaoEncontrado />;
  const nivel = nivelNaEquipe(ctx, equipe.id);
  if (nivel < NIVEL.LEITOR) return <SemAcesso />;

  const pessoa = (id: string | null) => pessoas.data!.find((p) => p.id === id);
  const lider = pessoa(equipe.lider_id);
  const coords = coordenadores.data!.filter((c) => c.equipe_id === equipe.id).map((c) => pessoa(c.pessoa_id)).filter(Boolean);
  const lista = membros.data!
    .filter((m) => m.equipe_id === equipe.id)
    .map((m) => pessoa(m.pessoa_id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .sort((a, b) => (a.id === equipe.lider_id ? -1 : b.id === equipe.lider_id ? 1 : a.nome.localeCompare(b.nome, "pt-BR")));
  const ferramentas = FERRAMENTAS[equipe.slug] ?? [];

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
      <Tabs defaultValue="geral">
        <TabsList>
          <TabsTrigger value="geral">Visão geral</TabsTrigger>
          <TabsTrigger value="quadro">
            <KanbanSquare className="size-4" /> Quadro
          </TabsTrigger>
          <TabsTrigger value="ferramentas">
            <Wrench className="size-4" /> Ferramentas
          </TabsTrigger>
          <TabsTrigger value="manuais">
            <BookOpen className="size-4" /> Manuais
          </TabsTrigger>
        </TabsList>

        <TabsContent value="geral">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Membros</CardTitle>
                <CardDescription>{lista.length} {lista.length === 1 ? "pessoa" : "pessoas"}</CardDescription>
              </CardHeader>
              <CardContent>
                {lista.length === 0 ? (
                  <Vazio titulo="Nenhum membro ainda." />
                ) : (
                  <ul className="divide-y divide-border">
                    {lista.map((p) => (
                      <li key={p.id}>
                        <Link
                          to={`/perfil/${p.id}`}
                          className="-mx-2 flex items-center gap-3 rounded-field px-2 py-2.5 hover:bg-surface-2"
                        >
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
            <Card>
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
                <div>
                  <p className="text-muted-foreground">Avisos da equipe</p>
                  <p className="text-muted-foreground">Os avisos chegam na fase 3.</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="quadro">
          <Vazio titulo="O quadro da equipe chega com o Kanban (fase 1)." icone={<KanbanSquare className="size-8" />} />
        </TabsContent>

        <TabsContent value="ferramentas">
          {ferramentas.length === 0 ? (
            <Vazio titulo="Nenhuma ferramenta montada neste espaço ainda." icone={<Wrench className="size-8" />}>
              Por enquanto, as equipes começam só com o Quadro.
            </Vazio>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ferramentas.map((f) => (
                <Card key={f.rota} className="flex flex-col gap-3 p-5">
                  <f.icone className="size-6 text-accent" />
                  <div>
                    <p className="font-display font-bold">{f.label}</p>
                    <p className="text-sm text-muted-foreground">{f.descricao}</p>
                  </div>
                  <Button asChild variant="secondary" size="sm" className="self-start">
                    <Link to={f.rota}>Abrir</Link>
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="manuais">
          <Vazio titulo="Os manuais da equipe chegam na fase 4." icone={<BookOpen className="size-8" />} />
        </TabsContent>
      </Tabs>
    </>
  );
}
