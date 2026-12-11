// Função do servidor (Vercel): cria login e redefine senha. Precisa da chave service_role,
// que fica só no servidor (variável SUPABASE_SERVICE_ROLE_KEY, tipo Secret, na Vercel).
// Quem chama precisa ter acesso total (direção, PM ou admin do sistema): conferido no banco
// com o próprio token da pessoa, então a RLS continua sendo a fonte da regra.
import { createClient } from "@supabase/supabase-js";
import { normalizarUsuario, validarUsuario } from "./_lib/usuario.js";

interface Pedido {
  acao: "criar" | "senha";
  pessoa_id: string;
  usuario?: string;
  senha: string;
  /** pedir para a pessoa trocar a senha no próximo acesso (padrão: sim) */
  pedir_troca?: boolean;
}

const resposta = (status: number, corpo: object) => Response.json(corpo, { status });

export async function POST(req: Request): Promise<Response> {
  const url = process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  const servico = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const dominio = process.env.VITE_USERNAME_EMAIL_DOMAIN || "usuarios.hip.local";
  if (!url || !anon || !servico) return resposta(500, { erro: "Servidor sem configuração do Supabase (SUPABASE_SERVICE_ROLE_KEY na Vercel)." });

  const token = req.headers.get("authorization");
  if (!token?.startsWith("Bearer ")) return resposta(401, { erro: "Entre no sistema." });
  const quem = createClient(url, anon, { global: { headers: { Authorization: token } }, auth: { persistSession: false } });
  const { data: total, error: eTotal } = await quem.rpc("acesso_total");
  if (eTotal) return resposta(401, { erro: "Sessão inválida. Entre de novo." });
  if (!total) return resposta(403, { erro: "Só direção, PM ou admin do sistema gerenciam logins." });

  let p: Pedido;
  try {
    p = (await req.json()) as Pedido;
  } catch {
    return resposta(400, { erro: "Pedido inválido." });
  }
  if (!p.pessoa_id || typeof p.senha !== "string") return resposta(400, { erro: "Pedido incompleto." });
  if (p.senha.length < 8) return resposta(400, { erro: "A senha precisa ter pelo menos 8 caracteres." });

  const adm = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: pessoa, error: eP } = await adm.from("pessoas").select("id, nome, user_id, situacao").eq("id", p.pessoa_id).maybeSingle();
  if (eP || !pessoa) return resposta(404, { erro: "Pessoa não encontrada." });
  if (pessoa.situacao === "desligado") return resposta(400, { erro: "Pessoa desligada. Mude a situação antes." });

  if (p.acao === "criar") {
    if (pessoa.user_id) return resposta(409, { erro: "Esta pessoa já tem login." });
    const usuario = normalizarUsuario(p.usuario || pessoa.nome);
    const erroUsuario = validarUsuario(usuario);
    if (erroUsuario) return resposta(400, { erro: erroUsuario });
    const { data, error } = await adm.auth.admin.createUser({
      email: `${usuario}@${dominio}`,
      password: p.senha,
      email_confirm: true,
      app_metadata: { origem: "script" },
      user_metadata: { nome: pessoa.nome, usuario, trocar_senha: p.pedir_troca !== false },
    });
    if (error) {
      const jaExiste = /already|registered|exists/i.test(error.message);
      return resposta(jaExiste ? 409 : 400, { erro: jaExiste ? `O usuário "${usuario}" já está em uso.` : error.message });
    }
    const { error: eL } = await adm.from("pessoas").update({ user_id: data.user.id, usuario }).eq("id", pessoa.id);
    if (eL) {
      await adm.auth.admin.deleteUser(data.user.id);
      return resposta(500, { erro: eL.message });
    }
    await adm.from("solicitacoes_acesso").delete().eq("user_id", data.user.id).eq("status", "pendente");
    return resposta(200, { usuario });
  }

  if (p.acao === "senha") {
    if (!pessoa.user_id) return resposta(400, { erro: "Esta pessoa ainda não tem login." });
    const { data: atual } = await adm.auth.admin.getUserById(pessoa.user_id);
    const { error } = await adm.auth.admin.updateUserById(pessoa.user_id, {
      password: p.senha,
      user_metadata: { ...(atual.user?.user_metadata ?? {}), trocar_senha: p.pedir_troca !== false },
    });
    if (error) return resposta(400, { erro: error.message });
    return resposta(200, { ok: true });
  }

  return resposta(400, { erro: "Ação desconhecida." });
}
