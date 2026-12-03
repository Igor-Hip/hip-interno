// Painéis do Looker: só em espaço que montou a ferramenta; leitor vê, operador cadastra, só URL de incorporação.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;
const URL = "https://lookerstudio.google.com/embed/reporting/abc/page/p1";

beforeAll(async () => {
  db = await criarBanco();
  await db.query(
    `insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $3, 'operador'), ($2, $3, 'leitor'), ($1, $4, 'operador')
     on conflict (pessoa_id, equipe_id) do update set nivel = excluded.nivel`,
    [PESSOA.giovana, PESSOA.eduardo, EQUIPE.dados, EQUIPE.marketing],
  );
});

const inserir = (tx: { query: PGlite["query"] }, equipe: string, url = URL) =>
  tx.query(`insert into public.paineis_looker (equipe_id, titulo, url) values ($1, 'Funil', $2)`, [equipe, url]);

describe("painéis do Looker", () => {
  it("operador cadastra no espaço que montou; leitor só vê", async () => {
    await como(db, USER.giovana, (tx) => inserir(tx, EQUIPE.dados), { persistir: true });
    await como(db, USER.eduardo, async (tx) => {
      expect(await linhas(tx, `select id from public.paineis_looker`)).toHaveLength(1);
      await expect(inserir(tx, EQUIPE.dados)).rejects.toThrow();
    });
  });

  it("recusa espaço sem a ferramenta e endereço que não é do Looker Studio", async () => {
    await como(db, USER.giovana, async (tx) => {
      await expect(inserir(tx, EQUIPE.marketing)).rejects.toThrow();
    });
    await como(db, USER.giovana, async (tx) => {
      await expect(inserir(tx, EQUIPE.dados, "https://site-qualquer.com/embed/")).rejects.toThrow();
    });
  });
});

describe("ferramentas cadastradas (link)", () => {
  const cadastrar = (tx: { query: PGlite["query"] }) =>
    tx.query(`insert into public.ferramentas_link (equipe_id, nome, url) values ($1, 'Drive', 'https://drive.google.com/x')`, [EQUIPE.dados]);

  it("líder e acima cadastram; operador e leitor só veem", async () => {
    await como(db, USER.giovana, async (tx) => {
      await expect(cadastrar(tx)).rejects.toThrow();
    });
    await como(db, USER.italo, (tx) => cadastrar(tx), { persistir: true });
    await como(db, USER.eduardo, async (tx) => {
      expect(await linhas(tx, `select id from public.ferramentas_link`)).toHaveLength(1);
    });
  });
});
