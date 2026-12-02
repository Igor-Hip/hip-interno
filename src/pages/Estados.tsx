import { Link } from "react-router-dom";
import { Clock, Construction, Lock, LogOut, SearchX, Settings, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/core/auth/AuthProvider";
import { formatarDataHora } from "@/lib/utils";

function TelaCentral({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md space-y-5 p-8 text-center">
        <img src="/brand/logo-hipglobal.png" alt="HIP Global" className="mx-auto h-10 w-auto" />
        {children}
      </Card>
    </div>
  );
}

/** Logado, mas sem pessoa vinculada: solicitação pendente, recusada ou login desligado. */
export function Aguardando() {
  const { solicitacao, sair, recarregar } = useAuth();
  const recusada = solicitacao?.status === "recusada";
  return (
    <TelaCentral>
      {recusada ? (
        <XCircle className="mx-auto size-10 text-ink-danger" />
      ) : (
        <Clock className="mx-auto size-10 text-accent" />
      )}
      <div className="space-y-2">
        <h1 className="text-xl font-bold">{recusada ? "Solicitação não aprovada" : "Aguardando aprovação"}</h1>
        {solicitacao ? (
          <p className="text-sm text-muted-foreground">
            {recusada
              ? solicitacao.motivo
                ? `Motivo: ${solicitacao.motivo}`
                : "Fale com a coordenação da sua equipe para entender o motivo."
              : `Recebemos seu pedido em ${formatarDataHora(solicitacao.created_at)}. Assim que um responsável aprovar, o sistema libera seu acesso.`}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Este login não está ativo. Fale com a coordenação da sua equipe.
          </p>
        )}
      </div>
      <div className="flex justify-center gap-2">
        {!recusada ? (
          <Button variant="secondary" onClick={() => recarregar()}>
            Verificar de novo
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => sair()}>
          <LogOut /> Sair
        </Button>
      </div>
    </TelaCentral>
  );
}

export function ConfigAusente() {
  return (
    <TelaCentral>
      <Settings className="mx-auto size-10 text-muted-foreground" />
      <h1 className="text-xl font-bold">Falta configurar o Supabase</h1>
      <p className="text-left text-sm text-muted-foreground">
        Copie <code>.env.example</code> para <code>.env</code>, preencha <code>VITE_SUPABASE_URL</code> e{" "}
        <code>VITE_SUPABASE_ANON_KEY</code> e reinicie o <code>npm run dev</code>. O passo a passo está no README.
      </p>
    </TelaCentral>
  );
}

export function SemAcesso() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <Lock className="mx-auto mb-4 size-10 text-muted-foreground" />
      <h1 className="mb-2 text-2xl font-bold">Você não tem acesso a esta área</h1>
      <p className="mb-6 text-muted-foreground">
        Se precisar dela, peça acesso à coordenação da equipe responsável.
      </p>
      <Button asChild variant="secondary">
        <Link to="/perfil">Voltar ao meu perfil</Link>
      </Button>
    </div>
  );
}

export function NaoEncontrado() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <SearchX className="mx-auto mb-4 size-10 text-muted-foreground" />
      <h1 className="mb-2 text-2xl font-bold">Página não encontrada</h1>
      <p className="mb-6 text-muted-foreground">O endereço pode ter mudado. Use o menu ao lado.</p>
      <Button asChild variant="secondary">
        <Link to="/perfil">Ir para o meu perfil</Link>
      </Button>
    </div>
  );
}

export function EmConstrucao({
  titulo,
  fase,
  descricao,
  rotulo,
}: {
  titulo: string;
  fase: number;
  descricao: string;
  rotulo?: string;
}) {
  return (
    <>
      <PageHeader rotulo={rotulo} titulo={titulo} />
      <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <Construction className="size-9 text-accent" />
        <p className="font-semibold">Chega na fase {fase} do plano.</p>
        <p className="max-w-lg text-sm text-muted-foreground">{descricao}</p>
      </Card>
    </>
  );
}
