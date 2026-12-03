import { useSessao } from "@/core/auth/AuthProvider";
import { PageHeader } from "@/components/ui/page-header";
import { ListasRegras } from "@/modules/planilha-mae/ListasRegras";

export default function Pagina() {
  const { ctx } = useSessao();
  return (
    <>
      <PageHeader
        rotulo="Administração"
        titulo="Listas e regras"
        descricao="Categorias, leis, estados, hubs, fontes e regras de preenchimento da Planilha Mãe. Também ficam na aba Listas e regras da própria planilha."
      />
      <ListasRegras podeEditar={(ctx.ferramentas["planilha-mae"] ?? 0) >= 3} />
    </>
  );
}
