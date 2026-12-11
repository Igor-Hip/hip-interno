// Admin do sistema (separado do cargo) e desligamento de quem sai.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await criarBanco();
  // Igor é coordenador no organograma; vira admin do sistema sem mudar o cargo.
  await db.query(`update public.pessoas set admin_sistema = true where id = $1`, [PESSOA.igor]);
});

describe("admin do sistema", () => {
  it("tem acesso total e gestão em todas as equipes, mantendo o cargo", async () => {
    await como(db, USER.igor, async (tx) => {
      const [r] = await linhas<{ total: boolean; nivel: number; cargo: string }>(
        tx,
        `select public.acesso_total() as total, public.nivel_rank($1, $2) as nivel, public.meu_cargo()::text as cargo`,
        [PESSOA.igor, EQUIPE.marketing],
      );
      expect(r).toEqual({ total: true, nivel: 3, cargo: "coordenador" });
    });
  });

  it("ninguém marca a si mesmo; coordenador comum não marca ninguém", async () => {
    await como(db, USER.igor, async (tx) => {
      await expect(tx.query(`update public.pessoas set admin_sistema = false where id = $1`, [PESSOA.igor])).rejects.toThrow(/admin do sistema/);
    });
    await como(db, USER.bia, async (tx) => {
      await expect(tx.query(`update public.pessoas set admin_sistema = true where id = $1`, [PESSOA.bia])).rejects.toThrow();
    });
  });

  it("desligar tira das equipes e apaga o login; só acesso total desliga", async () => {
    await como(db, USER.caio, async (tx) => {
      await expect(tx.query(`select public.desligar_pessoa($1)`, [PESSOA.giovana])).rejects.toThrow(/desligam/);
    });
    await como(db, USER.igor, (tx) => tx.query(`select public.desligar_pessoa($1)`, [PESSOA.giovana]), { persistir: true });
    const { rows } = await db.query<{ situacao: string; user_id: string | null }>(`select situacao, user_id from public.pessoas where id = $1`, [PESSOA.giovana]);
    expect(rows[0]).toEqual({ situacao: "desligado", user_id: null });
    expect((await db.query(`select 1 from auth.users where id = $1`, [USER.giovana])).rows).toHaveLength(0);
    expect((await db.query(`select 1 from public.equipe_membros where pessoa_id = $1`, [PESSOA.giovana])).rows).toHaveLength(0);
  });
});
