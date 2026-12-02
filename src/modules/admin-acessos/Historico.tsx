import { useState } from "react";
import { Search } from "lucide-react";
import { formatarDataHora } from "@/lib/utils";
import { CARGO_LABEL, NIVEL_LABEL, SITUACAO_LABEL, type Cargo, type NivelAcesso, type RegistroAuditoria, type SituacaoPessoa } from "@/lib/dominio";
import { useAuditoriaAcessos, type DadosOrg } from "@/core/data/org";
import { Card } from "@/components/ui/card";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Linha = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Transforma um registro de auditoria numa frase legível. */
export function descrever(r: RegistroAuditoria, dados: DadosOrg): string {
  const pessoa = (id: unknown) => dados.pessoas.find((p) => p.id === id)?.nome ?? "(pessoa removida)";
  const equipe = (id: unknown) => dados.equipes.find((e) => e.id === id)?.nome ?? "(equipe removida)";
  const antes = (r.dados.antes ?? null) as Linha | null;
  const depois = (r.dados.depois ?? null) as Linha | null;
  const alvo = depois ?? antes ?? {};

  switch (r.entidade) {
    case "acessos_equipe":
      if (r.acao === "delete") return `removeu o acesso de ${pessoa(alvo.pessoa_id)} em ${equipe(alvo.equipe_id)}`;
      return `definiu ${NIVEL_LABEL[str(alvo.nivel) as NivelAcesso] ?? str(alvo.nivel)} para ${pessoa(alvo.pessoa_id)} em ${equipe(alvo.equipe_id)}${
        antes ? ` (antes: ${NIVEL_LABEL[str(antes.nivel) as NivelAcesso] ?? str(antes.nivel)})` : ""
      }`;
    case "equipe_membros":
      return r.acao === "delete"
        ? `removeu ${pessoa(alvo.pessoa_id)} da equipe ${equipe(alvo.equipe_id)}`
        : `adicionou ${pessoa(alvo.pessoa_id)} à equipe ${equipe(alvo.equipe_id)}`;
    case "equipe_coordenadores":
      return r.acao === "delete"
        ? `tirou ${pessoa(alvo.pessoa_id)} da coordenação de ${equipe(alvo.equipe_id)}`
        : `colocou ${pessoa(alvo.pessoa_id)} na coordenação de ${equipe(alvo.equipe_id)}`;
    case "hierarquia": {
      const tipo = str(alvo.tipo) === "lider_direto" ? "líder direto" : "coordenador";
      return r.acao === "delete"
        ? `removeu o ${tipo} de ${pessoa(alvo.pessoa_id)}`
        : `definiu ${pessoa(alvo.superior_id)} como ${tipo} de ${pessoa(alvo.pessoa_id)}`;
    }
    case "equipes":
      if (r.acao === "insert") return `criou a equipe ${str(alvo.nome)}`;
      if (r.acao === "delete") return `excluiu a equipe ${str(alvo.nome)}`;
      if (antes && depois && antes.lider_id !== depois.lider_id)
        return `definiu ${depois.lider_id ? pessoa(depois.lider_id) : "ninguém"} como líder de ${str(depois.nome)}`;
      return `editou a equipe ${str(alvo.nome)}`;
    case "pessoas": {
      if (r.acao === "insert") return `cadastrou ${str(alvo.nome)}`;
      if (r.acao === "delete") return `excluiu ${str(alvo.nome)}`;
      if (!antes || !depois) return `alterou ${str(alvo.nome)}`;
      const partes: string[] = [];
      if (antes.cargo !== depois.cargo)
        partes.push(`cargo: ${CARGO_LABEL[antes.cargo as Cargo]} → ${CARGO_LABEL[depois.cargo as Cargo]}`);
      if (antes.situacao !== depois.situacao)
        partes.push(
          `situação: ${SITUACAO_LABEL[antes.situacao as SituacaoPessoa]} → ${SITUACAO_LABEL[depois.situacao as SituacaoPessoa]}`,
        );
      if (antes.user_id !== depois.user_id) partes.push(depois.user_id ? `login vinculado (${str(depois.usuario)})` : "login desvinculado");
      return partes.length ? `alterou ${str(depois.nome)}: ${partes.join("; ")}` : `editou o perfil de ${str(depois.nome)}`;
    }
    case "solicitacoes_acesso":
      if (r.acao === "aprovar_solicitacao") return `aprovou o acesso de ${pessoa(r.dados.pessoa_id)}`;
      if (r.acao === "recusar_solicitacao") return `recusou uma solicitação${r.dados.motivo ? ` (${str(r.dados.motivo)})` : ""}`;
      return r.acao;
    default:
      return `${r.acao} em ${r.entidade}`;
  }
}

export function Historico({ dados }: { dados: DadosOrg }) {
  const q = useAuditoriaAcessos();
  const [busca, setBusca] = useState("");

  if (q.error) return <Erro erro={q.error} tentar={() => q.refetch()} />;
  if (q.isLoading) return <Carregando linhas={8} />;

  const ator = (id: string | null) => (id ? (dados.pessoas.find((p) => p.id === id)?.nome ?? "—") : "Sistema");
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const linhas = (q.data ?? [])
    .map((r) => ({ r, quem: ator(r.ator_id), frase: descrever(r, dados) }))
    // Edições de contato feitas pela própria pessoa não poluem o histórico de acessos.
    .filter(({ frase }) => !frase.startsWith("editou o perfil"))
    .filter(({ quem, frase }) => !termo || `${quem} ${frase}`.toLocaleLowerCase("pt-BR").includes(termo));

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Label htmlFor="hist-busca" className="sr-only">
          Buscar no histórico
        </Label>
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="hist-busca"
          className="pl-9"
          placeholder="Buscar por pessoa ou equipe"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>
      {linhas.length === 0 ? (
        <Vazio titulo="Nada no histórico ainda." />
      ) : (
        <Card>
          <ol className="divide-y divide-border">
            {linhas.map(({ r, quem, frase }) => (
              <li key={r.id} className="flex flex-col gap-0.5 px-5 py-3 text-sm sm:flex-row sm:items-center sm:gap-4">
                <time className="num w-36 shrink-0 text-xs text-muted-foreground" dateTime={r.created_at}>
                  {formatarDataHora(r.created_at)}
                </time>
                <p>
                  <strong>{quem}</strong> {frase}
                </p>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}
