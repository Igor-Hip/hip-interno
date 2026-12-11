import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDown, ArrowRight, ArrowUp, Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatarDataHora } from "@/lib/utils";
import {
  calcularPeriodo,
  formatarPeriodo,
  periodoAnterior,
  tendencia,
  type Periodo,
  type Tendencia,
  type TipoPeriodo,
} from "@/lib/periodos";
import { useSessao } from "@/core/auth/AuthProvider";
import { useMembros, usePessoas } from "@/core/data/org";
import { useMetricasPessoas, useResumoEsteira, type IndicadoresEquipe } from "@/core/data/metricas";
import { metaVigente, useCategoriasMeta, useMetasPessoas } from "@/core/data/metas";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Carregando, Erro } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SemAcesso } from "@/pages/Estados";
import { hojeSP } from "@/modules/kanban/regras";
import { baixarCsv } from "./csv";

// Paleta validada (skill de dataviz): azul e ciano da marca.
const AZUL = "#20519E";
const CIANO = "#29BAD9";
const EIXO = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };

const PERIODOS: { v: TipoPeriodo; rotulo: string }[] = [
  { v: "semana", rotulo: "Semana atual" },
  { v: "semana_passada", rotulo: "Semana passada" },
  { v: "mes", rotulo: "Mês atual" },
  { v: "30d", rotulo: "Últimos 30 dias" },
  { v: "personalizado", rotulo: "Personalizado" },
];

const SETA: Record<Tendencia, { icone: typeof ArrowUp; rotulo: string; classe: string }> = {
  sobe: { icone: ArrowUp, rotulo: "subiu", classe: "text-ink-success" },
  desce: { icone: ArrowDown, rotulo: "caiu", classe: "text-ink-danger" },
  estavel: { icone: ArrowRight, rotulo: "estável", classe: "text-muted-foreground" },
};

