import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Building2, CopyCheck, Download, FileClock, FileText, FileUp, Gauge, Globe2, ListChecks, Plus } from "lucide-react";
import { useSessao } from "@/core/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Carregando, Erro } from "@/components/ui/estados";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SemAcesso } from "@/pages/Estados";
import { ChipNivel } from "@/modules/admin-acessos/ChipNivel";
import type { NivelRank } from "@/lib/dominio";
import { FormEdital } from "./FormEdital";
import { Grade } from "./Grade";
import { ListasRegras } from "./ListasRegras";
import { COLUNAS_EMBAIXADAS, COLUNAS_HUBS, TabelaSimples } from "./TabelaSimples";
import { useContagens, useQualidade, type Edital } from "./dados";
import { useDuplicados } from "./dadosCsv";
import { Duplicados } from "./Duplicados";
import { Exportar } from "./Exportar";
import { Importar } from "./Importar";

const ABAS = ["geral", "vencidos", "duplicados", "embaixadas", "hubs", "qualidade", "listas"] as const;
type Aba = (typeof ABAS)[number];

export default function Pagina() {
  const sub = useParams()["*"]?.split("/")[0] ?? "";
  if (sub === "importar") return <Importar />;
  return <PlanilhaMae />;
}

function PlanilhaMae() {
  const { ctx } = useSessao();
  const nivel = (ctx.ferramentas["planilha-mae"] ?? 0) as NivelRank;
  const [params, setParams] = useSearchParams();
  const aba: Aba = (ABAS as readonly string[]).includes(params.get("aba") ?? "") ? (params.get("aba") as Aba) : "geral";
  const contagens = useContagens();
  const [form, setForm] = useState<{ edital?: Edital } | null>(null);
  const [exportar, setExportar] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const duplicados = useDuplicados();
  const selecionar = (ids: string[], marcar: boolean) =>
    setSelecionados((s) => {
      const novo = new Set(s);
      ids.forEach((id) => (marcar ? novo.add(id) : novo.delete(id)));
      return novo;
    });

  if (nivel < 1) return <SemAcesso />;
  const n = (k: "aberto" | "vencido") => (contagens.data ? ` (${contagens.data[k].toLocaleString("pt-BR")})` : "");

  return (
    <>
      <PageHeader
        rotulo="Ferramentas"
        titulo="Planilha Mãe"
        descricao="Base de editais. Geral e Vencidos são a mesma tabela filtrada pela situação, recalculada todo dia às 03:00."
        acoes={
          <div className="flex items-center gap-3">
            <ChipNivel nivel={nivel} rotuloPrefixo="Seu nível: " />
            {nivel >= 2 ? (
              <Button variant="secondary" asChild>
                <Link to="/planilha-mae/importar">
                  <FileUp /> Importar CSV
                </Link>
              </Button>
            ) : null}
            {nivel >= 3 ? (
              <Button variant="secondary" onClick={() => setExportar(true)}>
                <Download /> Exportar CSV{selecionados.size ? ` (${selecionados.size})` : ""}
              </Button>
            ) : null}
            {nivel >= 2 ? (
              <Button onClick={() => setForm({})}>
                <Plus /> Novo edital
              </Button>
            ) : null}
          </div>
        }
      />
      <Tabs value={aba} onValueChange={(v) => setParams(v === "geral" ? {} : { aba: v }, { replace: true })}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="geral">
            <FileText className="size-4" /> Editais - Geral{n("aberto")}
          </TabsTrigger>
          <TabsTrigger value="vencidos">
            <FileClock className="size-4" /> Vencidos{n("vencido")}
          </TabsTrigger>
          <TabsTrigger value="duplicados">
            <CopyCheck className="size-4" /> Duplicados{duplicados.data?.length ? ` (${duplicados.data.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="embaixadas">
            <Globe2 className="size-4" /> Embaixadas
          </TabsTrigger>
          <TabsTrigger value="hubs">
            <Building2 className="size-4" /> HUB's
          </TabsTrigger>
          <TabsTrigger value="qualidade">
            <Gauge className="size-4" /> Qualidade
          </TabsTrigger>
          <TabsTrigger value="listas">
            <ListChecks className="size-4" /> Listas e regras
          </TabsTrigger>
        </TabsList>

        <TabsContent value="geral">{aba === "geral" ? <Grade situacao="aberto" nivel={nivel} onAbrir={(e) => setForm({ edital: e })} selecionados={selecionados} onSelecionar={selecionar} /> : null}</TabsContent>
        <TabsContent value="vencidos">{aba === "vencidos" ? <Grade situacao="vencido" nivel={nivel} onAbrir={(e) => setForm({ edital: e })} selecionados={selecionados} onSelecionar={selecionar} /> : null}</TabsContent>
        <TabsContent value="duplicados">{aba === "duplicados" ? <Duplicados nivel={nivel} /> : null}</TabsContent>
        <TabsContent value="embaixadas">
          {aba === "embaixadas" ? <TabelaSimples tabela="embaixadas" titulo="Embaixadas" colunas={COLUNAS_EMBAIXADAS} ordem="pais_org" nivel={nivel} /> : null}
        </TabsContent>
        <TabsContent value="hubs">
          {aba === "hubs" ? <TabelaSimples tabela="hubs" titulo="HUB's" colunas={COLUNAS_HUBS} ordem="nome" nivel={nivel} /> : null}
        </TabsContent>
        <TabsContent value="qualidade">{aba === "qualidade" ? <Qualidade /> : null}</TabsContent>
        <TabsContent value="listas">{aba === "listas" ? <ListasRegras podeEditar={nivel >= 3} /> : null}</TabsContent>
      </Tabs>
      {exportar ? <Exportar nivel={nivel} selecionados={[...selecionados]} onFechar={() => setExportar(false)} /> : null}
      {form ? <FormEdital edital={form.edital} nivel={nivel} onFechar={() => setForm(null)} /> : null}
    </>
  );
}

function Qualidade() {
  const { data = [], isLoading, error, refetch } = useQualidade();
  if (error) return <Erro erro={error} tentar={() => void refetch()} />;
  if (isLoading) return <Carregando linhas={5} />;
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Painel de qualidade</CardTitle>
        <CardDescription>Inconsistências da base (abertos e vencidos), como o check_ids da clean_db. Nada é corrigido sozinho.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {data.map((q) => (
            <li key={q.problema} className="flex items-center justify-between py-2.5 text-sm">
              <span>{q.problema}</span>
              <span className={q.quantidade > 0 ? "font-semibold text-ink-warning" : "text-ink-success"}>
                {q.quantidade > 0 ? Number(q.quantidade).toLocaleString("pt-BR") : "ok"}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
