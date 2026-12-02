import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Loader2, Mail, Pencil, Phone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { formatarData } from "@/lib/utils";
import { CARGO_LABEL, SITUACAO_LABEL, type Pessoa } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useCoordenadores, useEquipes, useHierarquia, useMembros, usePessoas, useAcessos, useRecarregarOrg } from "@/core/data/org";
import { nivelEfetivo } from "@/core/permissoes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro } from "@/components/ui/estados";
import { Input, Textarea } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NaoEncontrado } from "@/pages/Estados";
import { ChipNivel } from "@/modules/admin-acessos/ChipNivel";

function EditarContato({ pessoa, aberto, fechar }: { pessoa: Pessoa; aberto: boolean; fechar: () => void }) {
  const recarregar = useRecarregarOrg();
  const [f, setF] = useState({
    email_contato: pessoa.email_contato ?? "",
    telefone: pessoa.telefone ?? "",
    funcoes: pessoa.funcoes ?? "",
    areas: pessoa.areas_atuacao.join(", "),
    foto_url: pessoa.foto_url ?? "",
  });
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase
      .from("pessoas")
      .update({
        email_contato: f.email_contato.trim() || null,
        telefone: f.telefone.trim() || null,
        funcoes: f.funcoes.trim() || null,
        foto_url: f.foto_url.trim() || null,
        areas_atuacao: f.areas
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      })
      .eq("id", pessoa.id);
    setSalvando(false);
    if (error) {
      toast.error(mensagemErro(error));
      return;
    }
    toast.success("Perfil atualizado.");
    await recarregar();
    fechar();
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [k]: e.target.value }));

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar meu perfil</DialogTitle>
          <DialogDescription>Cargo, equipe e líder são definidos pela coordenação.</DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="p-email" rotulo="E-mail de contato">
              <Input id="p-email" type="email" value={f.email_contato} onChange={set("email_contato")} />
            </Campo>
            <Campo id="p-tel" rotulo="Telefone">
              <Input id="p-tel" type="tel" value={f.telefone} onChange={set("telefone")} />
            </Campo>
          </div>
          <Campo id="p-funcoes" rotulo="O que eu faço">
            <Textarea id="p-funcoes" rows={3} value={f.funcoes} onChange={set("funcoes")} />
          </Campo>
          <Campo id="p-areas" rotulo="Áreas de atuação" ajuda="Separe por vírgula.">
            <Input id="p-areas" value={f.areas} onChange={set("areas")} />
          </Campo>
          <Campo id="p-foto" rotulo="Foto (URL)" ajuda="O envio de arquivo chega junto com o Storage, na fase 2.">
            <Input id="p-foto" type="url" value={f.foto_url} onChange={set("foto_url")} />
          </Campo>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando}>
              {salvando ? <Loader2 className="animate-spin" /> : null}
              Salvar perfil
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

