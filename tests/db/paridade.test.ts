// A interface usa nivelEfetivo() para decidir o que mostrar; o banco usa
// public.nivel_rank() para decidir o que permitir. Os dois precisam concordar.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { nivelEfetivo } from "@/core/permissoes";
import type { AcessoEquipe, Equipe, Membro, Pessoa } from "@/lib/dominio";
import { criarBanco, PESSOA, EQUIPE } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await criarBanco();
  // Casos de borda: líder com cargo "membro" (não ganha gestão), leitor, desligado.
  await db.exec(`
    update public.equipes set lider_id = '${PESSOA.giovana}' where id = '${EQUIPE.marketing}';
    insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values
      ('${PESSOA.eduardo}', '${EQUIPE.dados}', 'leitor'),
      ('${PESSOA.thiago}', '${EQUIPE.dados}', 'operador');
    update public.pessoas set situacao = 'desligado' where id = '${PESSOA.thiago}';
  `);
});

describe("paridade cliente × banco", () => {
  it("nivelEfetivo() == public.nivel_rank() para toda pessoa × equipe", async () => {
    const pessoas = (await db.query<Pessoa>(`select * from public.pessoas`)).rows;
    const equipes = (await db.query<Equipe>(`select * from public.equipes`)).rows;
    const coords = (await db.query<Membro>(`select equipe_id, pessoa_id from public.equipe_coordenadores`)).rows;
    const acessos = (await db.query<AcessoEquipe>(`select * from public.acessos_equipe`)).rows;
    const banco = (
      await db.query<{ p: string; e: string; n: number }>(
        `select p.id as p, e.id as e, public.nivel_rank(p.id, e.id) as n from public.pessoas p cross join public.equipes e`,
      )
    ).rows;

    expect(banco.length).toBe(pessoas.length * equipes.length);
    for (const { p, e, n } of banco) {
      const cliente = nivelEfetivo(pessoas.find((x) => x.id === p)!, equipes.find((x) => x.id === e)!, coords, acessos);
      expect({ p, e, nivel: cliente.nivel }).toEqual({ p, e, nivel: n });
    }
  });
});
