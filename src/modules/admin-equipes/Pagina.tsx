import { useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Plus, Save, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { normalizarUsuario } from "@/lib/usuario";
import type { Equipe } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useDadosOrg, useRecarregarOrg, type DadosOrg } from "@/core/data/org";
import { acessoTotal, podeConcederEm } from "@/core/modules/visibilidade";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Carregando, Erro } from "@/components/ui/estados";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Paleta de 8 tons coerente com os pontos das colunas do Kanban (DESIGN.md §3).
const PALETA = ["#234993", "#26B4D3", "#F59E0B", "#34A853", "#0F766E", "#94A3B8", "#E2483D", "#6D5BD0"];

function SeletorCor({ id, valor, mudar }: { id: string; valor: string; mudar: (c: string) => void }) {
  return (
    <div id={id} role="radiogroup" aria-label="Cor da equipe" className="flex flex-wrap gap-2">
      {PALETA.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={valor.toLowerCase() === c.toLowerCase()}
          aria-label={c}
          onClick={() => mudar(c)}
          className="size-8 rounded-full ring-offset-2 aria-checked:ring-2 aria-checked:ring-primary"
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );
}

function CartaoEquipe({ equipe, dados }: { equipe: Equipe; dados: DadosOrg }) {
  const { ctx } = useSessao();
  const recarregar = useRecarregarOrg();
  const total = acessoTotal(ctx);
  const pode = podeConcederEm(ctx, equipe.id);
  const [f, setF] = useState({ nome: equipe.nome, descricao: equipe.descricao ?? "", cor: equipe.cor, lider_id: equipe.lider_id ?? "" });
  const [salvando, setSalvando] = useState(false);
  const [adicionar, setAdicionar] = useState("");
  const [addCoord, setAddCoord] = useState("");

  const pessoa = (id: string) => dados.pessoas.find((p) => p.id === id);
  const membros = dados.membros.filter((m) => m.equipe_id === equipe.id).map((m) => pessoa(m.pessoa_id)).filter((p) => !!p);
  const coords = dados.coordenadores.filter((c) => c.equipe_id === equipe.id).map((c) => pessoa(c.pessoa_id)).filter((p) => !!p);
  const foraDaEquipe = dados.pessoas.filter((p) => p.situacao !== "desligado" && !membros.some((m) => m.id === p.id));
  const lider = f.lider_id ? pessoa(f.lider_id) : undefined;
  const alterado =
    f.nome !== equipe.nome || f.descricao !== (equipe.descricao ?? "") || f.cor !== equipe.cor || f.lider_id !== (equipe.lider_id ?? "");

  async function executar(acao: PromiseLike<{ error: unknown }>, ok: string) {
    const { error } = await acao;
    if (error) toast.error(mensagemErro(error));
    else toast.success(ok);
    await recarregar();
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    await executar(
      supabase
        .from("equipes")
        .update({ nome: f.nome.trim(), descricao: f.descricao.trim() || null, cor: f.cor, lider_id: f.lider_id || null })
        .eq("id", equipe.id),
      "Equipe atualizada.",
    );
    setSalvando(false);
  }

  async function incluirMembro() {
    if (!adicionar) return;
    // Quem entra numa equipe vira operador nela (padrão definido em DECISIONS.md).
    const r = await supabase.from("equipe_membros").insert({ equipe_id: equipe.id, pessoa_id: adicionar });
    if (!r.error) {
      await supabase
        .from("acessos_equipe")
        .upsert({ pessoa_id: adicionar, equipe_id: equipe.id, nivel: "operador" }, { onConflict: "pessoa_id,equipe_id" });
    }
    await executar(Promise.resolve(r), "Membro adicionado como operador.");
    setAdicionar("");
  }

  return (
    <Card className="space-y-5 p-5">
      <form onSubmit={salvar} className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="size-3.5 rounded-full" style={{ backgroundColor: f.cor }} />
          <h2 className="font-display text-lg font-bold">{equipe.nome}</h2>
          {!pode ? <Chip>Somente leitura</Chip> : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id={`eq-nome-${equipe.id}`} rotulo="Nome">
            <Input
              id={`eq-nome-${equipe.id}`}
              value={f.nome}
              disabled={!pode}
              onChange={(e) => setF((v) => ({ ...v, nome: e.target.value }))}
            />
          </Campo>
          <Campo id={`eq-lider-${equipe.id}`} rotulo="Líder">
            <NativeSelect
              id={`eq-lider-${equipe.id}`}
              value={f.lider_id}
              disabled={!pode}
              onChange={(e) => setF((v) => ({ ...v, lider_id: e.target.value }))}
            >
              <option value="">Sem líder</option>
              {dados.pessoas
                .filter((p) => p.situacao !== "desligado")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </NativeSelect>
          </Campo>
        </div>
        {lider && lider.cargo === "membro" ? (
          <p className="flex items-start gap-2 rounded-field bg-warning/[.12] p-3 text-sm text-ink-warning" role="status">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {lider.nome} tem cargo Membro. Para personalizar o quadro da equipe, o líder precisa ter o cargo Líder de
            Equipe (Acessos → Pessoas).
          </p>
        ) : null}
        <Campo id={`eq-desc-${equipe.id}`} rotulo="Descrição">
          <Textarea
            id={`eq-desc-${equipe.id}`}
            rows={2}
            value={f.descricao}
            disabled={!pode}
            onChange={(e) => setF((v) => ({ ...v, descricao: e.target.value }))}
          />
        </Campo>
        {pode ? (
          <Campo id={`eq-cor-${equipe.id}`} rotulo="Cor">
            <SeletorCor id={`eq-cor-${equipe.id}`} valor={f.cor} mudar={(cor) => setF((v) => ({ ...v, cor }))} />
          </Campo>
        ) : null}
        {pode && alterado ? (
          <Button type="submit" size="sm" disabled={salvando || !f.nome.trim()}>
            {salvando ? <Loader2 className="animate-spin" /> : <Save />}
            Salvar equipe
          </Button>
        ) : null}
      </form>

      <section aria-label={`Coordenação de ${equipe.nome}`} className="space-y-2">
        <h3 className="text-sm font-bold">Coordenação</h3>
        <div className="flex flex-wrap items-center gap-2">
          {coords.length === 0 ? <span className="text-sm text-muted-foreground">Sem coordenador.</span> : null}
          {coords.map((c) => (
            <Chip key={c.id} tom="azul">
              {c.nome}
              {total ? (
                <button
                  type="button"
                  aria-label={`Remover ${c.nome} da coordenação`}
                  className="ml-1 rounded-full hover:text-ink-danger"
                  onClick={() =>
                    executar(
                      supabase.from("equipe_coordenadores").delete().eq("equipe_id", equipe.id).eq("pessoa_id", c.id),
                      "Coordenação atualizada.",
                    )
                  }
                >
                  ×
                </button>
              ) : null}
            </Chip>
          ))}
          {total ? (
            <span className="flex items-center gap-2">
              <NativeSelect
                aria-label="Adicionar coordenador"
                className="h-9 w-auto"
                value={addCoord}
                onChange={(e) => setAddCoord(e.target.value)}
              >
                <option value="">Adicionar…</option>
                {dados.pessoas
                  .filter((p) => p.cargo === "coordenador" && !coords.some((c) => c.id === p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
              </NativeSelect>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!addCoord}
                onClick={async () => {
                  await executar(
                    supabase.from("equipe_coordenadores").insert({ equipe_id: equipe.id, pessoa_id: addCoord }),
                    "Coordenação atualizada.",
                  );
                  setAddCoord("");
                }}
              >
                Incluir
              </Button>
            </span>
          ) : null}
        </div>
      </section>

      <section aria-label={`Membros de ${equipe.nome}`} className="space-y-2">
        <h3 className="text-sm font-bold">
          Membros <span className="num font-normal text-muted-foreground">({membros.length})</span>
        </h3>
        <ul className="divide-y divide-border">
          {membros.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Avatar nome={p.nome} foto={p.foto_url} cor={p.cor} tamanho={28} />
              <span className="flex-1 text-sm font-semibold">
                {p.nome} {p.id === equipe.lider_id ? <Chip tom="ciano">Líder</Chip> : null}
              </span>
              {pode ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remover ${p.nome} da equipe`}
                  title="Remover da equipe (o nível de acesso continua; ajuste na Matriz)"
                  onClick={() =>
                    executar(
                      supabase.from("equipe_membros").delete().eq("equipe_id", equipe.id).eq("pessoa_id", p.id),
                      `${p.nome} saiu da equipe.`,
                    )
                  }
                >
                  <UserMinus />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {pode ? (
          <div className="flex items-center gap-2">
            <NativeSelect
              aria-label="Adicionar membro"
              className="h-9"
              value={adicionar}
              onChange={(e) => setAdicionar(e.target.value)}
            >
              <option value="">Adicionar membro…</option>
              {foraDaEquipe.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </NativeSelect>
            <Button type="button" size="sm" variant="secondary" disabled={!adicionar} onClick={incluirMembro}>
              <UserPlus /> Incluir
            </Button>
          </div>
        ) : null}
      </section>
    </Card>
  );
}

function NovaEquipe({ fechar }: { fechar: () => void }) {
  const recarregar = useRecarregarOrg();
  const [nome, setNome] = useState("");
  const [cor, setCor] = useState(PALETA[0]!);
  const [salvando, setSalvando] = useState(false);
  const slug = normalizarUsuario(nome).replace(/[._]+/g, "-");

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const { error } = await supabase.from("equipes").insert({ nome: nome.trim(), slug, cor, ordem: 99 });
    setSalvando(false);
    if (error) {
      toast.error(mensagemErro(error));
      return;
    }
    toast.success(`Equipe ${nome.trim()} criada.`);
    await recarregar();
    fechar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent largura="max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Nova equipe</DialogTitle>
          <DialogDescription>A equipe ganha uma aba no menu para quem tiver acesso a ela.</DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <Campo id="ne-nome" rotulo="Nome" ajuda={slug ? `Endereço: /equipes/${slug}` : undefined}>
            <Input id="ne-nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </Campo>
          <Campo id="ne-cor" rotulo="Cor">
            <SeletorCor id="ne-cor" valor={cor} mudar={setCor} />
          </Campo>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando || slug.length < 2}>
              {salvando ? <Loader2 className="animate-spin" /> : null}
              Criar equipe
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Pagina() {
  const { ctx } = useSessao();
  const org = useDadosOrg();
  const [nova, setNova] = useState(false);

  return (
    <>
      <PageHeader
        rotulo="Administração"
        titulo="Equipes"
        descricao="Nome, descrição, líder, coordenação e membros de cada equipe."
        acoes={
          acessoTotal(ctx) ? (
            <Button onClick={() => setNova(true)}>
              <Plus /> Nova equipe
            </Button>
          ) : undefined
        }
      />
      {org.erro ? (
        <Erro erro={org.erro} tentar={org.tentar} />
      ) : !org.dados ? (
        <Carregando linhas={6} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {[...org.dados.equipes]
            .sort((a, b) => Number(podeConcederEm(ctx, b.id)) - Number(podeConcederEm(ctx, a.id)))
            .map((e) => (
              <CartaoEquipe key={`${e.id}-${e.nome}-${e.cor}-${e.lider_id}-${e.descricao}`} equipe={e} dados={org.dados!} />
            ))}
        </div>
      )}
      {nova ? <NovaEquipe fechar={() => setNova(false)} /> : null}
    </>
  );
}
