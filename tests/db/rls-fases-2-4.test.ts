// Poucos casos, só as regras de permissão críticas das fases 2 a 4.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;
const semana = ["2000-01-01", "2100-01-01"];

beforeAll(async () => {
  db = await criarBanco();
  // Giovana cria uma tarefa em Marketing.
  const { rows } = await db.query<{ id: string }>(
    `select id from public.kanban_colunas where equipe_id = $1 order by posicao limit 1`,
    [EQUIPE.marketing],
  );
  await como(db, USER.giovana, (tx) =>
    tx.query(`insert into public.tarefas (equipe_id, coluna_id, titulo) values ($1, $2, 'Post')`, [EQUIPE.marketing, rows[0]!.id]),
  { persistir: true });
});

describe("métricas por pessoa (fase 2)", () => {
  const quem = (u: string) =>
    como(db, u, async (tx) =>
      (await linhas<{ pessoa_id: string; incluidas: number }>(tx, `select * from public.metricas_pessoas($1, $2)`, semana)),
    );

  it("a pessoa vê só as próprias; coordenador as das suas equipes; direção todas; admin só as dele", async () => {
    const g = await quem(USER.giovana);
    expect(g.map((r) => r.pessoa_id)).toEqual([PESSOA.giovana]);
    expect(g[0]!.incluidas).toBe(1);

    const igor = (await quem(USER.igor)).map((r) => r.pessoa_id);
    expect(igor).toContain(PESSOA.giovana); // Marketing é coordenada pelo Igor
    expect(igor).not.toContain(PESSOA.bia);

    expect((await quem(USER.bia)).map((r) => r.pessoa_id)).not.toContain(PESSOA.giovana);
    expect((await quem(USER.bianca)).length).toBeGreaterThan(5);
    expect((await quem(USER.admin)).every((r) => r.pessoa_id !== PESSOA.giovana)).toBe(true);
  });

  it("série semanal de outra pessoa vem vazia para quem não acompanha", async () => {
    await como(db, USER.thiago, async (tx) => {
      expect(await linhas(tx, `select * from public.serie_semanal($1)`, [PESSOA.giovana])).toHaveLength(0);
    });
  });

  it("só a liderança registra acesso ao Acompanhamento, e fica no audit_log", async () => {
    await expect(como(db, USER.admin, (tx) => tx.query(`select public.registrar_acesso_acompanhamento()`))).rejects.toThrow(/liderança/);
    await como(db, USER.igor, (tx) => tx.query(`select public.registrar_acesso_acompanhamento()`), { persistir: true });
    const { rows } = await db.query(`select 1 from public.audit_log where entidade = 'acompanhamento' and ator_id = $1`, [PESSOA.igor]);
    expect(rows).toHaveLength(1);
  });

  it("interações contam a atividade da pessoa; meta e progresso só pela liderança (líder em diante), nunca os próprios", async () => {
    const [g] = await como(db, USER.giovana, (tx) =>
      linhas<{ interacoes: number; editais_manuais: number }>(tx, `select * from public.metricas_pessoas($1, $2)`, semana),
    );
    expect(g!.interacoes).toBeGreaterThanOrEqual(1);
    expect(g!.editais_manuais).toBe(0);

    const cat = (await db.query<{ id: string }>(`select id from public.categorias_meta where nome = 'Posts'`)).rows[0]!.id;
    const meta = (u: string, pessoa: string = PESSOA.giovana) =>
      como(db, u, (tx) =>
        tx.query(`insert into public.metas_pessoa (pessoa_id, categoria_id, alvo, vigente_desde) values ($1, $2, 12, '2026-12-01')`, [pessoa, cat]),
      );
    const progresso = (u: string) =>
      como(db, u, (tx) => tx.query(`insert into public.metas_progresso (pessoa_id, categoria_id, quantidade) values ($1, $2, 3)`, [PESSOA.giovana, cat]));
    await expect(meta(USER.giovana)).rejects.toThrow(/row-level security/); // a própria pessoa
    await expect(meta(USER.thiago)).rejects.toThrow(/row-level security/); // líder de outra equipe
    await expect(progresso(USER.giovana)).rejects.toThrow(/row-level security/);
    await expect(meta(USER.caio, PESSOA.caio)).rejects.toThrow(/row-level security/); // líder não mexe na própria
    await meta(USER.caio); // líder de Marketing
    await progresso(USER.caio);
    await progresso(USER.igor); // coordenador
  });
});

