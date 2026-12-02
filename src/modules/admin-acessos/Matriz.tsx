import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Lock, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { cn } from "@/lib/utils";
import { CARGO_LABEL, CARGOS, NIVEL_LABEL, type Cargo, type NivelAcesso } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useRecarregarOrg, type DadosOrg } from "@/core/data/org";
import { podeConcederEm } from "@/core/modules/visibilidade";
import { nivelEfetivo, type MotivoGestao } from "@/core/permissoes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Vazio } from "@/components/ui/estados";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChipNivel } from "./ChipNivel";

const MOTIVO: Record<MotivoGestao, string> = {
  cargo: "Acesso total pelo cargo (direção, PM ou admin).",
  coordenacao: "Coordena esta equipe.",
  lideranca: "Líder desta equipe com cargo de Líder de Equipe.",
};

const CORES_NIVEL: Record<NivelAcesso, string> = {
  sem_acesso: "bg-surface-2 text-muted-foreground",
  leitor: "bg-primary/[.14] text-ink-blue border-primary/30",
  operador: "bg-primary text-white border-primary",
};

async function gravarNivel(pessoaId: string, equipeId: string, nivel: NivelAcesso) {
  if (nivel === "sem_acesso") {
    return supabase.from("acessos_equipe").delete().eq("pessoa_id", pessoaId).eq("equipe_id", equipeId);
  }
  return supabase
    .from("acessos_equipe")
    .upsert({ pessoa_id: pessoaId, equipe_id: equipeId, nivel }, { onConflict: "pessoa_id,equipe_id" });
}

