// Banco Postgres em memória (PGlite) com um "auth" mínimo igual ao do Supabase,
// para testar as políticas RLS sem Docker.
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");

const AUTH_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text unique,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    raw_app_meta_data  jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;

// Como num projeto Supabase novo: nenhum privilégio automático nas tabelas.
// Os GRANTs vêm só das migrações, então os testes pegam permissão faltando.
const SEM_PRIVILEGIOS_PADRAO = `
  revoke all on schema public from anon, authenticated;
`;

export const PESSOA = {
  bianca: "00000000-0000-4000-a000-000000000001",
  cristian: "00000000-0000-4000-a000-000000000002",
  igor: "00000000-0000-4000-a000-000000000003",
  bia: "00000000-0000-4000-a000-000000000004",
  thiago: "00000000-0000-4000-a000-000000000005",
  italo: "00000000-0000-4000-a000-000000000006",
  caio: "00000000-0000-4000-a000-000000000007",
  giovana: "00000000-0000-4000-a000-000000000008",
  eduardo: "00000000-0000-4000-a000-000000000009",
} as const;

export const EQUIPE = {
  tech: "00000000-0000-4000-b000-000000000001",
  dados: "00000000-0000-4000-b000-000000000002",
  marketing: "00000000-0000-4000-b000-000000000003",
  adm: "00000000-0000-4000-b000-000000000004",
  rh: "00000000-0000-4000-b000-000000000005",
} as const;

export type Login = keyof typeof PESSOA | "admin";

/** user_id (auth.users) de cada pessoa de teste. */
export const USER: Record<Login, string> = {
  bianca: "10000000-0000-4000-c000-000000000001",
  cristian: "10000000-0000-4000-c000-000000000002",
  igor: "10000000-0000-4000-c000-000000000003",
  bia: "10000000-0000-4000-c000-000000000004",
  thiago: "10000000-0000-4000-c000-000000000005",
  italo: "10000000-0000-4000-c000-000000000006",
  caio: "10000000-0000-4000-c000-000000000007",
  giovana: "10000000-0000-4000-c000-000000000008",
  eduardo: "10000000-0000-4000-c000-000000000009",
  admin: "10000000-0000-4000-c000-0000000000ad",
};

export async function criarBanco(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(AUTH_STUB);
  await db.exec(SEM_PRIVILEGIOS_PADRAO);
  const dir = path.join(RAIZ, "supabase/migrations");
  for (const arquivo of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(dir, arquivo), "utf8"));
  }
  await db.exec(readFileSync(path.join(RAIZ, "supabase/seed.sql"), "utf8"));

  // Logins de teste vinculados às pessoas do seed (+ um admin técnico).
  for (const [login, userId] of Object.entries(USER)) {
    await db.query(
      `insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, '{"origem":"script"}')`,
      [userId, `${login}@teste.local`],
    );
  }
  for (const [login, pessoaId] of Object.entries(PESSOA)) {
    await db.query(`update public.pessoas set user_id = $1, usuario = $2 where id = $3`, [
      USER[login as Login],
      login,
      pessoaId,
    ]);
  }
  await db.query(
    `insert into public.pessoas (user_id, nome, usuario, cargo) values ($1, 'Admin', 'admin', 'admin')`,
    [USER.admin],
  );
  return db;
}

type Opcoes = { persistir?: boolean };

/**
 * Executa `fn` como um usuário autenticado (ou anônimo, com `null`).
 * Por padrão desfaz tudo no fim, para os testes não interferirem entre si.
 */
export async function como<T>(
  db: PGlite,
  userId: string | null,
  fn: (tx: Transaction) => Promise<T>,
  { persistir = false }: Opcoes = {},
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? ""]);
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
    const resultado = await fn(tx);
    if (!persistir) await tx.rollback();
    return resultado;
  });
}

export async function linhas<T = Record<string, unknown>>(
  tx: Transaction,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows;
}
