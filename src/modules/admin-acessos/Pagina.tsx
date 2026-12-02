import { useSearchParams } from "react-router-dom";
import { useDadosOrg, useSolicitacoes } from "@/core/data/org";
import { Carregando, Erro } from "@/components/ui/estados";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Solicitacoes } from "./Solicitacoes";
import { Matriz } from "./Matriz";
import { Pessoas } from "./Pessoas";
import { Historico } from "./Historico";

export default function Pagina() {
  const org = useDadosOrg();
  const solicitacoes = useSolicitacoes();
  const [params, setParams] = useSearchParams();
  const aba = params.get("aba") ?? "solicitacoes";

  const pendentes = (solicitacoes.data ?? []).filter((s) => s.status === "pendente").length;

  return (
    <>
      <PageHeader
        rotulo="Administração"
        titulo="Acessos"
        descricao="Aprove logins, defina cargos e o nível de cada pessoa em cada equipe."
      />
      {org.erro ? (
        <Erro erro={org.erro} tentar={org.tentar} />
      ) : !org.dados ? (
        <Carregando linhas={8} />
      ) : (
        <Tabs value={aba} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
          <TabsList>
            <TabsTrigger value="solicitacoes">
              Solicitações <span className="num">({pendentes})</span>
            </TabsTrigger>
            <TabsTrigger value="matriz">Matriz de acesso</TabsTrigger>
            <TabsTrigger value="pessoas">
              Pessoas <span className="num">({org.dados.pessoas.length})</span>
            </TabsTrigger>
            <TabsTrigger value="historico">Histórico</TabsTrigger>
          </TabsList>
          <TabsContent value="solicitacoes">
            <Solicitacoes dados={org.dados} consulta={solicitacoes} />
          </TabsContent>
          <TabsContent value="matriz">
            <Matriz dados={org.dados} />
          </TabsContent>
          <TabsContent value="pessoas">
            <Pessoas dados={org.dados} />
          </TabsContent>
          <TabsContent value="historico">
            <Historico dados={org.dados} />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}
