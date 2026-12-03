import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { useSessao } from "@/core/auth/AuthProvider";
import { usePessoas } from "@/core/data/org";
import { formatarDataHora } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { NativeSelect } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SemAcesso } from "@/pages/Estados";
import { useEventos, type Evento } from "./dados";
import { hojeSP } from "./regras";

// Paleta validada (scripts/validate_palette.js da skill de dataviz): azul e ciano da marca.
const COR_CRIADAS = "#20519E";
const COR_CONCLUIDAS = "#29BAD9";
const EIXO = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };

const fmtDia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const diaSP = (iso: string) => hojeSP(new Date(iso));

interface Linha {
  pessoaId: string;
  interacoes: number;
  criadas: number;
  concluidas: number;
  comentarios: number;
  ultima: string;
}

export default function Analytics() {
  const { ctx } = useSessao();
  const lideranca = ctx.cargo === "diretor" || ctx.cargo === "pm" || ctx.cargo === "coordenador";
  const [dias, setDias] = useState(30);
  const [equipeFiltro, setEquipeFiltro] = useState("");
  const { data: eventos = [], isLoading, error, refetch } = useEventos(dias, lideranca);
  const { data: pessoas = [] } = usePessoas();

  // Direção e PM veem todas as equipes; coordenação só as que coordena (a RLS garante o mesmo).
  const equipesPermitidas = useMemo(
    () => (ctx.cargo === "coordenador" ? ctx.equipes.filter((e) => ctx.coordena.includes(e.id)) : ctx.equipes),
    [ctx],
  );
  const filtrados = useMemo(() => {
    const ids = new Set(equipesPermitidas.map((e) => e.id));
    return eventos.filter((e) => e.equipe_id && ids.has(e.equipe_id) && (!equipeFiltro || e.equipe_id === equipeFiltro));
  }, [eventos, equipesPermitidas, equipeFiltro]);

  const conta = (acao: string, lista: Evento[] = filtrados) => lista.filter((e) => e.acao === acao).length;
  const criadas = conta("tarefa_criada");
  const atribuidas = conta("tarefa_atribuida");
  const concluidas = conta("tarefa_concluida");
  const taxa = criadas ? Math.round((concluidas / criadas) * 100) : 0;

  const porEquipe = equipesPermitidas
    .filter((e) => !equipeFiltro || e.id === equipeFiltro)
    .map((e) => {
      const da = filtrados.filter((x) => x.equipe_id === e.id);
      return { equipe: e.nome, Criadas: conta("tarefa_criada", da), Concluídas: conta("tarefa_concluida", da), Interações: da.length };
    });

  const porDia = useMemo(() => {
    const mapa = new Map<string, number>();
    const hoje = Date.now();
    for (let i = dias - 1; i >= 0; i--) mapa.set(hojeSP(new Date(hoje - i * 86_400_000)), 0);
    for (const e of filtrados) {
      const d = diaSP(e.created_at);
      if (mapa.has(d)) mapa.set(d, (mapa.get(d) ?? 0) + 1);
    }
    return [...mapa].map(([dia, n]) => ({ dia: fmtDia.format(new Date(`${dia}T12:00:00Z`)), Interações: n }));
  }, [filtrados, dias]);

  const porPessoa = useMemo(() => {
    const m = new Map<string, Linha>();
    for (const e of filtrados) {
      if (!e.pessoa_id) continue;
      const l = m.get(e.pessoa_id) ?? { pessoaId: e.pessoa_id, interacoes: 0, criadas: 0, concluidas: 0, comentarios: 0, ultima: e.created_at };
      l.interacoes++;
      if (e.acao === "tarefa_criada") l.criadas++;
      if (e.acao === "tarefa_concluida") l.concluidas++;
      if (e.acao === "comentario") l.comentarios++;
      if (e.created_at > l.ultima) l.ultima = e.created_at;
      m.set(e.pessoa_id, l);
    }
    return [...m.values()].sort((a, b) => b.interacoes - a.interacoes);
  }, [filtrados]);

  if (!lideranca) return <SemAcesso />;

  return (
    <div>
      <PageHeader
        rotulo="Kanban"
        titulo="Analytics"
        descricao={
          ctx.cargo === "coordenador" ? "Atividade dos quadros das equipes que você coordena." : "Atividade dos quadros de todas as equipes."
        }
        acoes={
          <div className="flex flex-wrap gap-2">
            <NativeSelect aria-label="Equipe" className="w-52" value={equipeFiltro} onChange={(e) => setEquipeFiltro(e.target.value)}>
              <option value="">Todas as equipes</option>
              {equipesPermitidas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Período" className="w-40" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
              <option value={7}>Últimos 7 dias</option>
              <option value={30}>Últimos 30 dias</option>
              <option value={90}>Últimos 90 dias</option>
            </NativeSelect>
          </div>
        }
      />

      {isLoading ? (
        <Carregando linhas={6} />
      ) : error ? (
        <Erro erro={error} tentar={() => void refetch()} />
      ) : filtrados.length === 0 ? (
        <Vazio titulo="Sem atividade no período." icone={<BarChart3 className="size-8" />}>
          Os números aparecem conforme as equipes usam o quadro.
        </Vazio>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Indicador rotulo="Tarefas criadas" valor={criadas} />
            <Indicador rotulo="Atribuídas" valor={atribuidas} />
            <Indicador rotulo="Concluídas" valor={concluidas} />
            <Indicador rotulo="Taxa de conclusão" valor={`${taxa}%`} ajuda="concluídas ÷ criadas no período" />
            <Indicador rotulo="Interações com o quadro" valor={filtrados.length} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Por equipe</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={porEquipe} barGap={2} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="equipe" tick={EIXO} tickLine={false} axisLine={false} interval={0} />
                    <YAxis allowDecimals={false} tick={EIXO} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: "hsl(var(--surface-2))" }} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Criadas" fill={COR_CRIADAS} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="Concluídas" fill={COR_CONCLUIDAS} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Interações por dia</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={porDia} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="dia" tick={EIXO} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis allowDecimals={false} tick={EIXO} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                    <Line type="monotone" dataKey="Interações" stroke={COR_CRIADAS} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Por equipe (tabela)</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Equipe</th>
                    <th className="px-3 py-2 text-right font-semibold">Criadas</th>
                    <th className="px-3 py-2 text-right font-semibold">Concluídas</th>
                    <th className="px-3 py-2 text-right font-semibold">Interações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {porEquipe.map((l) => (
                    <tr key={l.equipe}>
                      <td className="px-3 py-2">{l.equipe}</td>
                      <td className="num px-3 py-2 text-right">{l.Criadas}</td>
                      <td className="num px-3 py-2 text-right">{l.Concluídas}</td>
                      <td className="num px-3 py-2 text-right">{l.Interações}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Por pessoa</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Pessoa</th>
                    <th className="px-3 py-2 text-right font-semibold">Interações</th>
                    <th className="px-3 py-2 text-right font-semibold">Criadas</th>
                    <th className="px-3 py-2 text-right font-semibold">Concluídas</th>
                    <th className="px-3 py-2 text-right font-semibold">Comentários</th>
                    <th className="px-3 py-2 font-semibold">Última atividade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {porPessoa.map((l) => {
                    const p = pessoas.find((x) => x.id === l.pessoaId);
                    return (
                      <tr key={l.pessoaId}>
                        <td className="px-3 py-2">
                          <span className="flex items-center gap-2">
                            <Avatar nome={p?.nome ?? "?"} foto={p?.foto_url} cor={p?.cor} tamanho={26} />
                            {p?.nome ?? "—"}
                          </span>
                        </td>
                        <td className="num px-3 py-2 text-right">{l.interacoes}</td>
                        <td className="num px-3 py-2 text-right">{l.criadas}</td>
                        <td className="num px-3 py-2 text-right">{l.concluidas}</td>
                        <td className="num px-3 py-2 text-right">{l.comentarios}</td>
                        <td className="px-3 py-2 text-muted-foreground">{formatarDataHora(l.ultima)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Indicador({ rotulo, valor, ajuda }: { rotulo: string; valor: number | string; ajuda?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold text-muted-foreground">{rotulo}</p>
      <p className="num mt-1 font-display text-3xl font-bold">{valor}</p>
      {ajuda ? <p className="text-[11px] text-muted-foreground">{ajuda}</p> : null}
    </Card>
  );
}
