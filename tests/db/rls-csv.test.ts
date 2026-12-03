// Poucos casos: importação em lote, duplicados, desfazer e exportação (fase 6).
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { chaveUrl } from "@/modules/planilha-mae/regras";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await criarBanco();
  await db.query(
    `insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $3, 'operador'), ($2, $3, 'leitor')`,
    [PESSOA.giovana, PESSOA.caio, EQUIPE.dados],
  );
  await db.query(
    `insert into public.editais (titulo, site, hub) values ('Prêmio Cultura Viva 2026', 'https://www.cultura.gov.br/premio/?utm_source=x', 'Prosas')`,
  );
});

const importar = (tx: { query: PGlite["query"] }, editais: unknown[], duplicados: unknown[] = []) =>
  tx.query<{ lote: string }>(`select public.importar_editais('a.csv', 'Plataforma HipGlobal', $1, $2, $3, '[]') as lote`, [
    editais.length + duplicados.length,
    JSON.stringify(editais),
    JSON.stringify(duplicados),
  ]);

describe("csv e duplicados", () => {
  it("chave de URL do banco é igual à do navegador", async () => {
    const urls = ["https://www.X.org/a/?utm_source=1&id=2#topo", "http://x.org/a?id=2", "x.org/a/", "https://x.org/?utm_a=1&utm_b=2"];
    for (const u of urls) {
      const { rows } = await db.query<{ k: string }>(`select public.chave_url($1) as k`, [u]);
      expect(rows[0]!.k).toBe(chaveUrl(u));
    }
  });

  it("detecta por URL normalizada e por título quase igual no mesmo hub", async () => {
    await como(db, USER.giovana, async (tx) => {
      const r = await linhas<{ idx: number; motivo: string }>(tx, `select * from public.detectar_duplicados($1)`, [
        JSON.stringify([
          { idx: 0, site: "http://cultura.gov.br/premio", titulo: "Outro", hub: null },
          { idx: 1, site: "https://y.org", titulo: "Prêmio Cultura Viva 2026.", hub: "prosas" },
          { idx: 2, site: "https://z.org", titulo: "Prêmio Cultura Viva 2026", hub: "FGV" },
        ]),
      ]);
      expect(r.map((x) => [x.idx, x.motivo])).toEqual([
        [0, "url"],
        [1, "titulo"],
      ]);
    });
  });

  it("leitor não importa; operador importa o lote; só gestão desfaz", async () => {
    await como(db, USER.caio, async (tx) => {
      await expect(importar(tx, [{ titulo: "X", site: "https://x.org" }])).rejects.toThrow(/operador/);
    });
    const lote = await como(
      db,
      USER.giovana,
      async (tx) => {
        const { rows } = await importar(
          tx,
          [{ titulo: "Novo A", site: "https://a.org", categorias: ["Cultura"], estados: ["SP", "RJ"], deadline: "2099-01-01" }],
          [{ dados: { titulo: "Dup", site: "https://cultura.gov.br/premio" }, motivo: "url" }],
        );
        return rows[0]!.lote;
      },
      { persistir: true },
    );
    const { rows } = await db.query<{ estados: string[] }>(`select estados from public.editais where import_batch_id = $1`, [lote]);
    expect(rows[0]!.estados).toEqual(["SP", "RJ"]);

    await como(db, USER.giovana, async (tx) => {
      await expect(tx.query(`select public.desfazer_importacao($1)`, [lote])).rejects.toThrow(/líder/);
    });
    await como(db, USER.italo, (tx) => tx.query(`select public.desfazer_importacao($1)`, [lote]), { persistir: true });
    expect((await db.query(`select 1 from public.editais where import_batch_id = $1`, [lote])).rows).toHaveLength(0);
    expect((await db.query(`select 1 from public.editais_duplicados where import_batch_id = $1`, [lote])).rows).toHaveLength(0);
  });

  it("'manter os dois' cria o edital como filho do original; operador não exporta", async () => {
    const { rows: o } = await db.query<{ id: string }>(`select id from public.editais where titulo like 'Prêmio%'`);
    const { rows: d } = await db.query<{ id: string }>(
      `insert into public.editais_duplicados (dados, original_id, motivo) values ('{"titulo":"Ciclo 2","site":"https://c2.org"}', $1, 'titulo') returning id`,
      [o[0]!.id],
    );
    await como(db, USER.giovana, async (tx) => {
      const { rows } = await tx.query<{ novo: string }>(`select public.decidir_duplicado($1, 'manter') as novo`, [d[0]!.id]);
      const filho = await linhas<{ parent_id: string }>(tx, `select parent_id from public.editais where id = $1`, [rows[0]!.novo]);
      expect(filho[0]!.parent_id).toBe(o[0]!.id);
    });
    await como(db, USER.giovana, async (tx) => {
      await expect(
        tx.query(`insert into public.export_batches (perfil, arquivo_nome, quantidade) values ('x', 'x.csv', 0)`),
      ).rejects.toThrow();
    });
  });
});