export function Matriz({ dados }: { dados: DadosOrg }) {
  const { ctx } = useSessao();
  const recarregar = useRecarregarOrg();
  const [busca, setBusca] = useState("");
  const [cargo, setCargo] = useState<Cargo | "">("");
  const [mostrarDesligados, setMostrarDesligados] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const equipesGeriveis = dados.equipes.filter((e) => podeConcederEm(ctx, e.id));
  const [loteEquipe, setLoteEquipe] = useState(equipesGeriveis[0]?.id ?? "");
  const [loteNivel, setLoteNivel] = useState<NivelAcesso>("leitor");
  const [salvando, setSalvando] = useState(false);

  const linhas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return dados.pessoas.filter(
      (p) =>
        (mostrarDesligados || p.situacao !== "desligado") &&
        (!cargo || p.cargo === cargo) &&
        (!termo || p.nome.toLocaleLowerCase("pt-BR").includes(termo) || (p.usuario ?? "").includes(termo)),
    );
  }, [dados.pessoas, busca, cargo, mostrarDesligados]);

  async function mudar(pessoaId: string, equipeId: string, nivel: NivelAcesso) {
    const { error } = await gravarNivel(pessoaId, equipeId, nivel);
    if (error) toast.error(mensagemErro(error));
    else toast.success("Acesso atualizado.");
    await recarregar();
  }

  async function aplicarLote() {
    if (!loteEquipe || selecionados.size === 0) return;
    setSalvando(true);
    const resultados = await Promise.all([...selecionados].map((id) => gravarNivel(id, loteEquipe, loteNivel)));
    setSalvando(false);
    const falhas = resultados.filter((r) => r.error);
    if (falhas.length) toast.error(`${falhas.length} alteração(ões) falharam: ${mensagemErro(falhas[0]!.error)}`);
    else toast.success(`${resultados.length} acesso(s) atualizados.`);
    setSelecionados(new Set());
    await recarregar();
  }

  const todosMarcados = linhas.length > 0 && linhas.every((p) => selecionados.has(p.id));
  const algunsMarcados = linhas.some((p) => selecionados.has(p.id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Label htmlFor="mz-busca" className="sr-only">
            Buscar pessoa
          </Label>
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="mz-busca"
            placeholder="Buscar pessoa"
            className="pl-9"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="mz-cargo" className="sr-only">
            Filtrar por cargo
          </Label>
          <NativeSelect id="mz-cargo" value={cargo} onChange={(e) => setCargo(e.target.value as Cargo | "")}>
            <option value="">Todos os cargos</option>
            {CARGOS.map((c) => (
              <option key={c} value={c}>
                {CARGO_LABEL[c]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <label className="flex h-10 items-center gap-2 text-sm">
          <Checkbox checked={mostrarDesligados} onCheckedChange={(v) => setMostrarDesligados(v === true)} />
          Mostrar desligados
        </label>
      </div>

      {selecionados.size > 0 ? (
        <div
          className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-card border border-primary/30 bg-surface p-3 shadow-card"
          role="region"
          aria-label="Edição em lote"
        >
          <span className="text-sm font-semibold">
            <span className="num">{selecionados.size}</span> selecionada(s)
          </span>
          <NativeSelect
            aria-label="Equipe do lote"
            className="h-9 w-auto"
            value={loteEquipe}
            onChange={(e) => setLoteEquipe(e.target.value)}
          >
            {equipesGeriveis.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Nível do lote"
            className="h-9 w-auto"
            value={loteNivel}
            onChange={(e) => setLoteNivel(e.target.value as NivelAcesso)}
          >
            {(Object.keys(NIVEL_LABEL) as NivelAcesso[]).map((n) => (
              <option key={n} value={n}>
                {NIVEL_LABEL[n]}
              </option>
            ))}
          </NativeSelect>
          <Button size="sm" onClick={aplicarLote} disabled={salvando || !loteEquipe}>
            Aplicar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelecionados(new Set())}>
            Limpar seleção
          </Button>
        </div>
      ) : null}

      {linhas.length === 0 ? (
        <Vazio titulo="Ninguém encontrado com estes filtros." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">Nível de acesso de cada pessoa em cada equipe</caption>
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="w-10 px-4 py-2.5">
                  <Checkbox
                    aria-label="Selecionar todos"
                    checked={todosMarcados ? true : algunsMarcados ? "indeterminate" : false}
                    onCheckedChange={(v) => setSelecionados(v === true ? new Set(linhas.map((p) => p.id)) : new Set())}
                  />
                </th>
                <th scope="col" className="sticky left-0 bg-surface-2 px-4 py-2.5 font-semibold">
                  Pessoa
                </th>
                {dados.equipes.map((e) => (
                  <th key={e.id} scope="col" className="px-3 py-2.5 font-semibold">
                    <span className="flex items-center gap-1.5 normal-case tracking-normal">
                      <span className="size-2 rounded-full" style={{ backgroundColor: e.cor }} />
                      {e.nome}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {linhas.map((p) => (
                <tr key={p.id} className="h-11 hover:bg-surface-2/50">
                  <td className="px-4">
                    <Checkbox
                      aria-label={`Selecionar ${p.nome}`}
                      checked={selecionados.has(p.id)}
                      onCheckedChange={(v) =>
                        setSelecionados((s) => {
                          const n = new Set(s);
                          if (v === true) n.add(p.id);
                          else n.delete(p.id);
                          return n;
                        })
                      }
                    />
                  </td>
                  <th scope="row" className="sticky left-0 bg-surface px-4 py-1.5 text-left font-normal">
                    <Link to={`/perfil/${p.id}`} className="flex items-center gap-2.5 hover:underline">
                      <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} tamanho={28} />
                      <span>
                        <span className="block font-semibold">{p.nome}</span>
                        <span className="block text-xs text-muted-foreground">{CARGO_LABEL[p.cargo]}</span>
                      </span>
                    </Link>
                  </th>
                  {dados.equipes.map((e) => {
                    const calc = nivelEfetivo(p, e, dados.coordenadores, dados.acessos);
                    if (calc.implicito) {
                      return (
                        <td key={e.id} className="px-3" title={MOTIVO[calc.implicito]}>
                          <ChipNivel nivel={3} />
                          <span className="sr-only">{MOTIVO[calc.implicito]}</span>
                        </td>
                      );
                    }
                    if (!podeConcederEm(ctx, e.id)) {
                      return (
                        <td key={e.id} className="px-3 text-muted-foreground" title="Você não concede acesso nesta equipe.">
                          {p.id === ctx.pessoaId ? (
                            <ChipNivel nivel={calc.nivel} />
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs">
                              <Lock className="size-3.5" aria-hidden /> <span className="sr-only">Sem permissão para ver</span>—
                            </span>
                          )}
                        </td>
                      );
                    }
                    const atual = dados.acessos.find((a) => a.pessoa_id === p.id && a.equipe_id === e.id)?.nivel ?? "sem_acesso";
                    return (
                      <td key={e.id} className="px-3">
                        <NativeSelect
                          aria-label={`Nível de ${p.nome} em ${e.nome}`}
                          className={cn("h-8 w-[130px] rounded-full px-3 text-xs font-semibold", CORES_NIVEL[atual])}
                          value={atual}
                          onChange={(ev) => mudar(p.id, e.id, ev.target.value as NivelAcesso)}
                        >
                          {(Object.keys(NIVEL_LABEL) as NivelAcesso[]).map((n) => (
                            <option key={n} value={n} className="bg-surface text-foreground">
                              {NIVEL_LABEL[n]}
                            </option>
                          ))}
                        </NativeSelect>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">
        &quot;Gestão&quot; vem do cargo ou da função (direção, PM, admin, coordenação da equipe ou líder com cargo de Líder
        de Equipe) e não é editada aqui. Para mudar, altere o cargo na aba Pessoas ou a liderança em Administração →
        Equipes.
      </p>
    </div>
  );
}
