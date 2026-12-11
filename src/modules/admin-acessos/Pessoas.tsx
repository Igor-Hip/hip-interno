import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import {
  CARGO_LABEL,
  SITUACAO_LABEL,
  type Cargo,
  type SituacaoPessoa,
  type TipoHierarquia,
} from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useRecarregarOrg, type DadosOrg } from "@/core/data/org";
import { acessoTotal, podeConcederEm } from "@/core/modules/visibilidade";
import { AcoesLogin } from "./Logins";
import { cargosAtribuiveis, podeGerirPessoa } from "@/core/permissoes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Input, NativeSelect } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

function NovaPessoa({ dados, fechar }: { dados: DadosOrg; fechar: () => void }) {
  const { ctx } = useSessao();
  const recarregar = useRecarregarOrg();
  const equipes = dados.equipes.filter((e) => podeConcederEm(ctx, e.id));
  const [nome, setNome] = useState("");
  const [cargo, setCargo] = useState<Cargo>("membro");
  const [equipeId, setEquipeId] = useState(equipes[0]?.id ?? "");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { data, error } = await supabase.from("pessoas").insert({ nome: nome.trim(), cargo }).select("id").single();
    if (!error && data && equipeId) {
      const id = (data as { id: string }).id;
      const r1 = await supabase.from("equipe_membros").insert({ equipe_id: equipeId, pessoa_id: id });
      const r2 = await supabase.from("acessos_equipe").insert({ pessoa_id: id, equipe_id: equipeId, nivel: "operador" });
      const err = r1.error ?? r2.error;
      if (err) toast.error(mensagemErro(err));
    }
    setSalvando(false);
    if (error) {
      toast.error(mensagemErro(error));
      return;
    }
    toast.success(`${nome.trim()} cadastrada(o). Crie o login pela coluna Ações.`);
    await recarregar();
    fechar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent largura="max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Nova pessoa</DialogTitle>
          <DialogDescription>
            Cadastra a pessoa no organograma. Depois, crie o login dela pela coluna Ações (ou ela solicita acesso e você aprova).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <Campo id="np-nome" rotulo="Nome">
            <Input id="np-nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="np-cargo" rotulo="Cargo">
              <NativeSelect id="np-cargo" value={cargo} onChange={(e) => setCargo(e.target.value as Cargo)}>
                {cargosAtribuiveis(ctx.cargo, ctx.adminSistema).map((c) => (
                  <option key={c} value={c}>
                    {CARGO_LABEL[c]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="np-equipe" rotulo="Equipe" ajuda="Entra como operador nela.">
              <NativeSelect id="np-equipe" value={equipeId} onChange={(e) => setEquipeId(e.target.value)}>
                <option value="">Não alocada</option>
                {equipes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando || !nome.trim()}>
              {salvando ? <Loader2 className="animate-spin" /> : null}
              Cadastrar pessoa
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Pessoas({ dados }: { dados: DadosOrg }) {
  const { ctx } = useSessao();
  const recarregar = useRecarregarOrg();
  const [nova, setNova] = useState(false);
  const opcoesCargo = cargosAtribuiveis(ctx.cargo, ctx.adminSistema);
  const superiores = dados.pessoas.filter((p) => p.situacao !== "desligado");
  const total = acessoTotal(ctx);

  async function atualizar(id: string, campos: Record<string, unknown>) {
    const { error, count } = await supabase.from("pessoas").update(campos, { count: "exact" }).eq("id", id);
    if (error) toast.error(mensagemErro(error));
    else if (count === 0) toast.error("Você não tem permissão para alterar esta pessoa.");
    else toast.success("Alteração salva.");
    await recarregar();
  }

  async function definirSuperior(pessoaId: string, tipo: TipoHierarquia, superiorId: string) {
    const { error } = superiorId
      ? await supabase
          .from("hierarquia")
          .upsert({ pessoa_id: pessoaId, tipo, superior_id: superiorId }, { onConflict: "pessoa_id,tipo" })
      : await supabase.from("hierarquia").delete().eq("pessoa_id", pessoaId).eq("tipo", tipo);
    if (error) toast.error(mensagemErro(error));
    else toast.success("Hierarquia atualizada.");
    await recarregar();
  }

  const superiorDe = (id: string, tipo: TipoHierarquia) =>
    dados.hierarquia.find((h) => h.pessoa_id === id && h.tipo === tipo)?.superior_id ?? "";

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setNova(true)}>
          <Plus /> Nova pessoa
        </Button>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">Pessoa</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Login</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Cargo</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Situação</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Líder direto</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Coordenador</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">Equipes</th>
              {total ? <th scope="col" className="px-3 py-2.5 font-semibold">Ações</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {dados.pessoas.map((p) => {
              const gere = podeGerirPessoa(ctx, p.id, dados.membros);
              const cargoTravado = !opcoesCargo.includes(p.cargo);
              const equipes = dados.equipes.filter((e) =>
                dados.membros.some((m) => m.pessoa_id === p.id && m.equipe_id === e.id),
              );
              return (
                <tr key={p.id} className={p.situacao === "desligado" ? "opacity-60" : undefined}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    <Link to={`/perfil/${p.id}`} className="flex items-center gap-2.5 hover:underline">
                      <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} tamanho={28} />
                      <span className="font-semibold">{p.nome}</span>
                      {p.admin_sistema ? <Chip tom="ciano">Admin do sistema</Chip> : null}
                    </Link>
                  </th>
                  <td className="px-3">
                    {p.usuario ? <span className="font-mono text-xs">{p.usuario}</span> : <Chip>Sem login</Chip>}
                  </td>
                  <td className="px-3">
                    <NativeSelect
                      aria-label={`Cargo de ${p.nome}`}
                      className="h-9 w-[170px]"
                      value={p.cargo}
                      disabled={!gere || cargoTravado || p.id === ctx.pessoaId}
                      onChange={(e) => atualizar(p.id, { cargo: e.target.value as Cargo })}
                    >
                      {(cargoTravado ? [p.cargo] : opcoesCargo).map((c) => (
                        <option key={c} value={c}>
                          {CARGO_LABEL[c]}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td className="px-3">
                    <NativeSelect
                      aria-label={`Situação de ${p.nome}`}
                      className="h-9 w-[130px]"
                      value={p.situacao}
                      disabled={!gere || p.id === ctx.pessoaId}
                      onChange={(e) => atualizar(p.id, { situacao: e.target.value as SituacaoPessoa })}
                    >
                      {(Object.keys(SITUACAO_LABEL) as SituacaoPessoa[]).map((s) => (
                        <option key={s} value={s}>
                          {SITUACAO_LABEL[s]}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  {(["lider_direto", "coordenador"] as const).map((tipo) => (
                    <td key={tipo} className="px-3">
                      <NativeSelect
                        aria-label={`${tipo === "lider_direto" ? "Líder direto" : "Coordenador"} de ${p.nome}`}
                        className="h-9 w-[150px]"
                        value={superiorDe(p.id, tipo)}
                        disabled={!gere}
                        onChange={(e) => definirSuperior(p.id, tipo, e.target.value)}
                      >
                        <option value="">—</option>
                        {superiores
                          .filter((s) => s.id !== p.id && (tipo !== "coordenador" || s.cargo !== "membro"))
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nome}
                            </option>
                          ))}
                      </NativeSelect>
                    </td>
                  ))}
                  <td className="px-3">
                    <span className="flex flex-wrap gap-1">
                      {equipes.length ? (
                        equipes.map((e) => (
                          <Chip key={e.id}>
                            <span className="size-2 rounded-full" style={{ backgroundColor: e.cor }} />
                            {e.nome}
                          </Chip>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">Não alocado</span>
                      )}
                    </span>
                  </td>
                  {total ? (
                    <td className="px-3">
                      <AcoesLogin pessoa={p} eu={ctx.pessoaId} souAdminSistema={ctx.adminSistema} />
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-muted-foreground">
        Coordenadores alteram pessoas das equipes que coordenam e pessoas ainda não alocadas. Cargos de Coordenador(a), PM,
        Diretor(a) e Admin só são atribuídos por direção, PM ou admin. Membros de cada equipe são definidos em
        Administração → Equipes.
      </p>
      {nova ? <NovaPessoa dados={dados} fechar={() => setNova(false)} /> : null}
    </div>
  );
}
