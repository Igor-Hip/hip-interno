import { useMemo, useState, type FormEvent } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Check, Loader2, MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { formatarDataHora } from "@/lib/utils";
import { CARGO_LABEL, NIVEL_LABEL, type Cargo, type NivelAcesso, type Solicitacao } from "@/lib/dominio";
import { normalizarUsuario } from "@/lib/usuario";
import { useSessao } from "@/core/auth/AuthProvider";
import { useRecarregarOrg, type DadosOrg } from "@/core/data/org";
import { acessoTotal, podeConcederEm } from "@/core/modules/visibilidade";
import { cargosAtribuiveis, podeGerirPessoa } from "@/core/permissoes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro, Vazio } from "@/components/ui/estados";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

function Aprovar({ s, dados, fechar }: { s: Solicitacao; dados: DadosOrg; fechar: () => void }) {
  const { ctx } = useSessao();
  const recarregar = useRecarregarOrg();
  const total = acessoTotal(ctx);
  const equipesPermitidas = dados.equipes.filter((e) => podeConcederEm(ctx, e.id));

  // Pessoas do organograma ainda sem login, que eu posso gerir. Sugere a de nome parecido.
  const semLogin = dados.pessoas.filter((p) => !p.user_id && podeGerirPessoa(ctx, p.id, dados.membros));
  const sugestao = useMemo(() => {
    const alvo = normalizarUsuario(s.nome);
    return semLogin.find((p) => {
      const n = normalizarUsuario(p.nome);
      return alvo.startsWith(n) || n.startsWith(alvo.split(".")[0] ?? alvo);
    });
  }, [s.nome, semLogin]);

  const [pessoaId, setPessoaId] = useState<string>(sugestao?.id ?? "");
  const vinculada = dados.pessoas.find((p) => p.id === pessoaId);
  const [nome, setNome] = useState(s.nome);
  const [cargo, setCargo] = useState<Cargo>(vinculada?.cargo ?? "membro");
  const equipeDaPessoa = vinculada && dados.membros.find((m) => m.pessoa_id === vinculada.id)?.equipe_id;
  const [equipeId, setEquipeId] = useState<string>(
    (equipeDaPessoa && equipesPermitidas.some((e) => e.id === equipeDaPessoa) ? equipeDaPessoa : equipesPermitidas[0]?.id) ?? "",
  );
  const [nivel, setNivel] = useState<NivelAcesso>("operador");
  const [salvando, setSalvando] = useState(false);

  function trocarPessoa(id: string) {
    setPessoaId(id);
    const p = dados.pessoas.find((x) => x.id === id);
    if (p) {
      setCargo(p.cargo);
      const eq = dados.membros.find((m) => m.pessoa_id === p.id)?.equipe_id;
      if (eq && equipesPermitidas.some((e) => e.id === eq)) setEquipeId(eq);
    }
  }

  const opcoesCargo = cargosAtribuiveis(ctx.cargo, ctx.adminSistema);
  const cargoBloqueado = !opcoesCargo.includes(cargo);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.rpc("aprovar_solicitacao", {
      p_solicitacao: s.id,
      p_cargo: cargo,
      p_equipe_id: equipeId || null,
      p_nivel: nivel,
      p_pessoa_id: pessoaId || null,
      p_nome: pessoaId ? null : nome,
    });
    setSalvando(false);
    if (error) {
      toast.error(mensagemErro(error));
      return;
    }
    toast.success(`Acesso de ${vinculada?.nome ?? nome} aprovado.`);
    await recarregar();
    fechar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Aprovar acesso</DialogTitle>
          <DialogDescription>
            {s.nome} pediu acesso com o usuário <strong>{s.usuario}</strong>. Padrão: operador na equipe escolhida e sem
            acesso às demais.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <Campo
            id="ap-pessoa"
            rotulo="Vincular a"
            ajuda={sugestao ? `Sugestão pelo nome: ${sugestao.nome}.` : "Escolha a pessoa do organograma, se ela já existir."}
          >
            <NativeSelect id="ap-pessoa" value={pessoaId} onChange={(e) => trocarPessoa(e.target.value)}>
              <option value="">Criar pessoa nova</option>
              {semLogin.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome} ({CARGO_LABEL[p.cargo]}, sem login)
                </option>
              ))}
            </NativeSelect>
          </Campo>
          {!pessoaId ? (
            <Campo id="ap-nome" rotulo="Nome">
              <Input id="ap-nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
            </Campo>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo id="ap-cargo" rotulo="Cargo">
              <NativeSelect
                id="ap-cargo"
                value={cargo}
                onChange={(e) => setCargo(e.target.value as Cargo)}
                disabled={cargoBloqueado}
              >
                {(cargoBloqueado ? [cargo] : opcoesCargo).map((c) => (
                  <option key={c} value={c}>
                    {CARGO_LABEL[c]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="ap-equipe" rotulo="Equipe">
              <NativeSelect id="ap-equipe" value={equipeId} onChange={(e) => setEquipeId(e.target.value)} required={!total}>
                {total ? <option value="">Nenhuma por enquanto</option> : null}
                {equipesPermitidas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="ap-nivel" rotulo="Nível inicial">
              <NativeSelect
                id="ap-nivel"
                value={nivel}
                onChange={(e) => setNivel(e.target.value as NivelAcesso)}
                disabled={!equipeId}
              >
                <option value="operador">{NIVEL_LABEL.operador}</option>
                <option value="leitor">{NIVEL_LABEL.leitor}</option>
              </NativeSelect>
            </Campo>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando || (!pessoaId && !nome.trim())}>
              {salvando ? <Loader2 className="animate-spin" /> : <Check />}
              Aprovar acesso
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Recusar({ s, fechar }: { s: Solicitacao; fechar: () => void }) {
  const recarregar = useRecarregarOrg();
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.rpc("recusar_solicitacao", { p_solicitacao: s.id, p_motivo: motivo || null });
    setSalvando(false);
    if (error) {
      toast.error(mensagemErro(error));
      return;
    }
    toast.success("Solicitação recusada.");
    await recarregar();
    fechar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent largura="max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Recusar solicitação</DialogTitle>
          <DialogDescription>
            {s.nome} ({s.usuario}) verá o motivo na tela de login.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <Campo id="rc-motivo" rotulo="Motivo (opcional)">
            <Textarea id="rc-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Campo>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={salvando}>
              {salvando ? <Loader2 className="animate-spin" /> : <X />}
              Recusar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Solicitacoes({
  dados,
  consulta,
}: {
  dados: DadosOrg;
  consulta: UseQueryResult<Solicitacao[]>;
}) {
  const [aprovando, setAprovando] = useState<Solicitacao | null>(null);
  const [recusando, setRecusando] = useState<Solicitacao | null>(null);

  if (consulta.error) return <Erro erro={consulta.error} tentar={() => consulta.refetch()} />;
  if (consulta.isLoading) return <Carregando />;

  const todas = consulta.data ?? [];
  const pendentes = todas.filter((s) => s.status === "pendente");
  const decididas = todas.filter((s) => s.status !== "pendente").slice(0, 20);
  const nome = (id: string | null) => dados.pessoas.find((p) => p.id === id)?.nome ?? "—";

  return (
    <div className="space-y-8">
      {pendentes.length === 0 ? (
        <Vazio titulo="Nenhuma solicitação pendente.">
          Quem usar &quot;Solicitar acesso&quot; na tela de login aparece aqui.
        </Vazio>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {pendentes.map((s) => (
            <li key={s.id}>
              <Card className="flex h-full flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-lg font-bold">{s.nome}</p>
                    <p className="text-sm text-muted-foreground">
                      Usuário <strong className="text-foreground">{s.usuario}</strong> · {formatarDataHora(s.created_at)}
                    </p>
                  </div>
                  <Chip tom="info">Pendente</Chip>
                </div>
                {s.mensagem ? (
                  <p className="flex gap-2 rounded-field bg-surface-2 p-3 text-sm">
                    <MessageSquare className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {s.mensagem}
                  </p>
                ) : null}
                <div className="mt-auto flex gap-2">
                  <Button size="sm" onClick={() => setAprovando(s)}>
                    <Check /> Aprovar
                  </Button>
                  <Button size="sm" variant="destructive-text" onClick={() => setRecusando(s)}>
                    <X /> Recusar
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {decididas.length > 0 ? (
        <section>
          <h2 className="mb-3 text-base font-bold">Decididas recentemente</h2>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-2 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Pessoa</th>
                  <th className="px-4 py-2.5 font-semibold">Situação</th>
                  <th className="px-4 py-2.5 font-semibold">Decidido por</th>
                  <th className="px-4 py-2.5 font-semibold">Quando</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {decididas.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5">
                      {s.nome} <span className="text-muted-foreground">({s.usuario})</span>
                    </td>
                    <td className="px-4 py-2.5">
                      {s.status === "aprovada" ? (
                        <Chip tom="sucesso">
                          <Check /> Aprovada
                        </Chip>
                      ) : (
                        <Chip tom="perigo" title={s.motivo ?? undefined}>
                          <X /> Recusada
                        </Chip>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{nome(s.decidido_por)}</td>
                    <td className="num px-4 py-2.5">{s.decidido_em ? formatarDataHora(s.decidido_em) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      ) : null}

      {aprovando ? <Aprovar s={aprovando} dados={dados} fechar={() => setAprovando(null)} /> : null}
      {recusando ? <Recusar s={recusando} fechar={() => setRecusando(null)} /> : null}
    </div>
  );
}
