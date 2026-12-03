import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Pencil, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARGO_LABEL, type Equipe, type Pessoa } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useEquipes, useHierarquia, useMembros, usePessoas } from "@/core/data/org";
import { podeGerirPessoa } from "@/core/permissoes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Carregando, Erro } from "@/components/ui/estados";
import { PageHeader } from "@/components/ui/page-header";
import { superioresDoOrganograma } from "./arvore";

/** Nós recolhidos: guardados no navegador, por pessoa logada. Só muda a visão de quem recolheu. */
function useRecolhidos(pessoaId: string) {
  const chave = `hip:organograma:recolhidos:${pessoaId}`;
  const [recolhidos, setRecolhidos] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(chave) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const gravar = useCallback(
    (novo: Set<string>) => {
      setRecolhidos(novo);
      localStorage.setItem(chave, JSON.stringify([...novo]));
    },
    [chave],
  );
  return [recolhidos, gravar] as const;
}

export default function Pagina() {
  const { ctx } = useSessao();
  const pessoas = usePessoas();
  const hierarquia = useHierarquia();
  const membros = useMembros();
  const equipes = useEquipes();
  const [recolhidos, setRecolhidos] = useRecolhidos(ctx.pessoaId);
  const consultas = [pessoas, hierarquia, membros, equipes];
  const erro = consultas.find((q) => q.error)?.error;
  if (erro) return <Erro erro={erro} tentar={() => consultas.forEach((q) => q.refetch())} />;
  if (consultas.some((q) => q.isLoading)) return <Carregando linhas={8} />;

  const ativos = pessoas.data!.filter((p) => p.situacao !== "desligado");
  const ids = new Set(ativos.map((p) => p.id));
  const superior = superioresDoOrganograma(hierarquia.data!);
  const temSuperior = (id: string) => superior.has(id) && ids.has(superior.get(id)!);
  const filhos = (id: string) =>
    ativos.filter((p) => superior.get(p.id) === id).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const equipesDe = (id: string) =>
    equipes.data!.filter((e) => membros.data!.some((m) => m.pessoa_id === id && m.equipe_id === e.id));
  const gerencia = (id: string) => podeGerirPessoa(ctx, id, membros.data!);

  const raizes = ativos.filter((p) => !temSuperior(p.id) && filhos(p.id).length > 0);
  const soltos = ativos.filter((p) => !temSuperior(p.id) && filhos(p.id).length === 0);
  const comFilhos = ativos.filter((p) => filhos(p.id).length > 0).map((p) => p.id);

  const alternar = (id: string) => {
    const novo = new Set(recolhidos);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setRecolhidos(novo);
  };

  return (
    <div>
      <PageHeader
        rotulo="Geral"
        titulo="Organograma"
        descricao="Cada pessoa fica abaixo do seu líder direto ou, sem ele, do seu coordenador. Recolher e abrir só muda a sua visão."
        acoes={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setRecolhidos(new Set())}>
              <ChevronsUpDown /> Abrir tudo
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setRecolhidos(new Set(comFilhos))}>
              <ChevronsDownUp /> Recolher tudo
            </Button>
          </div>
        }
      />
      <Card className="overflow-x-auto p-6">
        <ul role="tree" aria-label="Organograma" className="space-y-2">
          {raizes.map((p) => (
            <No
              key={p.id}
              p={p}
              nivel={1}
              filhos={filhos}
              equipesDe={equipesDe}
              gerencia={gerencia}
              recolhidos={recolhidos}
              alternar={alternar}
            />
          ))}
        </ul>
      </Card>
      {soltos.length ? (
        <Card className="mt-6 p-6">
          <p className="mb-3 font-display font-bold">Sem líder direto nem coordenador definido</p>
          <ul className="flex flex-wrap gap-3">
            {soltos.map((p) => (
              <li key={p.id}>
                <Pessoinha p={p} equipes={equipesDe(p.id)} gerencia={gerencia(p.id)} />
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
  nivel,
  filhos,
  equipesDe,
  gerencia,
  recolhidos,
  alternar,
}: {
  p: Pessoa;
  nivel: number;
  filhos: (id: string) => Pessoa[];
  equipesDe: (id: string) => Equipe[];
  gerencia: (id: string) => boolean;
  recolhidos: Set<string>;
  alternar: (id: string) => void;
}) {
  const sub = nivel < 12 ? filhos(p.id) : [];
  const aberto = !recolhidos.has(p.id);
  return (
    <li role="treeitem" aria-level={nivel} aria-expanded={sub.length ? aberto : undefined}>
      <div className="flex items-center gap-1.5">
        {sub.length ? (
          <button
            type="button"
            onClick={() => alternar(p.id)}
            aria-label={aberto ? `Recolher equipe de ${p.nome}` : `Abrir equipe de ${p.nome}`}
            className="flex size-7 shrink-0 items-center justify-center rounded-field text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <ChevronRight className={cn("size-4 transition-transform", aberto && "rotate-90")} />
          </button>
        ) : (
          <span className="size-7 shrink-0" aria-hidden />
        )}
        <Pessoinha p={p} equipes={equipesDe(p.id)} gerencia={gerencia(p.id)} />
        {sub.length && !aberto ? (
          <span className="text-xs text-muted-foreground">
            {sub.length} {sub.length === 1 ? "pessoa" : "pessoas"}
          </span>
        ) : null}
      </div>
      {sub.length && aberto ? (
        <ul role="group" className="ml-[13px] mt-2 space-y-2 border-l-2 border-border pl-7">
          {sub.map((f) => (
            <No
              key={f.id}
              p={f}
              nivel={nivel + 1}
              filhos={filhos}
              equipesDe={equipesDe}
              gerencia={gerencia}
              recolhidos={recolhidos}
              alternar={alternar}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Pessoinha({ p, equipes, gerencia }: { p: Pessoa; equipes: Equipe[]; gerencia: boolean }) {
  return (
    <span className="inline-flex min-w-[260px] items-center gap-3 rounded-card border border-border bg-surface px-3 py-2 shadow-card">
      <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} tamanho={36} />
      <span className="min-w-0 flex-1">
        <Link to={`/perfil/${p.id}`} className="block font-semibold leading-tight hover:text-primary hover:underline">
          {p.nome}
        </Link>
        <span className="block text-xs text-muted-foreground">
          {CARGO_LABEL[p.cargo]}
          {equipes.length ? ` · ${equipes.map((e) => e.nome).join(", ")}` : ""}
        </span>
      </span>
      {gerencia ? (
        <span className="flex shrink-0 gap-0.5">
          <Link
            to={`/perfil/${p.id}`}
            title="Abrir perfil"
            aria-label={`Abrir perfil de ${p.nome}`}
            className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <UserRound className="size-4" />
          </Link>
          <Link
            to={`/perfil/${p.id}?editar=1`}
            title="Editar cargo e hierarquia"
            aria-label={`Editar cargo e hierarquia de ${p.nome}`}
            className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <Pencil className="size-4" />
          </Link>
        </span>
      ) : null}
    </span>
  );
}
