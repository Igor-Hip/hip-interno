import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase, emailDoUsuario } from "@/lib/supabase";
import { normalizarUsuario, validarUsuario } from "@/lib/usuario";
import { mensagemErro } from "@/lib/erros";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

function Entrar() {
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!usuario.trim() || !senha) {
      setErro("Preencha usuário e senha.");
      return;
    }
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: emailDoUsuario(usuario), password: senha });
    setEnviando(false);
    if (error) setErro(mensagemErro(error));
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <Campo id="login-usuario" rotulo="Usuário">
        <Input
          id="login-usuario"
          autoComplete="username"
          autoCapitalize="none"
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          placeholder="seu.usuario"
        />
      </Campo>
      <Campo id="login-senha" rotulo="Senha">
        <Input
          id="login-senha"
          type="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
      </Campo>
      {erro ? (
        <p role="alert" className="rounded-field bg-danger/[.08] px-3 py-2 text-sm font-medium text-ink-danger">
          {erro}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={enviando}>
        {enviando ? <Loader2 className="animate-spin" /> : null}
        Entrar
      </Button>
    </form>
  );
}

function SolicitarAcesso() {
  const [f, setF] = useState({ nome: "", usuario: "", senha: "", confirmar: "", mensagem: "" });
  const [erros, setErros] = useState<Partial<Record<keyof typeof f, string>>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [k]: e.target.value }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const novos: typeof erros = {};
    if (f.nome.trim().length < 2) novos.nome = "Informe seu nome.";
    const eu = validarUsuario(f.usuario);
    if (eu) novos.usuario = eu;
    if (f.senha.length < 8) novos.senha = "A senha precisa ter pelo menos 8 caracteres.";
    if (f.confirmar !== f.senha) novos.confirmar = "As senhas não conferem.";
    setErros(novos);
    setErroGeral(null);
    if (Object.keys(novos).length) return;

    setEnviando(true);
    const usuario = normalizarUsuario(f.usuario);
    const { data, error } = await supabase.auth.signUp({
      email: emailDoUsuario(usuario),
      password: f.senha,
      options: { data: { nome: f.nome.trim(), usuario, mensagem: f.mensagem.trim() } },
    });
    setEnviando(false);
    if (error) {
      setErroGeral(mensagemErro(error));
      return;
    }
    // Com a confirmação de e-mail desligada, o Supabase já devolve a sessão e o app
    // mostra a tela "Aguardando aprovação". Sem sessão, mostramos a confirmação aqui.
    if (!data.session) setEnviado(true);
  }

  if (enviado) {
    return (
      <div className="space-y-2 rounded-card bg-accent-soft p-4 text-sm text-accent-foreground" role="status">
        <p className="font-semibold">Solicitação enviada.</p>
        <p>Um responsável vai aprovar seu acesso. Depois disso, entre com seu usuário e senha.</p>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <Campo id="sol-nome" rotulo="Nome" erro={erros.nome}>
        <Input id="sol-nome" autoComplete="name" value={f.nome} onChange={set("nome")} aria-invalid={!!erros.nome} />
      </Campo>
      <Campo
        id="sol-usuario"
        rotulo="Usuário"
        erro={erros.usuario}
        ajuda={f.usuario ? `Você vai entrar como: ${normalizarUsuario(f.usuario) || "…"}` : "Ex.: nome.sobrenome"}
      >
        <Input
          id="sol-usuario"
          autoComplete="username"
          autoCapitalize="none"
          value={f.usuario}
          onChange={set("usuario")}
          aria-invalid={!!erros.usuario}
        />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id="sol-senha" rotulo="Senha" erro={erros.senha}>
          <Input
            id="sol-senha"
            type="password"
            autoComplete="new-password"
            value={f.senha}
            onChange={set("senha")}
            aria-invalid={!!erros.senha}
          />
        </Campo>
        <Campo id="sol-confirmar" rotulo="Confirmar senha" erro={erros.confirmar}>
          <Input
            id="sol-confirmar"
            type="password"
            autoComplete="new-password"
            value={f.confirmar}
            onChange={set("confirmar")}
            aria-invalid={!!erros.confirmar}
          />
        </Campo>
      </div>
      <Campo id="sol-mensagem" rotulo="Equipe e motivo (opcional)">
        <Textarea
          id="sol-mensagem"
          rows={2}
          value={f.mensagem}
          onChange={set("mensagem")}
          placeholder="Ex.: Entrei na equipe de Dados."
        />
      </Campo>
      {erroGeral ? (
        <p role="alert" className="rounded-field bg-danger/[.08] px-3 py-2 text-sm font-medium text-ink-danger">
          {erroGeral}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={enviando}>
        {enviando ? <Loader2 className="animate-spin" /> : null}
        Solicitar acesso
      </Button>
    </form>
  );
}

export function Login() {
  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <section className="marca-gradiente relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex">
        <img src="/brand/logo-hipglobal-on-dark.png" alt="HIP Global" className="h-11 w-auto self-start" />
        <div className="max-w-md space-y-4">
          <p className="rotulo-secao !text-accent">Sistema interno</p>
          <h1 className="text-[44px] font-bold leading-[1.1]">
            Cada equipe, <span className="text-accent">do seu jeito.</span>
          </h1>
          <p className="text-white/75">
            Quadros, aprovações da diretoria, a Planilha Mãe de editais e os manuais da HIP num só lugar.
          </p>
        </div>
        <p className="text-xs text-white/50">HUB PARA INCENTIVOS E PARCERIAS</p>
      </section>

      <section className="flex items-center justify-center bg-surface px-4 py-10">
        <div className="w-full max-w-sm space-y-8">
          <img src="/brand/logo-hipglobal.png" alt="HIP Global" className="mx-auto h-14 w-auto" />
          <Tabs defaultValue="entrar">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="entrar" className="justify-center">
                Entrar
              </TabsTrigger>
              <TabsTrigger value="solicitar" className="justify-center">
                Solicitar acesso
              </TabsTrigger>
            </TabsList>
            <TabsContent value="entrar" className="mt-6">
              <Entrar />
            </TabsContent>
            <TabsContent value="solicitar" className="mt-6">
              <SolicitarAcesso />
            </TabsContent>
          </Tabs>
        </div>
      </section>
    </div>
  );
}