describe("espaços (fase 3)", () => {
  const meta = (u: string, equipe: string) =>
    como(db, u, (tx) =>
      tx.query(`insert into public.equipe_metas (equipe_id, titulo, indicador, alvo) values ($1, 'Entregar 10', 'concluidas', 10)`, [equipe]),
    );

  it("metas: coordenação da equipe e direção criam; líder e operador não", async () => {
    await expect(meta(USER.igor, EQUIPE.marketing)).resolves.toBeTruthy();
    await expect(meta(USER.bianca, EQUIPE.rh)).resolves.toBeTruthy();
    await expect(meta(USER.igor, EQUIPE.rh)).rejects.toThrow(/row-level security/);
    await expect(meta(USER.caio, EQUIPE.marketing)).rejects.toThrow(/row-level security/);
    await expect(meta(USER.giovana, EQUIPE.marketing)).rejects.toThrow(/row-level security/);
  });

  it("avisos: líder escreve; operador não", async () => {
    const aviso = (u: string) =>
      como(db, u, (tx) => tx.query(`insert into public.equipe_avisos (equipe_id, titulo) values ($1, 'Reunião')`, [EQUIPE.marketing]));
    await expect(aviso(USER.caio)).resolves.toBeTruthy();
    await expect(aviso(USER.giovana)).rejects.toThrow(/row-level security/);
  });

  it("indicadores: quem tem acesso à equipe vê; quem não tem recebe erro", async () => {
    await como(db, USER.giovana, async (tx) => {
      const [r] = await linhas<{ criadas: number }>(tx, `select * from public.indicadores_equipe($1, '2000-01-01', '2100-01-01')`, [EQUIPE.marketing]);
      expect(r!.criadas).toBe(1);
    });
    await expect(
      como(db, USER.giovana, (tx) => tx.query(`select * from public.indicadores_equipe($1, '2000-01-01', '2100-01-01')`, [EQUIPE.tech])),
    ).rejects.toThrow(/Sem acesso/);
  });

  it("ferramentas montadas: Dados tem a Planilha Mãe; só quem concede monta", async () => {
    await como(db, USER.italo, async (tx) => {
      const r = await linhas<{ ferramenta: string }>(tx, `select ferramenta from public.espaco_ferramentas where equipe_id = $1`, [EQUIPE.dados]);
      expect(r.map((x) => x.ferramenta)).toContain("planilha-mae");
      await expect(
        tx.query(`insert into public.espaco_ferramentas (equipe_id, ferramenta) values ($1, 'outra')`, [EQUIPE.dados]),
      ).rejects.toThrow(/row-level security/);
    });
  });
});

describe("manuais (fase 4)", () => {
  async function criarManual(u: string, escopos: string, situacao = "publicado") {
    return como(
      db,
      u,
      async (tx) => {
        const [m] = await linhas<{ id: string }>(
          tx,
          `insert into public.manuais (titulo, arquivo_caminho, arquivo_nome, situacao)
           values ('Manual', 'x/a.pdf', 'a.pdf', $1) returning id`,
          [situacao],
        );
        await tx.query(escopos.replaceAll(":id", m!.id));
        return m!.id;
      },
      { persistir: true },
    );
  }

  it("só coordenação em diante anexa manuais", async () => {
    await expect(criarManual(USER.caio, "select 1")).rejects.toThrow(/row-level security/);
    await expect(criarManual(USER.giovana, "select 1")).rejects.toThrow(/row-level security/);
  });

  it("geral publicado: todos veem; rascunho: só quem edita", async () => {
    const geral = await criarManual(USER.igor, `insert into public.manual_escopos (manual_id, tipo) values (':id', 'geral')`);
    const rascunho = await criarManual(
      USER.igor,
      `insert into public.manual_escopos (manual_id, tipo) values (':id', 'geral')`,
      "rascunho",
    );
    await como(db, USER.giovana, async (tx) => {
      expect(await linhas(tx, `select id from public.manuais where id = $1`, [geral])).toHaveLength(1);
      expect(await linhas(tx, `select id from public.manuais where id = $1`, [rascunho])).toHaveLength(0);
    });
  });

  it("de equipe: só quem tem acesso à equipe vê; coordenador não põe em equipe que não coordena", async () => {
    const m = await criarManual(
      USER.igor,
      `insert into public.manual_escopos (manual_id, tipo, equipe_id) values (':id', 'equipe', '${EQUIPE.dados}')`,
    );
    await como(db, USER.italo, async (tx) => {
      expect(await linhas(tx, `select id from public.manuais where id = $1`, [m])).toHaveLength(1);
    });
    await como(db, USER.giovana, async (tx) => {
      expect(await linhas(tx, `select id from public.manuais where id = $1`, [m])).toHaveLength(0);
    });
    await expect(
      criarManual(USER.igor, `insert into public.manual_escopos (manual_id, tipo, equipe_id) values (':id', 'equipe', '${EQUIPE.rh}')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("trocar o arquivo cria nova versão", async () => {
    const m = await criarManual(USER.bianca, `insert into public.manual_escopos (manual_id, tipo) values (':id', 'geral')`);
    await como(db, USER.bianca, (tx) => tx.query(`update public.manuais set arquivo_caminho = 'x/b.pdf' where id = $1`, [m]), {
      persistir: true,
    });
    const { rows } = await db.query<{ versao: number }>(`select versao from public.manual_versoes where manual_id = $1 order by versao`, [m]);
    expect(rows.map((r) => r.versao)).toEqual([1, 2]);
  });
});
