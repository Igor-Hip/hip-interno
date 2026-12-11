import { Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabaseConfigurado } from "@/lib/supabase";
import { useAuth } from "@/core/auth/AuthProvider";
import { AppLayout } from "@/core/layout/AppLayout";
import { modulos } from "@/core/modules/registry";
import { podeVer } from "@/core/modules/visibilidade";
import type { ModuleManifest } from "@/core/modules/types";
import { Erro } from "@/components/ui/estados";
import { Login } from "@/pages/Login";
import { TrocarSenhaObrigatoria } from "@/pages/TrocarSenha";
import { Aguardando, ConfigAusente, NaoEncontrado, SemAcesso } from "@/pages/Estados";

function Girando() {
  return (
    <div className="flex h-full min-h-[40vh] items-center justify-center" role="status" aria-label="Carregando">
      <Loader2 className="size-7 animate-spin text-accent" />
    </div>
  );
}

function PaginaModulo({ modulo }: { modulo: ModuleManifest }) {
  const { ctx } = useAuth();
  if (!ctx || !podeVer(modulo.visivel, ctx)) return <SemAcesso />;
  const Pagina = modulo.pagina;
  return (
    <Suspense fallback={<Girando />}>
      <Pagina />
    </Suspense>
  );
}

export function App() {
  const { carregando, session, pessoa, erro, recarregar, sair } = useAuth();

  if (!supabaseConfigurado) return <ConfigAusente />;
  if (carregando) return <Girando />;
  if (!session) return <Login />;
  // Login criado pela administração com senha inicial: troca obrigatória antes de entrar.
  if (session.user.user_metadata?.trocar_senha) return <TrocarSenhaObrigatoria sair={() => void sair()} />;
  if (erro)
    return (
      <div className="mx-auto max-w-lg p-8">
        <Erro erro={erro} tentar={() => recarregar()} />
      </div>
    );
  if (!pessoa) return <Aguardando />;

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/perfil" replace />} />
          {modulos.map((m) => (
            <Route key={m.id} path={`${m.rota}/*`} element={<PaginaModulo modulo={m} />} />
          ))}
          <Route path="*" element={<NaoEncontrado />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
