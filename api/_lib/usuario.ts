// Cópia de src/lib/usuario.ts para a função do servidor (a Vercel não resolve imports de fora de api/). Mantenha igual.
// O Supabase Auth trabalha com e-mail; o sistema usa "Usuário". Cada usuário vira
// um e-mail técnico <usuario>@<domínio>, que ninguém recebe.

export const PADRAO_USUARIO = /^[a-z0-9._-]{3,40}$/;

/** "  Ítalo Souza " → "italo.souza" */
export function normalizarUsuario(entrada: string): string {
  return entrada
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "");
}

export function validarUsuario(entrada: string): string | null {
  const u = normalizarUsuario(entrada);
  if (u.length < 3) return "O usuário precisa ter pelo menos 3 caracteres.";
  if (u.length > 40) return "O usuário pode ter no máximo 40 caracteres.";
  if (!PADRAO_USUARIO.test(u)) return "Use só letras, números, ponto, hífen ou sublinhado.";
  return null;
}

export function usuarioParaEmail(usuario: string, dominio: string): string {
  return `${normalizarUsuario(usuario)}@${dominio}`;
}
