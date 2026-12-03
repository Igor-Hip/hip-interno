import { Link } from "react-router-dom";
import { CARGO_LABEL, type Equipe, type Pessoa } from "@/lib/dominio";
import { useEquipes, useHierarquia, useMembros, usePessoas } from "@/core/data/org";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Carregando, Erro } from "@/components/ui/estados";
import { PageHeader } from "@/components/ui/page-header";

/** Organograma gerado da tabela de hierarquia (líder direto). Editável em Administração → Acessos → Pessoas. */
export default function Pagina() {
  const pessoas = usePessoas();
  const hierarquia = useHierarquia();
  const membros = useMembros();
  const equipes = useEquipes();
  const consultas = [pessoas, hierarquia, membros, equipes];
  const erro = consultas.find((q) => q.error)?.error;
  if (erro) return <Erro erro={erro} tentar={() => consultas.forEach((q) => q.refetch())} />;
  if (consultas.some((q) => q.isLoading)) return <Carregando linhas={8} />;

  const ativos = pessoas.data!.filter((p) => p.situacao !== "desligado");
  const superior = new Map<string, string>();
  for (const h of hierarquia.data!) if (h.tipo === "lider_direto") superior.set(h.pessoa_id, h.superior_id);
  const filhos = (id: string) =>
    ativos.filter((p) => superior.get(p.id) === id).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const equipesDe = (id: string) =>
    equipes.data!.filter((e) => membros.data!.some((m) => m.pessoa_id === id && m.equipe_id === e.id));

  const ids = new Set(ativos.map((p) => p.id));
  const raizes = ativos.filter((p) => (!superior.has(p.id) || !ids.has(superior.get(p.id)!)) && filhos(p.id).length > 0);
  const soltos = ativos.filter((p) => (!superior.has(p.id) || !ids.has(superior.get(p.id)!)) && filhos(p.id).length === 0);

  return (
    <div>
      <PageHeader
        rotulo="Geral"
        titulo="Organograma"
        descricao="Quem responde a quem, a partir do líder direto de cada pessoa."
      />
      <Card className="overflow-x-auto p-6">
        <ul role="tree" aria-label="Organograma" className="space-y-2">
          {raizes.map((p) => (
            <No key={p.id} p={p} filhos={filhos} equipesDe={equipesDe} nivel={1} />
          ))}
        </ul>
      </Card>
      {soltos.length ? (
        <Card className="mt-6 p-6">
          <p className="mb-3 font-display font-bold">Sem líder direto definido</p>
          <ul className="flex flex-wrap gap-3">
            {soltos.map((p) => (
              <li key={p.id}>
                <Pessoinha p={p} equipes={equipesDe(p.id)} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function No({
  p,
  filhos,
  equipesDe,
  nivel,
}: {
  p: Pessoa;
  filhos: (id: string) => Pessoa[];
  equipesDe: (id: string) => Equipe[];
  nivel: number;
}) {
  const sub = nivel < 12 ? filhos(p.id) : [];
  return (
    <li role="treeitem" aria-level={nivel} aria-expanded={sub.length ? true : undefined}>
      <Pessoinha p={p} equipes={equipesDe(p.id)} />
      {sub.length ? (
        <ul role="group" className="ml-6 mt-2 space-y-2 border-l-2 border-border pl-6">
          {sub.map((f) => (
            <No key={f.id} p={f} filhos={filhos} equipesDe={equipesDe} nivel={nivel + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Pessoinha({ p, equipes }: { p: Pessoa; equipes: Equipe[] }) {
  return (
    <Link
      to={`/perfil/${p.id}`}
      className="inline-flex min-w-[240px] items-center gap-3 rounded-card border border-border bg-surface px-3 py-2 shadow-card hover:border-primary"
    >
      <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} tamanho={36} />
      <span className="min-w-0">
        <span className="block font-semibold leading-tight">{p.nome}</span>
        <span className="block text-xs text-muted-foreground">
          {CARGO_LABEL[p.cargo]}
          {equipes.length ? ` · ${equipes.map((e) => e.nome).join(", ")}` : ""}
        </span>
      </span>
    </Link>
  );
}
