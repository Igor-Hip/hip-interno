import { useState, type FormEvent } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Formulário de nova senha. Ao salvar, tira a marcação "trocar_senha" do login. */
function FormSenha({ aoSalvar }: { aoSalvar: () => void }) {
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (senha.length < 8) return setErro("Use pelo menos 8 caracteres.");
    if (senha !== repetir) return setErro("As duas senhas não são iguais.");
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha, data: { trocar_senha: false } });
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    toast.success("Senha trocada.");
    aoSalvar();
  }

  return (
    <form onSubmit={salvar} className="space-y-4" noValidate>
      <Campo id="nova-senha" rotulo="Nova senha" ajuda="Pelo menos 8 caracteres.">
        <Input id="nova-senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
      </Campo>
      <Campo id="repetir-senha" rotulo="Repita a nova senha">
        <Input id="repetir-senha" type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
      </Campo>
      {erro ? (
        <p role="alert" className="text-sm text-ink-danger">
          {erro}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={salvando}>
        {salvando ? <Loader2 className="animate-spin" /> : null} Salvar nova senha
      </Button>
    </form>
  );
}

/** Tela obrigatória no primeiro acesso (login criado pela administração com senha inicial). */
export function TrocarSenhaObrigatoria({ sair }: { sair: () => void }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <img src="/brand/logo-hipglobal.png" alt="HIP Global" className="mx-auto h-14 w-auto" />
        <div className="space-y-1 text-center">
          <h1 className="flex items-center justify-center gap-2 text-xl font-bold">
            <KeyRound className="size-5 text-accent" /> Criar sua senha?
          </h1>
          <p className="text-sm text-muted-foreground">Você entrou com a senha inicial. Recomendamos criar uma senha só sua, mas pode continuar com a atual.</p>
        </div>
        {/* updateUser dispara onAuthStateChange: o app relê a sessão e libera o acesso. */}
        <FormSenha aoSalvar={() => undefined} />
        <ContinuarComAtual />
        <button type="button" onClick={sair} className="mx-auto block text-sm text-muted-foreground hover:underline">
          Sair
        </button>
      </div>
    </div>
  );
}

/** Troca de senha a qualquer momento (botão no rodapé do menu). */
export function DialogoTrocarSenha({ fechar }: { fechar: () => void }) {
  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent largura="max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Trocar senha</DialogTitle>
          <DialogDescription>A nova senha vale a partir do próximo login.</DialogDescription>
        </DialogHeader>
        <FormSenha aoSalvar={fechar} />
      </DialogContent>
    </Dialog>
  );
}

/** Mantém a senha atual (padrão) e só tira o aviso de troca. */
function ContinuarComAtual() {
  const [salvando, setSalvando] = useState(false);
  async function continuar() {
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ data: { trocar_senha: false } });
    setSalvando(false);
    if (error) toast.error(mensagemErro(error));
  }
  return (
    <Button type="button" variant="secondary" className="w-full" disabled={salvando} onClick={() => void continuar()}>
      {salvando ? <Loader2 className="animate-spin" /> : null} Continuar com a senha atual
    </Button>
  );
}