export default function Pagina() {
  const { ctx } = useSessao();
  const lideranca = ctx.cargo === "diretor" || ctx.cargo === "pm" || ctx.cargo === "coordenador";
  const navegar = useNavigate();
  const { data: pessoas = [] } = usePessoas();
  const { data: membros = [] } = useMembros();

  const [tipo, setTipo] = useState<TipoPeriodo>("semana");
  const [personalizado, setPersonalizado] = useState<Periodo>(() => calcularPeriodo("30d"));
  const [equipe, setEquipe] = useState("");
  const [pessoa, setPessoa] = useState("");
  const periodo = calcularPeriodo(tipo, hojeSP(), personalizado);
  const anterior = periodoAnterior(periodo);

  const equipesPermitidas = useMemo(
    () => (ctx.cargo === "coordenador" ? ctx.equipes.filter((e) => ctx.coordena.includes(e.id)) : ctx.equipes),
    [ctx],
  );
  const equipesAlvo = equipe ? equipesPermitidas.filter((e) => e.id === equipe) : equipesPermitidas;

  // Acesso registrado no audit_log (uma vez por abertura da página).
  useEffect(() => {
    if (lideranca) void supabase.rpc("registrar_acesso_acompanhamento", { p_filtros: {} });
  }, [lideranca]);

  const atual = useMetricasPessoas(periodo, undefined, lideranca);
  const antes = useMetricasPessoas(anterior, undefined, lideranca);
  const { data: metas = [] } = useMetasPessoas(lideranca);
  const { data: categorias = [] } = useCategoriasMeta();
  const catEditais = categorias.find((c) => c.automatica === "editais_manuais");
  const esteira = useResumoEsteira(periodo, equipe || null, lideranca);
  const indicadores = useQueries({
    queries: equipesAlvo.map((e) => ({
      queryKey: ["metricas", "equipe", e.id, periodo.de, periodo.ate],
      enabled: lideranca,
      queryFn: async () => {
        const { data, error } = await supabase.rpc("indicadores_equipe", { p_equipe: e.id, p_inicio: periodo.de, p_fim: periodo.ate });
        if (error) throw error;
        return (data as IndicadoresEquipe[])[0]!;
      },
    })),
  });
  const series = useQueries({
    queries: equipesAlvo.map((e) => ({
      queryKey: ["metricas", "serie-equipe", e.id, 8],
      enabled: lideranca,
      queryFn: async () => {
        const { data, error } = await supabase.rpc("serie_equipe", { p_equipe: e.id, p_semanas: 8 });
        if (error) throw error;
        return data as { semana: string; criadas: number; concluidas: number }[];
      },
    })),
  });

  // Pessoas no recorte: membros das equipes escolhidas (e só quem a pessoa logada acompanha).
  const idsEquipes = new Set(equipesAlvo.map((e) => e.id));
  const naEquipe = (id: string) => membros.some((m) => m.pessoa_id === id && idsEquipes.has(m.equipe_id));
  const linhas = (atual.data ?? [])
    .filter((m) => naEquipe(m.pessoa_id) && (!pessoa || m.pessoa_id === pessoa))
    .map((m) => {
      const prev = antes.data?.find((x) => x.pessoa_id === m.pessoa_id);
      return {
        ...m,
        nome: pessoas.find((p) => p.id === m.pessoa_id)?.nome ?? "—",
        tend: tendencia(m.incluidas, prev?.incluidas ?? 0),
        // Meta é mensal: só comparada quando o período é o mês atual.
        meta: tipo === "mes" && catEditais ? metaVigente(metas, m.pessoa_id, catEditais.id, periodo.de)?.alvo : undefined,
      };
    })
    .sort((a, b) => b.incluidas - a.incluidas || a.nome.localeCompare(b.nome, "pt-BR"));
  const opcoesPessoa = (atual.data ?? [])
    .filter((m) => naEquipe(m.pessoa_id))
    .map((m) => ({ id: m.pessoa_id, nome: pessoas.find((p) => p.id === m.pessoa_id)?.nome ?? "—" }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const soma = (k: "incluidas" | "atribuidas" | "concluidas" | "em_atraso" | "enviadas" | "editais_manuais" | "interacoes") => linhas.reduce((s, l) => s + l[k], 0);
  const criadas = soma("incluidas");
  const concluidas = soma("concluidas");
  const taxa = criadas ? Math.round((concluidas / criadas) * 100) : 0;

  const porEquipe = equipesAlvo.map((e, i) => ({
    equipe: e.nome,
    Criadas: indicadores[i]?.data?.criadas ?? 0,
    Concluídas: indicadores[i]?.data?.concluidas ?? 0,
  }));
  const evolucao = useMemo(() => {
    const mapa = new Map<string, { Criadas: number; Concluídas: number }>();
    for (const s of series) for (const p of s.data ?? []) {
      const v = mapa.get(p.semana) ?? { Criadas: 0, Concluídas: 0 };
      v.Criadas += p.criadas;
      v.Concluídas += p.concluidas;
      mapa.set(p.semana, v);
    }
    return [...mapa].sort(([a], [b]) => a.localeCompare(b)).map(([s, v]) => ({ semana: `${s.slice(8, 10)}/${s.slice(5, 7)}`, ...v }));
  }, [series]);

  if (!lideranca) return <SemAcesso />;

  const horas = esteira.data?.horas_media;
  const tempoEsteira = horas == null ? "—" : horas < 48 ? `${horas.toLocaleString("pt-BR")} h` : `${(horas / 24).toFixed(1).replace(".", ",")} d`;

  function exportar() {
    baixarCsv(
      `acompanhamento_${periodo.de}_${periodo.ate}.csv`,
      ["Pessoa", "Tarefas incluídas", "Atribuídas", "Concluídas", "Em atraso", "Enviadas para aprovação", "Editais manuais", "Meta de editais (mês)", "Interações", "Última atividade", "Tendência"],
      linhas.map((l) => [
        l.nome,
        l.incluidas,
        l.atribuidas,
        l.concluidas,
        l.em_atraso,
        l.enviadas,
        l.editais_manuais,
        l.meta ?? "",
        l.interacoes,
        l.ultima_atividade ? formatarDataHora(l.ultima_atividade) : "",
        SETA[l.tend].rotulo,
      ]),
    );
  }

  return (
    <div>
      <PageHeader
        rotulo="Acompanhamento"
        titulo="Acompanhamento"
        descricao={`${formatarPeriodo(periodo)} · ${ctx.cargo === "coordenador" ? "equipes que você coordena" : "todas as equipes"}. Conta ações registradas no sistema; nenhum rastreamento de tempo ou tela.`}
        acoes={
          <Button variant="secondary" onClick={exportar} disabled={!linhas.length}>
            <Download /> Exportar CSV
          </Button>
        }
      />

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <NativeSelect aria-label="Equipe" className="w-52" value={equipe} onChange={(e) => { setEquipe(e.target.value); setPessoa(""); }}>
          <option value="">Todas as equipes</option>
          {equipesPermitidas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Pessoa" className="w-52" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
          <option value="">Todas as pessoas</option>
          {opcoesPessoa.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Período" className="w-48" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPeriodo)}>
          {PERIODOS.map((p) => (
            <option key={p.v} value={p.v}>
              {p.rotulo}
            </option>
          ))}
        </NativeSelect>
        {tipo === "personalizado" ? (
          <>
            <Input aria-label="De" type="date" className="w-40" value={personalizado.de} max={personalizado.ate}
              onChange={(e) => e.target.value && setPersonalizado((p) => ({ ...p, de: e.target.value }))} />
            <Input aria-label="Até" type="date" className="w-40" value={personalizado.ate} min={personalizado.de}
              onChange={(e) => e.target.value && setPersonalizado((p) => ({ ...p, ate: e.target.value }))} />
          </>
        ) : null}
      </div>

      {atual.error ? (
        <Erro erro={atual.error} tentar={() => void atual.refetch()} />
      ) : atual.isLoading ? (
        <Carregando linhas={8} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-9">
            <Kpi rotulo="Tarefas criadas" valor={criadas} />
            <Kpi rotulo="Atribuídas" valor={soma("atribuidas")} />
            <Kpi rotulo="Concluídas" valor={concluidas} />
            <Kpi rotulo="Taxa de conclusão" valor={`${taxa}%`} />
            <Kpi rotulo="Em atraso agora" valor={soma("em_atraso")} alerta={soma("em_atraso") > 0} />
            <Kpi rotulo="Aprovações pendentes" valor={esteira.data?.pendentes ?? "—"} />
            <Kpi rotulo="Tempo médio na esteira" valor={tempoEsteira} />
            <Kpi rotulo="Editais manuais" valor={soma("editais_manuais")} />
            <Kpi rotulo="Interações" valor={soma("interacoes")} />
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
                    <Bar dataKey="Criadas" fill={AZUL} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="Concluídas" fill={CIANO} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Evolução semanal (8 semanas)</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={evolucao} margin={{ left: -16, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="semana" tick={EIXO} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={EIXO} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="Criadas" stroke={AZUL} strokeWidth={2} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="Concluídas" stroke={CIANO} strokeWidth={2} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Por pessoa</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {linhas.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ninguém no recorte.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-surface-2 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Pessoa</th>
                      <th className="px-3 py-2 text-right font-semibold">Tarefas incluídas</th>
                      <th className="px-3 py-2 text-right font-semibold">Atribuídas</th>
                      <th className="px-3 py-2 text-right font-semibold">Concluídas</th>
                      <th className="px-3 py-2 text-right font-semibold">Em atraso</th>
                      <th className="px-3 py-2 text-right font-semibold">Enviadas p/ aprovação</th>
                      <th className="px-3 py-2 text-right font-semibold">{tipo === "mes" ? "Editais manuais / meta" : "Editais manuais"}</th>
                      <th className="px-3 py-2 text-right font-semibold">Interações</th>
                      <th className="px-3 py-2 font-semibold">Última atividade</th>
                      <th className="px-3 py-2 font-semibold">Tendência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {linhas.map((l) => {
                      const p = pessoas.find((x) => x.id === l.pessoa_id);
                      const s = SETA[l.tend];
                      return (
                        <tr
                          key={l.pessoa_id}
                          tabIndex={0}
                          className="cursor-pointer hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
                          onClick={() => navegar(`/perfil/${l.pessoa_id}`)}
                          onKeyDown={(e) => e.key === "Enter" && navegar(`/perfil/${l.pessoa_id}`)}
                        >
                          <td className="px-3 py-2">
                            <span className="flex items-center gap-2">
                              <Avatar nome={l.nome} foto={p?.foto_url} cor={p?.cor} tamanho={26} />
                              <span className="font-semibold">{l.nome}</span>
                            </span>
                          </td>
                          <td className="num px-3 py-2 text-right font-semibold">{l.incluidas}</td>
                          <td className="num px-3 py-2 text-right">{l.atribuidas}</td>
                          <td className="num px-3 py-2 text-right">{l.concluidas}</td>
                          <td className={`num px-3 py-2 text-right ${l.em_atraso ? "font-semibold text-ink-danger" : ""}`}>{l.em_atraso}</td>
                          <td className="num px-3 py-2 text-right">{l.enviadas}</td>
                          <td className="num px-3 py-2 text-right">
                            {l.editais_manuais}
                            {l.meta != null ? (
                              <span className={l.editais_manuais >= l.meta ? "text-ink-success" : "text-muted-foreground"}> / {l.meta}</span>
                            ) : null}
                          </td>
                          <td className="num px-3 py-2 text-right">{l.interacoes}</td>
                          <td className="px-3 py-2 text-muted-foreground">{l.ultima_atividade ? formatarDataHora(l.ultima_atividade) : "—"}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center gap-1 text-xs font-semibold ${s.classe}`}>
                              <s.icone className="size-3.5" /> {s.rotulo}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Tendência compara as tarefas incluídas com o período anterior de mesma duração ({formatarPeriodo(anterior)}). Interações somam as ações da pessoa no sistema (tarefas, editais, cadastros), sem contar linhas importadas por planilha. A meta de editais aparece no período “Mês atual”.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Kpi({ rotulo, valor, alerta }: { rotulo: string; valor: number | string; alerta?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold text-muted-foreground">{rotulo}</p>
      <p className={`num mt-1 font-display text-3xl font-bold ${alerta ? "text-ink-danger" : ""}`}>{valor}</p>
    </Card>
  );
}
