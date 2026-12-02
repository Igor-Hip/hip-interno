// Cria (ou atualiza) o usuário admin inicial. Idempotente.
// Uso: preencha .env (VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_USERNAME, ADMIN_PASSWORD)
//      e rode: npm run admin:create
//
// Com ADMIN_PESSOA=<nome do organograma> (ex.: Igor), o login é vinculado a essa
// pessoa do seed em vez de criar uma pessoa "Administrador" separada.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { normalizarUsuario, validarUsuario } from "../src/lib/usuario";

function exigir(nome: string): string {
  const v = process.env[nome]?.trim();
  if (!v) {
    console.error(`Falta a variável ${nome} no .env.`);
    process.exit(1);
  }
  return v;
}

const url = exigir("VITE_SUPABASE_URL");
const serviceKey = exigir("SUPABASE_SERVICE_ROLE_KEY");
const usuarioBruto = exigir("ADMIN_USERNAME");
const senha = exigir("ADMIN_PASSWORD");
const nome = process.env.ADMIN_NOME?.trim() || "Administrador";
const pessoaDoSeed = process.env.ADMIN_PESSOA?.trim();
const dominio = process.env.VITE_USERNAME_EMAIL_DOMAIN?.trim() || "usuarios.hip.local";

const erroUsuario = validarUsuario(usuarioBruto);
if (erroUsuario) {
  console.error(`ADMIN_USERNAME inválido: ${erroUsuario}`);
  process.exit(1);
}
if (senha.length < 12) {
  console.error("Use uma ADMIN_PASSWORD com pelo menos 12 caracteres.");
  process.exit(1);
}

const usuario = normalizarUsuario(usuarioBruto);
const email = `${usuario}@${dominio}`;
const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function acharUsuario(): Promise<string | null> {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => x.email === email);
    if (u) return u.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main() {
  let userId = await acharUsuario();
  if (userId) {
    const { error } = await sb.auth.admin.updateUserById(userId, { password: senha });
    if (error) throw error;
    console.log(`Usuário ${usuario} já existia: senha atualizada.`);
  } else {
    const { data, error } = await sb.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      app_metadata: { origem: "script" }, // não gera solicitação de acesso
      user_metadata: { nome, usuario },
    });
    if (error) throw error;
    userId = data.user.id;
    console.log(`Usuário ${usuario} criado.`);
  }

  const { data: vinculada, error: e1 } = await sb.from("pessoas").select("id, nome").eq("user_id", userId).maybeSingle();
  if (e1) throw e1;
  if (vinculada) {
    const { error } = await sb.from("pessoas").update({ cargo: "admin", situacao: "ativo" }).eq("id", vinculada.id);
    if (error) throw error;
    console.log(`Pessoa ${vinculada.nome} já vinculada: cargo admin garantido.`);
    return;
  }

  if (pessoaDoSeed) {
    const { data, error } = await sb
      .from("pessoas")
      .update({ user_id: userId, usuario })
      .eq("nome", pessoaDoSeed)
      .is("user_id", null)
      .select("id, nome, cargo");
    if (error) throw error;
    if (!data?.length) {
      console.error(`Não achei "${pessoaDoSeed}" sem login no organograma.`);
      process.exit(1);
    }
    console.log(`Login vinculado a ${data[0]!.nome} (cargo ${data[0]!.cargo}, mantido).`);
    return;
  }

  const { error } = await sb.from("pessoas").insert({ user_id: userId, usuario, nome, cargo: "admin" });
  if (error) throw error;
  console.log(`Pessoa ${nome} criada com cargo admin.`);
}

main().catch((e) => {
  console.error("Falhou:", e?.message ?? e);
  process.exit(1);
});
