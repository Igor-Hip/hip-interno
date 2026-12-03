// Poucos casos: só as regras críticas da Planilha Mãe (fase 5).
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;
let protegido = "";

beforeAll(async () => {
  db = await criarBanco();
  // Dados: Ítalo é o líder (gestão). Giovana vira operadora e Caio leitor para os testes.
  await db.query(
    `insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $3, 'operador'), ($2, $3, 'leitor')`,
    [PESSOA.giovana, PESSOA.caio, EQUIPE.dados],
  );
  const { rows } = await db.query<{ id: string }>(
    `insert into public.editais (titulo, site, protegido) values ('Antigo', 'https://a.org', true) returning id`,
  );
  protegido = rows[0]!.id;
});

const inserir = (tx: { query: PGlite["query"] }, extra = "") =>
  tx.query(`insert into public.editais (titulo, site${extra ? ", " + extra.split("=")[0] : ""}) values ('  Edital   novo ', 'https://x.org'${extra ? ", " + extra.split("=")[1] : ""}) returning *`);

describe("planilha mãe: permissões", () => {
  it("sem acesso não vê; leitor vê mas não cria; operador cria", async () => {
    await como(db, USER.eduardo, async (tx) => {
      expect(await linhas(tx, `select id from public.editais`)).toHaveLength(0);
      await expect(inserir(tx)).rejects.toThrow();
    });
    await como(db, USER.caio, async (tx) => {
      expect(await linhas(tx, `select id from public.editais`)).toHaveLength(1);
      await expect(inserir(tx)).rejects.toThrow();
    });
    await como(db, USER.giovana, async (tx) => {
      const { rows } = await inserir(tx);
      expect((rows[0] as { titulo: string }).titulo).toBe("Edital novo");
    });
  });

  it("linha protegida: operador não edita nem exclui; líder e acima editam", async () => {
    await como(db, USER.giovana, async (tx) => {
      await expect(tx.query(`update public.editais set titulo = 'x' where id = $1`, [protegido])).rejects.toThrow(/protegido/);
    });
    await como(db, USER.giovana, async (tx) => {
      const { affectedRows } = await tx.query(`delete from public.editais where id = $1`, [protegido]);
      expect(affectedRows).toBe(0);
    });
    await como(db, USER.italo, async (tx) => {
      const { affectedRows } = await tx.query(`update public.editais set titulo = 'Antigo 2' where id = $1`, [protegido]);
      expect(affectedRows).toBe(1);
    });
  });

  it("listas e regras: só gestão da ferramenta altera; job de situação não é chamável pela API", async () => {
    await como(db, USER.giovana, async (tx) => {
      const { affectedRows } = await tx.query(`update public.listas set ativo = false where lista = 'categoria'`);
      expect(affectedRows).toBe(0);
    });
    await como(db, USER.giovana, async (tx) => {
      await expect(tx.query(`select public.atualizar_situacao_editais()`)).rejects.toThrow();
    });
    await como(db, USER.italo, async (tx) => {
      const { affectedRows } = await tx.query(`update public.listas set ordem = ordem where lista = 'moeda'`);
      expect(affectedRows).toBeGreaterThan(0);
    });
  });
});

describe("planilha mãe: situação", () => {
  it("prazo hoje fica aberto, ontem vence, contínuo nunca vence; o job corrige o que mudou", async () => {
    await como(db, USER.giovana, async (tx) => {
      const sit = async (extra: string) => ((await inserir(tx, extra)).rows[0] as { situacao: string }).situacao;
      expect(await sit("deadline=public.hoje_sp()")).toBe("aberto");
      expect(await sit("deadline=public.hoje_sp() - 1")).toBe("vencido");
      expect(await sit("prazo_continuo=true")).toBe("aberto");
    });
    // Simula a virada do dia: grava 'aberto' num prazo já passado sem passar pelo gatilho.
    await db.exec(`set session_replication_role = replica; update public.editais set deadline = public.hoje_sp() - 3 where id = '${protegido}'; set session_replication_role = origin;`);
    const { rows } = await db.query<{ n: number }>(`select public.atualizar_situacao_editais() as n`);
    expect(rows[0]!.n).toBeGreaterThanOrEqual(1);
  });
});
