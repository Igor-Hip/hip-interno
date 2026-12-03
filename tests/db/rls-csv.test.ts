// Poucos casos: importação em lote, duplicados, desfazer e exportação (fase 6).
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { chaveUrl } from "@/modules/planilha-mae/regras";
import { pontuarPar } from "@/modules/planilha-mae/duplicidade";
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

  it("pontua vários sinais (título escrito diferente, site, hub) igual no banco e no navegador", async () => {
    const itens = [
      { idx: 0, site: "http://cultura.gov.br/premio", titulo: "Outro" },
      { idx: 1, site: "https://y.org", titulo: "Premio cultura viva - 2026", hub: "prosas" },
      { idx: 2, site: "https://z.org", titulo: "Bolsa de pesquisa FAPESP" },
      { idx: 3, site: "https://www.cultura.gov.br/premio/", titulo: "Prêmio Cultura Viva", hub: "Prosas" },
    ];
    const base = { titulo: "Prêmio Cultura Viva 2026", site: "https://www.cultura.gov.br/premio/?utm_source=x", hub: "Prosas" };
    await como(db, USER.giovana, async (tx) => {
      const r = await linhas<{ idx: number; nivel: string; pontos: number }>(tx, `select * from public.detectar_duplicados($1)`, [
        JSON.stringify(itens),
      ]);
      expect(r.map((x) => [x.idx, x.nivel])).toEqual([
        [0, "possivel"],
        [1, "possivel"],
        [3, "alto"],
      ]);
      for (const x of r) expect(x.pontos).toBe(pontuarPar(itens[x.idx]!, base).pontos);
    });
  });

  it('varredura acha duplicatas que já estão na base; "não é o mesmo" não volta a acusar', async () => {
    await db.query(
      `insert into public.editais (titulo, site, hub, deadline) values
         ('Edital Inova Saúde 2026', 'https://inova.org/saude', 'FGV', '2099-05-10'),
         ('Edital  INOVA saude 2026 ', 'https://inova.org/saude?utm_medium=x', 'FGV', '2099-05-10')`,
    );
    const varrer = (persistir: boolean) =>
      como(db, USER.giovana, async (tx) => (await tx.query<{ n: number }>(`select public.varrer_duplicados() as n`)).rows[0]!.n, { persistir });
    expect(await varrer(true)).toBeGreaterThanOrEqual(1);
    const { rows } = await db.query<{ id: string; pontos: number }>(
      `select id, pontos from public.editais_duplicados where motivo = 'varredura' and decisao = 'pendente'`,
    );
    expect(rows[0]!.pontos).toBeGreaterThanOrEqual(70);
    await como(db, USER.giovana, (tx) => tx.query(`select public.decidir_duplicado($1, 'manter')`, [rows[0]!.id]), { persistir: true });
    expect(await varrer(false)).toBe(0);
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
          [
            { dados: { titulo: "Dup", site: "https://cultura.gov.br/premio" }, motivo: "pontuacao", pontos: 80, sinais: { site: { pontos: 55 } } },
            { dados: { titulo: "Novo A.", site: "https://a.org" }, motivo: "arquivo", original_pos: 0, pontos: 100 },
          ],
        );
        return rows[0]!.lote;
      },
      { persistir: true },
    );
    const { rows } = await db.query<{ id: string; estados: string[] }>(`select id, estados from public.editais where import_batch_id = $1`, [lote]);
    expect(rows[0]!.estados).toEqual(["SP", "RJ"]);
    // repetido do próprio arquivo fica ligado à linha que entrou; a pontuação é guardada
    const { rows: dups } = await db.query<{ motivo: string; original_id: string; pontos: number }>(
      `select motivo, original_id, pontos from public.editais_duplicados where import_batch_id = $1 order by motivo`,
      [lote],
    );
    expect(dups.map((d) => [d.motivo, d.pontos])).toEqual([["arquivo", 100], ["pontuacao", 80]]);
    expect(dups[0]!.original_id).toBe(rows[0]!.id);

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
      const { rows } = await tx.query<{ novo: string }>(`select public.decidir_duplicado($1, 'manter', null, true) as novo`, [d[0]!.id]);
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
