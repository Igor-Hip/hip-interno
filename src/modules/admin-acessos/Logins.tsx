import { useState, type FormEvent } from "react";
import { KeyRound, Loader2, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { normalizarUsuario, validarUsuario } from "@/lib/usuario";
import type { Pessoa } from "@/lib/dominio";
import { useRecarregarOrg } from "@/core/data/org";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Chama a função do servidor (api/usuarios) com o token de quem está logado. */
async function chamarApi(corpo: { acao: "criar" | "senha"; pessoa_id: string; usuario?: string; senha: string; pedir_troca: boolean }) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch("/api/usuarios", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify(corpo),
  });
  const json = (await r.json().catch(() => ({}))) as { erro?: string; usuario?: string };
  if (!r.ok) throw new Error(json.erro ?? `Falha (${r.status}).`);
  return json;
}

function DialogoLogin({ pessoa, acao, fechar }: { pessoa: Pessoa; acao: "criar" | "senha"; fechar: () => void }) {
  const recarregar = useRecarregarOrg();
  const [usuario, setUsuario] = useState(normalizarUsuario(pessoa.nome));
  const [senha, setSenha] = useState("");
  const [pedirTroca, setPedirTroca] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const erroUsuario = acao === "criar" ? validarUsuario(usuario) : null;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (erroUsuario) return;
    setSalvando(true);
    try {
      const r = await chamarApi({ acao, pessoa_id: pessoa.id, usuario: acao === "criar" ? usuario : undefined, senha, pedir_troca: pedirTroca });
      toast.success(
        acao === "criar"
          ? `Login "${r.usuario}" criado.`
          : `Senha de ${pessoa.nome} redefinida.`,
      );
      await recarregar();
      fechar();
    } catch (erro) {
      toast.error(mensagemErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent largura="max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{acao === "criar" ? `Criar login para ${pessoa.nome}` : `Redefinir senha de ${pessoa.nome}`}</DialogTitle>
          <DialogDescription>Passe a senha para a pessoa. Se marcar a opção abaixo, no próximo acesso o sistema sugere criar uma senha própria (ela pode continuar com esta).</DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          {acao === "criar" ? (
            <Campo id="lg-usuario" rotulo="Usuário" ajuda="É o que a pessoa digita para entrar.">
              <Input id="lg-usuario" autoCapitalize="none" value={usuario} onChange={(e) => setUsuario(normalizarUsuario(e.target.value))} />
            </Campo>
          ) : null}
          {erroUsuario ? <p className="text-xs text-ink-danger">{erroUsuario}</p> : null}
          <Campo id="lg-senha" rotulo={acao === "criar" ? "Senha inicial" : "Nova senha"} ajuda="Pelo menos 8 caracteres (pode ser a senha padrão).">
            <Input id="lg-senha" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </Campo>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={pedirTroca} onChange={(e) => setPedirTroca(e.target.checked)} />
            Sugerir que a pessoa crie uma senha própria no próximo acesso
          </label>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando || senha.length < 8 || Boolean(erroUsuario)}>
              {salvando ? <Loader2 className="animate-spin" /> : null} {acao === "criar" ? "Criar login" : "Redefinir senha"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Ações de login de uma pessoa (só para quem tem acesso total: direção, PM, admin do sistema). */
export function AcoesLogin({ pessoa, eu, souAdminSistema }: { pessoa: Pessoa; eu: string; souAdminSistema: boolean }) {
  const recarregar = useRecarregarOrg();
  const [dialogo, setDialogo] = useState<"criar" | "senha" | null>(null);
  const desligada = pessoa.situacao === "desligado";
  const btn = "rounded p-1.5 text-muted-foreground hover:bg-surface-2";

  async function desligar() {
    if (
      !confirm(
        `Desligar ${pessoa.nome}?\n\nO login é apagado e a pessoa sai das equipes e acessos. O histórico (tarefas, auditoria) continua. Para voltar, mude a situação e crie um login novo.`,
      )
    )
      return;
    const { error } = await supabase.rpc("desligar_pessoa", { p_pessoa: pessoa.id });
    if (error) return toast.error(mensagemErro(error));
    toast.success(`${pessoa.nome} desligada(o) e login removido.`);
    await recarregar();
  }

  async function alternarAdmin(v: boolean) {
    const { error } = await supabase.from("pessoas").update({ admin_sistema: v }).eq("id", pessoa.id);
    if (error) return toast.error(mensagemErro(error));
    toast.success(v ? `${pessoa.nome} agora é admin do sistema.` : `${pessoa.nome} deixou de ser admin do sistema.`);
    await recarregar();
  }

  return (
    <span className="flex items-center gap-1">
      {!desligada && !pessoa.user_id ? (
        <button type="button" className={`${btn} hover:text-primary`} title="Criar login" aria-label={`Criar login de ${pessoa.nome}`} onClick={() => setDialogo("criar")}>
          <UserPlus className="size-4" />
        </button>
      ) : null}
      {!desligada && pessoa.user_id && pessoa.id !== eu ? (
        <button type="button" className={`${btn} hover:text-primary`} title="Redefinir senha" aria-label={`Redefinir senha de ${pessoa.nome}`} onClick={() => setDialogo("senha")}>
          <KeyRound className="size-4" />
        </button>
      ) : null}
      {!desligada && pessoa.id !== eu ? (
        <button type="button" className={`${btn} hover:text-ink-danger`} title="Desligar (pessoa saiu)" aria-label={`Desligar ${pessoa.nome}`} onClick={() => void desligar()}>
          <UserMinus className="size-4" />
        </button>
      ) : null}
      {souAdminSistema && !desligada && pessoa.id !== eu ? (
        <label className="ml-1 flex items-center gap-1 text-xs text-muted-foreground" title="Acesso total ao sistema, sem mudar o cargo">
          <input type="checkbox" checked={Boolean(pessoa.admin_sistema)} onChange={(e) => void alternarAdmin(e.target.checked)} />
          admin
        </label>
      ) : null}
      {dialogo ? <DialogoLogin pessoa={pessoa} acao={dialogo} fechar={() => setDialogo(null)} /> : null}
    </span>
  );
}
