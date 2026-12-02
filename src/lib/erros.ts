// Mensagens de erro em português: o que houve e o que fazer.
type ErroLike = { message?: string; code?: string; status?: number } | null | undefined;

export function mensagemErro(e: unknown): string {
  const err = e as ErroLike;
  const msg = err?.message ?? String(e);
  if (/Invalid login credentials/i.test(msg)) return "Usuário ou senha incorretos. Confira e tente de novo.";
  if (/User already registered/i.test(msg)) return "Este usuário já existe. Escolha outro nome de usuário ou entre com sua senha.";
  if (/Password should be at least/i.test(msg)) return "A senha precisa ter pelo menos 8 caracteres.";
  if (/Email not confirmed/i.test(msg))
    return "Login ainda não liberado. Peça ao administrador para desativar a confirmação de e-mail no Supabase.";
  if (err?.code === "42501" || /row-level security/i.test(msg))
    return msg.startsWith("new row violates") ? "Você não tem permissão para esta ação." : msg;
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  return msg;
}
