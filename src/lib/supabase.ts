import { createClient } from "@supabase/supabase-js";
import { usuarioParaEmail } from "./usuario";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigurado = Boolean(url && anonKey);

export const supabase = createClient(url ?? "http://localhost:54321", anonKey ?? "chave-ausente", {
  auth: { persistSession: true, autoRefreshToken: true },
});

const dominio = (import.meta.env.VITE_USERNAME_EMAIL_DOMAIN as string | undefined) ?? "usuarios.hip.local";
export const emailDoUsuario = (usuario: string) => usuarioParaEmail(usuario, dominio);
