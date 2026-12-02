import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await criarBanco();
});

const niveis = (userId: string) =>
  como(db, userId, async (tx) => {
    const rs = await linhas<{ equipe_id: string; nivel: number }>(tx, `select * from public.meus_niveis()`);
    return Object.fromEntries(rs.map((r) => [r.equipe_id, r.nivel]));
  });

describe("anônimo e solicitante pendente", () => {
  it.each(["pessoas", "equipes", "solicitacoes_acesso", "acessos_equipe", "audit_log"])(
    "anônimo não tem acesso à tabela %s",
    async (tabela) => {
      await expect(como(db, null, (tx) => tx.query(`select * from public.${tabela}`))).rejects.toThrow(
        /permission denied/,
      );
    },
  );

  it("papéis da API têm os privilégios que o app usa (projeto Supabase novo)", async () => {
    await expect(
      db.query(`select has_table_privilege('authenticated', 'public.pessoas', 'select, insert, update, delete') as ok`),
    ).resolves.toMatchObject({ rows: [{ ok: true }] });
    await expect(
      db.query(`select has_table_privilege('service_role', 'public.pessoas', 'select, insert, update, delete') as ok`),
    ).resolves.toMatchObject({ rows: [{ ok: true }] });
    await expect(
      db.query(`select has_table_privilege('authenticated', 'public.audit_log', 'insert') as ok`),
    ).resolves.toMatchObject({ rows: [{ ok: false }] });
    await expect(
      db.query(`select has_function_privilege('authenticated', 'public.registrar_auditoria(text,text,text,jsonb)', 'execute') as ok`),
    ).resolves.toMatchObject({ rows: [{ ok: false }] });
  });

  it("cadastro novo vira solicitação pendente, que o solicitante vê e nada mais", async () => {
    const novo = "20000000-0000-4000-c000-000000000001";
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data)
       values ($1, 'novato@x.local', '{"nome":"Novato Teste","usuario":"Novato","mensagem":"Sou da equipe Dados"}')`,
      [novo],
    );
    await como(db, novo, async (tx) => {
      const sol = await linhas<{ status: string; usuario: string; nome: string }>(
        tx,
        `select * from public.solicitacoes_acesso`,
      );
      expect(sol).toEqual([expect.objectContaining({ status: "pendente", usuario: "novato", nome: "Novato Teste" })]);
      expect(await linhas(tx, `select * from public.pessoas`)).toHaveLength(0);
      expect(await linhas(tx, `select * from public.equipes`)).toHaveLength(0);
      expect(await linhas(tx, `select * from public.meus_niveis()`)).toHaveLength(0);
    });
  });
});

describe("níveis efetivos por equipe (menu)", () => {
  it("membro operador só tem nível na própria equipe", async () => {
    const n = await niveis(USER.giovana);
    expect(n[EQUIPE.marketing]).toBe(2);
    expect([n[EQUIPE.tech], n[EQUIPE.dados], n[EQUIPE.adm], n[EQUIPE.rh]]).toEqual([0, 0, 0, 0]);
  });

  it("líder com cargo de líder tem gestão na equipe que lidera", async () => {
    const n = await niveis(USER.thiago);
    expect(n[EQUIPE.tech]).toBe(3);
    expect(n[EQUIPE.dados]).toBe(0);
  });

  it("coordenador tem gestão só nas equipes que coordena", async () => {
    const n = await niveis(USER.igor);
    expect([n[EQUIPE.tech], n[EQUIPE.dados], n[EQUIPE.marketing]]).toEqual([3, 3, 3]);
    expect([n[EQUIPE.adm], n[EQUIPE.rh]]).toEqual([0, 0]);
  });

  it.each(["bianca", "cristian", "admin"] as const)("%s acessa todas as equipes", async (login) => {
    const n = await niveis(USER[login]);
    expect(Object.values(n)).toEqual([3, 3, 3, 3, 3]);
  });

  it("não alocado não vê nenhuma equipe", async () => {
    const n = await niveis(USER.eduardo);
    expect(Object.values(n).every((v) => v === 0)).toBe(true);
  });

  it("leitor recebe nível 1 e perde quando revogado", async () => {
    await como(
      db,
      USER.igor,
      async (tx) => {
        await tx.query(
          `insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $2, 'leitor')`,
          [PESSOA.eduardo, EQUIPE.dados],
        );
      },
      { persistir: true },
    );
    expect((await niveis(USER.eduardo))[EQUIPE.dados]).toBe(1);
    await como(
      db,
      USER.igor,
      (tx) => tx.query(`delete from public.acessos_equipe where pessoa_id = $1 and equipe_id = $2`, [PESSOA.eduardo, EQUIPE.dados]),
      { persistir: true },
    );
    expect((await niveis(USER.eduardo))[EQUIPE.dados]).toBe(0);
  });
});

describe("concessão de acessos", () => {
  const concede = (userId: string, equipe: string) =>
    como(db, userId, (tx) =>
      tx.query(`insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $2, 'leitor')`, [
        PESSOA.eduardo,
        equipe,
      ]),
    );

  it("coordenador concede nas equipes que coordena", async () => {
    await expect(concede(USER.igor, EQUIPE.dados)).resolves.toBeTruthy();
    await expect(concede(USER.bia, EQUIPE.rh)).resolves.toBeTruthy();
  });

  it("coordenador não concede em equipe que não coordena", async () => {
    await expect(concede(USER.igor, EQUIPE.rh)).rejects.toThrow(/row-level security/);
    await expect(concede(USER.bia, EQUIPE.tech)).rejects.toThrow(/row-level security/);
  });

  it("diretor e PM concedem em qualquer equipe", async () => {
    await expect(concede(USER.bianca, EQUIPE.rh)).resolves.toBeTruthy();
    await expect(concede(USER.cristian, EQUIPE.tech)).resolves.toBeTruthy();
  });

  it("operador, leitor e líder não concedem acesso", async () => {
    await expect(concede(USER.giovana, EQUIPE.marketing)).rejects.toThrow(/row-level security/);
    await expect(concede(USER.thiago, EQUIPE.tech)).rejects.toThrow(/row-level security/);
  });

  it("membro comum só enxerga as próprias linhas de acesso", async () => {
    await como(db, USER.giovana, async (tx) => {
      const rs = await linhas<{ pessoa_id: string }>(tx, `select pessoa_id from public.acessos_equipe`);
      expect(rs.length).toBeGreaterThan(0);
      expect(rs.every((r) => r.pessoa_id === PESSOA.giovana)).toBe(true);
    });
  });

  it("registra quem concedeu", async () => {
    await como(db, USER.igor, async (tx) => {
      await tx.query(`insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $2, 'leitor')`, [
        PESSOA.eduardo,
        EQUIPE.tech,
      ]);
      const [r] = await linhas<{ concedido_por: string }>(
        tx,
        `select concedido_por from public.acessos_equipe where pessoa_id = $1 and equipe_id = $2`,
        [PESSOA.eduardo, EQUIPE.tech],
      );
      expect(r?.concedido_por).toBe(PESSOA.igor);
    });
  });
});

describe("edição de pessoas", () => {
  it("a própria pessoa edita contatos e funções", async () => {
    await como(db, USER.giovana, async (tx) => {
      const r = await tx.query(`update public.pessoas set telefone = '11 99999-0000', funcoes = 'Redes sociais' where id = $1`, [
        PESSOA.giovana,
      ]);
      expect(r.affectedRows).toBe(1);
    });
  });

  it("a própria pessoa não muda o próprio cargo", async () => {
    await expect(
      como(db, USER.giovana, (tx) => tx.query(`update public.pessoas set cargo = 'lider' where id = $1`, [PESSOA.giovana])),
    ).rejects.toThrow(/Sem permissão/);
  });

  it("membro não edita outra pessoa (nenhuma linha afetada)", async () => {
    await como(db, USER.giovana, async (tx) => {
      const r = await tx.query(`update public.pessoas set telefone = 'x' where id = $1`, [PESSOA.caio]);
      expect(r.affectedRows).toBe(0);
    });
  });

  it("coordenador promove membro da sua equipe a líder, mas não a coordenador", async () => {
    await como(db, USER.igor, async (tx) => {
      const r = await tx.query(`update public.pessoas set cargo = 'lider' where id = $1`, [PESSOA.giovana]);
      expect(r.affectedRows).toBe(1);
    });
    await expect(
      como(db, USER.igor, (tx) => tx.query(`update public.pessoas set cargo = 'coordenador' where id = $1`, [PESSOA.giovana])),
    ).rejects.toThrow(/Só direção, PM ou admin/);
  });

  it("coordenador não mexe em pessoa de equipe que não coordena", async () => {
    await como(db, USER.bia, async (tx) => {
      const r = await tx.query(`update public.pessoas set cargo = 'membro' where id = $1`, [PESSOA.thiago]);
      expect(r.affectedRows).toBe(0);
    });
  });

  it("membro não altera a hierarquia", async () => {
    await expect(
      como(db, USER.giovana, (tx) =>
        tx.query(`insert into public.hierarquia (pessoa_id, tipo, superior_id) values ($1, 'lider_direto', $2)`, [
          PESSOA.eduardo,
          PESSOA.giovana,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("aprovação de solicitações", () => {
  const criarSolicitante = async (id: string, usuario: string) => {
    await db.query(
      `insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, jsonb_build_object('nome', $3::text, 'usuario', $3::text))`,
      [id, `${usuario}@x.local`, usuario],
    );
    const { rows } = await db.query<{ id: string }>(`select id from public.solicitacoes_acesso where user_id = $1`, [id]);
    return rows[0]!.id;
  };

  it("coordenador aprova na própria equipe: vira operador nela e sem acesso nas outras", async () => {
    const uid = "20000000-0000-4000-c000-000000000002";
    const sol = await criarSolicitante(uid, "dados.novo");
    await como(
      db,
      USER.igor,
      (tx) => tx.query(`select public.aprovar_solicitacao($1, 'membro', $2)`, [sol, EQUIPE.dados]),
      { persistir: true },
    );
    const n = await niveis(uid);
    expect(n[EQUIPE.dados]).toBe(2);
    expect([n[EQUIPE.tech], n[EQUIPE.marketing], n[EQUIPE.adm], n[EQUIPE.rh]]).toEqual([0, 0, 0, 0]);
    await como(db, uid, async (tx) => {
      expect((await linhas(tx, `select * from public.pessoas`)).length).toBeGreaterThan(0);
    });
  });

  it("aprovação pode vincular a uma pessoa do organograma (sem login)", async () => {
    const uid = "20000000-0000-4000-c000-000000000003";
    const sol = await criarSolicitante(uid, "pedro");
    await como(
      db,
      USER.bianca,
      (tx) => tx.query(`select public.aprovar_solicitacao($1, 'membro', $2, 'operador', $3)`, [sol, EQUIPE.tech, "00000000-0000-4000-a000-00000000000c"]),
      { persistir: true },
    );
    const { rows } = await db.query<{ user_id: string; usuario: string }>(
      `select user_id, usuario from public.pessoas where id = '00000000-0000-4000-a000-00000000000c'`,
    );
    expect(rows[0]).toEqual({ user_id: uid, usuario: "pedro" });
  });

  it("coordenador não aprova em equipe alheia nem com cargo de liderança", async () => {
    const sol = await criarSolicitante("20000000-0000-4000-c000-000000000004", "fulano");
    await expect(
      como(db, USER.igor, (tx) => tx.query(`select public.aprovar_solicitacao($1, 'membro', $2)`, [sol, EQUIPE.rh])),
    ).rejects.toThrow(/não pode conceder/);
    await expect(
      como(db, USER.igor, (tx) => tx.query(`select public.aprovar_solicitacao($1, 'coordenador', $2)`, [sol, EQUIPE.dados])),
    ).rejects.toThrow(/Só direção, PM ou admin/);
  });

  it("membro não vê nem decide solicitações", async () => {
    const sol = await criarSolicitante("20000000-0000-4000-c000-000000000005", "ciclano");
    await como(db, USER.giovana, async (tx) => {
      expect(await linhas(tx, `select * from public.solicitacoes_acesso`)).toHaveLength(0);
    });
    await expect(
      como(db, USER.giovana, (tx) => tx.query(`select public.recusar_solicitacao($1)`, [sol])),
    ).rejects.toThrow(/Sem permissão/);
    await expect(
      como(db, USER.bianca, (tx) => tx.query(`select public.recusar_solicitacao($1, 'Não identificado')`, [sol]), {
        persistir: true,
      }),
    ).resolves.toBeTruthy();
  });
});

describe("acompanhamento e auditoria", () => {
  const acompanha = (userId: string, pessoa: string) =>
    como(db, userId, async (tx) => {
      const [r] = await linhas<{ ok: boolean }>(tx, `select public.acompanha($1) as ok`, [pessoa]);
      return r?.ok;
    });

  it("a pessoa acompanha a si mesma; colegas não", async () => {
    expect(await acompanha(USER.giovana, PESSOA.giovana)).toBe(true);
    expect(await acompanha(USER.giovana, PESSOA.caio)).toBe(false);
    expect(await acompanha(USER.caio, PESSOA.giovana)).toBe(false);
  });

  it("coordenador acompanha só quem está nas suas equipes", async () => {
    expect(await acompanha(USER.igor, PESSOA.giovana)).toBe(true);
    expect(await acompanha(USER.igor, PESSOA.bia)).toBe(false);
    expect(await acompanha(USER.bia, PESSOA.thiago)).toBe(false);
  });

  it("direção e PM acompanham todos; admin técnico não", async () => {
    expect(await acompanha(USER.bianca, PESSOA.thiago)).toBe(true);
    expect(await acompanha(USER.cristian, PESSOA.giovana)).toBe(true);
    expect(await acompanha(USER.admin, PESSOA.giovana)).toBe(false);
  });

  it("auditoria registra o autor e só a liderança/admin lê", async () => {
    await como(db, USER.giovana, async (tx) => {
      expect(await linhas(tx, `select * from public.audit_log`)).toHaveLength(0);
    });
    await como(db, USER.bianca, async (tx) => {
      const rs = await linhas<{ ator_id: string; acao: string }>(
        tx,
        `select ator_id, acao from public.audit_log where entidade = 'solicitacoes_acesso' and acao = 'recusar_solicitacao'`,
      );
      expect(rs[0]?.ator_id).toBe(PESSOA.bianca);
    });
  });

  it("ninguém escreve direto no audit_log", async () => {
    await expect(
      como(db, USER.bianca, (tx) => tx.query(`insert into public.audit_log (acao, entidade) values ('x', 'y')`)),
    ).rejects.toThrow(/permission denied|row-level security/);
  });
});
