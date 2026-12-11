// Cria o login de cada pessoa ativa que ainda não tem um. Idempotente.
//   usuário = nome normalizado (ex.: "Ítalo" → "italo"); senha = SENHA_INICIAL
//   Na primeira entrada o sistema pede para a pessoa trocar a senha (user_metadata.trocar_senha).
//
// Uso: SENHA_INICIAL='...' npx vite-node scripts/criar-logins.ts [--gravar]
// Sem --gravar só mostra o que faria. A senha nunca fica no código nem no Git.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { normalizarUsuario, validarUsuario } from "../src/lib/usuario";

const GRAVAR = process.argv.includes("--gravar");
const exigir = (k: string) => {
  const v = process.env[k]?.trim();
  if (!v) throw new Error(`Falta ${k}`);
  return v;
};
const dominio = process.env.VITE_USERNAME_EMAIL_DOMAIN?.trim() || "usuarios.hip.local";
const sb = createClient(exigir("VITE_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const senha = exigir("SENHA_INICIAL");
  if (senha.length < 8) throw new Error("SENHA_INICIAL precisa ter pelo menos 8 caracteres.");

  const { data: pessoas, error } = await sb.from("pessoas").select("id, nome, usuario, user_id, situacao").order("nome");
  if (error) throw error;
  const { data: lista, error: eU } = await sb.auth.admin.listUsers({ perPage: 1000 });
  if (eU) throw eU;
  const porEmail = new Map(lista.users.map((u) => [u.email, u.id]));
  const usados = new Set(pessoas.filter((p) => p.usuario).map((p) => p.usuario as string));

  for (const p of pessoas) {
    if (p.user_id || p.situacao === "desligado") continue;
    let usuario = normalizarUsuario(p.nome);
    for (let i = 2; usados.has(usuario); i++) usuario = `${normalizarUsuario(p.nome)}${i}`;
    const erro = validarUsuario(usuario);
    if (erro) {
      console.log(`pulado: ${p.nome} (${erro})`);
      continue;
    }
    usados.add(usuario);
    const email = `${usuario}@${dominio}`;
    if (!GRAVAR) {
      console.log(`criaria: ${p.nome} → ${usuario}`);
      continue;
    }
    let userId = porEmail.get(email);
    if (!userId) {
      const { data, error: e } = await sb.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true,
        app_metadata: { origem: "script" },
        user_metadata: { nome: p.nome, usuario, trocar_senha: true },
      });
      if (e) throw new Error(`${p.nome}: ${e.message}`);
      userId = data.user.id;
    }
    const { error: eP } = await sb.from("pessoas").update({ user_id: userId, usuario }).eq("id", p.id);
    if (eP) throw new Error(`${p.nome}: ${eP.message}`);
    console.log(`ok: ${p.nome} → ${usuario}`);
  }

  // Solicitações pendentes de logins que já têm pessoa ligada não fazem sentido (inclui as geradas por script).
  const { data: ligados } = await sb.from("pessoas").select("user_id").not("user_id", "is", null);
  const ids = (ligados ?? []).map((x) => x.user_id as string);
  const { data: pend } = await sb.from("solicitacoes_acesso").select("id, usuario").eq("status", "pendente").in("user_id", ids);
  for (const s of pend ?? []) {
    if (!GRAVAR) {
      console.log(`apagaria solicitação pendente de "${s.usuario}" (login já ligado a uma pessoa)`);
      continue;
    }
    const { error: eS } = await sb.from("solicitacoes_acesso").delete().eq("id", s.id);
    if (eS) throw eS;
    console.log(`apagada: solicitação pendente de "${s.usuario}"`);
  }
}

main().catch((e) => {
  console.error("ERRO:", e instanceof Error ? e.message : e);
  process.exit(1);
});