export default function Pagina() {
  // rota "/perfil/*": vazio = meu perfil; "/perfil/<id>" = outra pessoa
  const alvoId = useParams()["*"]?.split("/")[0] || null;
  const { pessoa: eu } = useSessao();
  const [editando, setEditando] = useState(false);

  const pessoas = usePessoas();
  const equipes = useEquipes();
  const membros = useMembros();
  const coordenadores = useCoordenadores();
  const hierarquia = useHierarquia();
  const acessos = useAcessos();

  const consultas = [pessoas, equipes, membros, coordenadores, hierarquia];
  const erro = consultas.find((q) => q.error)?.error;
  if (erro) return <Erro erro={erro} tentar={() => consultas.forEach((q) => q.refetch())} />;
  if (consultas.some((q) => q.isLoading)) return <Carregando linhas={6} />;

  const p = alvoId ? pessoas.data!.find((x) => x.id === alvoId) : pessoas.data!.find((x) => x.id === eu.id);
  if (!p) return <NaoEncontrado />;
  const proprio = p.id === eu.id;

  const nome = (pid?: string) => pessoas.data!.find((x) => x.id === pid);
  const minhasEquipes = equipes.data!.filter((e) => membros.data!.some((m) => m.pessoa_id === p.id && m.equipe_id === e.id));
  const coordenadas = equipes.data!.filter((e) =>
    coordenadores.data!.some((c) => c.pessoa_id === p.id && c.equipe_id === e.id),
  );
  const liderDireto = nome(hierarquia.data!.find((h) => h.pessoa_id === p.id && h.tipo === "lider_direto")?.superior_id);
  const coordenador = nome(hierarquia.data!.find((h) => h.pessoa_id === p.id && h.tipo === "coordenador")?.superior_id);

  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} tamanho={80} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="rotulo-secao">{proprio ? "Meu perfil" : "Perfil"}</p>
          <h1 className="text-[32px] font-bold">{p.nome}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tom="azul">{CARGO_LABEL[p.cargo]}</Chip>
            {minhasEquipes.map((e) => (
              <Chip key={e.id}>
                <span className="size-2 rounded-full" style={{ backgroundColor: e.cor }} />
                {e.nome}
              </Chip>
            ))}
            {p.situacao !== "ativo" ? <Chip tom="aviso">{SITUACAO_LABEL[p.situacao]}</Chip> : null}
          </div>
        </div>
        {proprio ? (
          <Button variant="secondary" onClick={() => setEditando(true)}>
            <Pencil /> Editar perfil
          </Button>
        ) : null}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Atividade da semana</CardTitle>
            <CardDescription>
              Tarefas incluídas nesta semana, atribuídas, concluídas, em atraso e enviadas para aprovação. Chega com o
              Kanban (fase 1) e o Acompanhamento (fase 2).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {["Tarefas incluídas nesta semana", "Atribuídas", "Concluídas"].map((t, i) => (
                <div key={t} className={i === 0 ? "rounded-card bg-accent-soft p-4" : "rounded-card bg-surface-2 p-4"}>
                  <p className="num font-display text-[32px] font-bold text-muted-foreground">—</p>
                  <p className="text-xs font-semibold text-muted-foreground">{t}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contato</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="flex items-center gap-2">
              <Mail className="size-4 text-muted-foreground" />
              {p.email_contato ? <a className="text-primary hover:underline" href={`mailto:${p.email_contato}`}>{p.email_contato}</a> : <span className="text-muted-foreground">Não informado</span>}
            </p>
            <p className="flex items-center gap-2">
              <Phone className="size-4 text-muted-foreground" />
              {p.telefone ?? <span className="text-muted-foreground">Não informado</span>}
            </p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Papel e posição</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border">
              <Linha rotulo="Cargo">{CARGO_LABEL[p.cargo]}</Linha>
              <Linha rotulo="Equipes">{minhasEquipes.map((e) => e.nome).join(", ") || "Não alocado"}</Linha>
              {coordenadas.length ? <Linha rotulo="Coordena">{coordenadas.map((e) => e.nome).join(", ")}</Linha> : null}
              <Linha rotulo="Líder direto">
                {liderDireto ? <Link className="text-primary hover:underline" to={`/perfil/${liderDireto.id}`}>{liderDireto.nome}</Link> : "—"}
              </Linha>
              <Linha rotulo="Coordenador">
                {coordenador ? <Link className="text-primary hover:underline" to={`/perfil/${coordenador.id}`}>{coordenador.nome}</Link> : "—"}
              </Linha>
              <Linha rotulo="Usuário">{p.usuario ?? <span className="text-muted-foreground">Sem login</span>}</Linha>
              <Linha rotulo="Entrada">{p.data_entrada ? formatarData(p.data_entrada) : "—"}</Linha>
              <Linha rotulo="Funções">{p.funcoes ?? <span className="text-muted-foreground">Não informado</span>}</Linha>
              {p.areas_atuacao.length ? (
                <Linha rotulo="Áreas">
                  <span className="flex flex-wrap gap-1">
                    {p.areas_atuacao.map((a) => <Chip key={a}>{a}</Chip>)}
                  </span>
                </Linha>
              ) : null}
            </dl>
          </CardContent>
        </Card>

        {proprio ? (
          <Card>
            <CardHeader>
              <CardTitle>Meus acessos</CardTitle>
              <CardDescription>Nível em cada espaço de equipe.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {equipes.data!.map((e) => {
                  const n = nivelEfetivo(p, e, coordenadores.data!, acessos.data ?? []);
                  return (
                    <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full" style={{ backgroundColor: e.cor }} />
                        {e.nome}
                      </span>
                      <ChipNivel nivel={n.nivel} />
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>

      {proprio ? <EditarContato key={String(editando)} pessoa={p} aberto={editando} fechar={() => setEditando(false)} /> : null}
    </div>
  );
}
