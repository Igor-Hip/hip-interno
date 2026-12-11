import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BookOpen, Camera, Loader2, Mail, Pencil, Phone, Settings } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { formatarData } from "@/lib/utils";
import { CARGO_LABEL, SITUACAO_LABEL, type Pessoa } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useCoordenadores, useEquipes, useHierarquia, useMembros, usePessoas, useAcessos, useRecarregarOrg } from "@/core/data/org";
import { nivelEfetivo, podeGerirPessoa } from "@/core/permissoes";
import { useMetricasPessoas, useSerieSemanal } from "@/core/data/metricas";
import { calcularPeriodo, formatarPeriodo } from "@/lib/periodos";
import { MiniBarras } from "@/components/ui/mini-barras";
import { ListaManuais } from "@/modules/manuais/ListaManuais";
import { filtrarPorEscopo, useManuais } from "@/modules/manuais/dados";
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
import { EditarPosicao } from "./EditarPosicao";
import { MetasMes } from "./MetasMes";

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
  const [arquivoFoto, setArquivoFoto] = useState<File | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    let fotoUrl = f.foto_url.trim() || null;
    if (arquivoFoto) {
      if (arquivoFoto.size > 5 * 1024 * 1024) {
        setSalvando(false);
        toast.error("A foto passa de 5 MB.");
        return;
      }
      const ext = arquivoFoto.type === "image/png" ? "png" : arquivoFoto.type === "image/webp" ? "webp" : "jpg";
      const caminho = `${pessoa.id}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from("fotos").upload(caminho, arquivoFoto, { contentType: arquivoFoto.type });
      if (up.error) {
        setSalvando(false);
        toast.error(`Não foi possível enviar a foto. ${mensagemErro(up.error)}`);
        return;
      }
      fotoUrl = supabase.storage.from("fotos").getPublicUrl(caminho).data.publicUrl;
    }
    const { error } = await supabase
      .from("pessoas")
      .update({
        email_contato: f.email_contato.trim() || null,
        telefone: f.telefone.trim() || null,
        funcoes: f.funcoes.trim() || null,
        foto_url: fotoUrl,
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
          <div className="flex items-center gap-4">
            <Avatar
              nome={pessoa.nome}
              foto={arquivoFoto ? URL.createObjectURL(arquivoFoto) : f.foto_url || null}
              cor={pessoa.cor}
              tamanho={56}
            />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-field border border-border px-3 py-2 text-sm font-semibold hover:bg-surface-2">
              <Camera className="size-4" /> {f.foto_url || arquivoFoto ? "Trocar foto" : "Enviar foto"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => setArquivoFoto(e.target.files?.[0] ?? null)}
              />
            </label>
            {f.foto_url && !arquivoFoto ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setF((v) => ({ ...v, foto_url: "" }))}>
                Remover
              </Button>
            ) : null}
            <span className="text-xs text-muted-foreground">PNG, JPG ou WebP, até 5 MB.</span>
          </div>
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
  const { pessoa: eu, ctx } = useSessao();
  const [editando, setEditando] = useState(false);
  const [params, setParams] = useSearchParams();
  const editandoPosicao = params.get("editar") === "1";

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
  // Coordenação em diante edita cargo e hierarquia (a própria pessoa não muda o próprio cargo, mas pode ajustar o líder).
  const gerencia = podeGerirPessoa(ctx, p.id, membros.data!);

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
        <div className="flex flex-wrap gap-2">
          {proprio ? (
            <Button variant="secondary" onClick={() => setEditando(true)}>
              <Pencil /> Editar perfil
            </Button>
          ) : null}
          {gerencia ? (
            <Button variant="secondary" onClick={() => setParams({ editar: "1" }, { replace: true })}>
              <Settings /> Cargo e hierarquia
            </Button>
          ) : null}
        </div>
      </Card>
      {gerencia && editandoPosicao ? (
        <EditarPosicao
          key={p.id}
          pessoa={p}
          pessoas={pessoas.data!}
          liderAtual={liderDireto?.id ?? ""}
          coordenadorAtual={coordenador?.id ?? ""}
          fechar={() => setParams({}, { replace: true })}
        />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <AtividadeSemana pessoaId={p.id} proprio={proprio} />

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

        <MetasMes pessoaId={p.id} nome={p.nome} />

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

        {proprio ? <ManuaisGerais /> : null}
      </div>

      {proprio ? <EditarContato key={String(editando)} pessoa={p} aberto={editando} fechar={() => setEditando(false)} /> : null}
    </div>
  );
}

const fmtSemana = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);

/** Cartões da semana (segunda a domingo) e histórico de 8 semanas. A RLS decide quem vê. */
function AtividadeSemana({ pessoaId, proprio }: { pessoaId: string; proprio: boolean }) {
  const semana = calcularPeriodo("semana");
  const metricas = useMetricasPessoas(semana, [pessoaId]);
  const serie = useSerieSemanal(pessoaId, 8);
  const m = metricas.data?.[0];

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Atividade da semana</CardTitle>
        <CardDescription>
          {formatarPeriodo(semana)}.{" "}
          {proprio ? "Só você e a liderança que te acompanha veem estes números." : "Visível para a pessoa e para a liderança que a acompanha."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {metricas.isLoading ? (
          <Carregando linhas={2} />
        ) : !m ? (
          <p className="text-sm text-muted-foreground">
            As métricas desta pessoa são visíveis só para ela e para a liderança que a acompanha.
          </p>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="col-span-2 rounded-card bg-accent-soft p-4 sm:col-span-1">
                <p className="num font-display text-[40px] font-bold leading-none text-accent-foreground">{m.incluidas}</p>
                <p className="mt-1 text-xs font-semibold text-accent-foreground">Tarefas incluídas nesta semana</p>
              </div>
              {(
                [
                  ["Atribuídas", m.atribuidas],
                  ["Concluídas", m.concluidas],
                  ["Em atraso agora", m.em_atraso],
                  ["Enviadas para aprovação", m.enviadas],
                ] as const
              ).map(([rotulo, valor]) => (
                <div key={rotulo} className="rounded-card bg-surface-2 p-4">
                  <p className={`num font-display text-[28px] font-bold leading-none ${rotulo === "Em atraso agora" && valor > 0 ? "text-ink-danger" : ""}`}>
                    {valor}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-muted-foreground">{rotulo}</p>
                </div>
              ))}
            </div>
            {serie.data?.length ? (
              <div>
                <p className="mb-2 text-xs font-semibold text-muted-foreground">Tarefas incluídas por semana (últimas 8)</p>
                <MiniBarras
                  rotulo="Tarefas incluídas por semana, últimas 8 semanas"
                  pontos={serie.data.map((s, i) => ({
                    rotulo: fmtSemana(s.semana),
                    valor: s.incluidas,
                    destaque: i === serie.data!.length - 1,
                  }))}
                />
              </div>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ManuaisGerais() {
  const { data = [], isLoading } = useManuais();
  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="size-5" /> Manuais gerais
        </CardTitle>
        <CardDescription>
          Para todos os funcionários. Veja todos em <Link className="text-primary hover:underline" to="/manuais">Manuais</Link>.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? <Carregando linhas={2} /> : <ListaManuais manuais={filtrarPorEscopo(data, { geral: true })} vazio="Nenhum manual geral ainda." />}
      </CardContent>
    </Card>
  );
}
