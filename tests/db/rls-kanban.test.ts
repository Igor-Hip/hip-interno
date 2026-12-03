import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { criarBanco, como, linhas, EQUIPE, PESSOA, USER } from "./harness";

let db: PGlite;

const colunas = async (equipe: string) =>
  (
    await db.query<{ id: string; nome: string; concluida: boolean }>(
      `select id, nome, concluida from public.kanban_colunas where equipe_id = $1 order by posicao`,
      [equipe],
    )
  ).rows;

async function criarTarefa(userId: string, equipe: string, titulo = "Tarefa de teste", persistir = true) {
  const [col] = await colunas(equipe);
  return como(
    db,
    userId,
    async (tx) => {
      const [t] = await linhas<{ id: string }>(
        tx,
        `insert into public.tarefas (equipe_id, coluna_id, titulo) values ($1, $2, $3) returning id`,
        [equipe, col!.id, titulo],
      );
      return t!.id;
    },
    { persistir },
  );
}

const umValor = async <T>(tx: Transaction, sql: string, params: unknown[] = []) =>
  (await linhas<{ v: T }>(tx, sql, params))[0]?.v;

beforeAll(async () => {
  db = await criarBanco();
  // Eduardo: leitor em Dados.
  await db.query(`insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values ($1, $2, 'leitor')`, [
    PESSOA.eduardo,
    EQUIPE.dados,
  ]);
});

describe("quadro padrão", () => {
  it("cada equipe nasce com 4 colunas, 4 prioridades e configuração", async () => {
    for (const equipe of Object.values(EQUIPE)) {
      const cols = await colunas(equipe);
      expect(cols.map((c) => c.nome)).toEqual(["A fazer", "Em andamento", "Revisão", "Concluído"]);
      expect(cols.filter((c) => c.concluida).map((c) => c.nome)).toEqual(["Concluído"]);
      const { rows } = await db.query(`select 1 from public.kanban_prioridades where equipe_id = $1`, [equipe]);
      expect(rows).toHaveLength(4);
    }
  });

  it("equipe nova também ganha o quadro padrão", async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.equipes (slug, nome) values ('teste-quadro', 'Teste') returning id`,
    );
    expect(await colunas(rows[0]!.id)).toHaveLength(4);
    await db.query(`delete from public.equipes where id = $1`, [rows[0]!.id]);
  });
});

describe("tarefas por nível de acesso", () => {
  it("operador cria tarefa na própria equipe e vira o autor", async () => {
    const id = await criarTarefa(USER.giovana, EQUIPE.marketing);
    const { rows } = await db.query<{ criado_por: string }>(`select criado_por from public.tarefas where id = $1`, [id]);
    expect(rows[0]!.criado_por).toBe(PESSOA.giovana);
  });

  it("operador de uma equipe não cria em outra", async () => {
    await expect(criarTarefa(USER.giovana, EQUIPE.tech, "x", false)).rejects.toThrow(/row-level security/);
  });

  it("sem acesso não vê as tarefas da equipe", async () => {
    await criarTarefa(USER.italo, EQUIPE.dados, "Tarefa de Dados");
    await como(db, USER.giovana, async (tx) => {
      expect(await linhas(tx, `select * from public.tarefas where equipe_id = $1`, [EQUIPE.dados])).toHaveLength(0);
    });
  });

  it("leitor vê e comenta, mas não cria nem edita", async () => {
    const id = await criarTarefa(USER.italo, EQUIPE.dados, "Para o leitor");
    await como(db, USER.eduardo, async (tx) => {
      expect(await linhas(tx, `select * from public.tarefas where id = $1`, [id])).toHaveLength(1);
      const r = await tx.query(`update public.tarefas set titulo = 'mudou' where id = $1`, [id]);
      expect(r.affectedRows).toBe(0);
      await tx.query(`insert into public.tarefa_comentarios (tarefa_id, texto) values ($1, 'Comentário do leitor')`, [id]);
    });
    await expect(criarTarefa(USER.eduardo, EQUIPE.dados, "x", false)).rejects.toThrow(/row-level security/);
  });

  it("cliente não mexe em situação de aprovação, autor nem equipe", async () => {
    const id = await criarTarefa(USER.giovana, EQUIPE.marketing);
    await expect(
      como(db, USER.giovana, (tx) => tx.query(`update public.tarefas set situacao_aprovacao = 'aprovada' where id = $1`, [id])),
    ).rejects.toThrow(/só mudam pela esteira/);
    await expect(
      como(db, USER.giovana, (tx) => tx.query(`update public.tarefas set equipe_colab_id = $2 where id = $1`, [id, EQUIPE.tech])),
    ).rejects.toThrow(/só mudam pela esteira/);
  });

  it("coluna precisa ser do quadro da própria equipe", async () => {
    const id = await criarTarefa(USER.giovana, EQUIPE.marketing);
    const [colTech] = await colunas(EQUIPE.tech);
    await expect(
      como(db, USER.giovana, (tx) => tx.query(`update public.tarefas set coluna_id = $2 where id = $1`, [id, colTech!.id])),
    ).rejects.toThrow(/não pertence ao quadro/);
  });

  it("mover para coluna concluída marca a conclusão e registra eventos", async () => {
    const id = await criarTarefa(USER.giovana, EQUIPE.marketing);
    const cols = await colunas(EQUIPE.marketing);
    const concluido = cols.find((c) => c.concluida)!;
    await como(db, USER.giovana, (tx) => tx.query(`update public.tarefas set coluna_id = $2 where id = $1`, [id, concluido.id]), {
      persistir: true,
    });
    const { rows } = await db.query<{ concluida_em: string | null }>(`select concluida_em from public.tarefas where id = $1`, [id]);
    expect(rows[0]!.concluida_em).not.toBeNull();
    const ev = await db.query<{ acao: string; pessoa_id: string }>(
      `select acao, pessoa_id from public.eventos_atividade where tarefa_id = $1 order by id`,
      [id],
    );
    expect(ev.rows.map((e) => e.acao)).toEqual(["tarefa_criada", "tarefa_movida", "tarefa_concluida"]);
    expect(ev.rows.every((e) => e.pessoa_id === PESSOA.giovana)).toBe(true);
    // Voltar para "A fazer" desfaz a conclusão.
    await como(db, USER.giovana, (tx) => tx.query(`update public.tarefas set coluna_id = $2 where id = $1`, [id, cols[0]!.id]), {
      persistir: true,
    });
    const r2 = await db.query<{ concluida_em: string | null }>(`select concluida_em from public.tarefas where id = $1`, [id]);
    expect(r2.rows[0]!.concluida_em).toBeNull();
  });

  it("atribuir responsável registra evento e notifica a pessoa", async () => {
    const id = await criarTarefa(USER.caio, EQUIPE.marketing, "Para a Giovana");
    await como(db, USER.caio, (tx) => tx.query(`update public.tarefas set responsavel_id = $2 where id = $1`, [id, PESSOA.giovana]), {
      persistir: true,
    });
    await como(db, USER.giovana, async (tx) => {
      const n = await linhas<{ titulo: string }>(tx, `select titulo from public.notificacoes where corpo like '%Para a Giovana%'`);
      expect(n.map((x) => x.titulo)).toContain("Tarefa atribuída a você");
    });
  });
});

describe("personalizar quadro (gestão)", () => {
  const novaColuna = (userId: string, equipe: string) =>
    como(db, userId, (tx) =>
      tx.query(`insert into public.kanban_colunas (equipe_id, nome, posicao) values ($1, 'Nova', 9)`, [equipe]),
    );

  it("líder com cargo de líder personaliza a própria equipe", async () => {
    await expect(novaColuna(USER.thiago, EQUIPE.tech)).resolves.toBeTruthy();
    await expect(novaColuna(USER.caio, EQUIPE.marketing)).resolves.toBeTruthy();
  });

  it("coordenador personaliza as equipes que coordena, não as outras", async () => {
    await expect(novaColuna(USER.igor, EQUIPE.dados)).resolves.toBeTruthy();
    await expect(novaColuna(USER.igor, EQUIPE.rh)).rejects.toThrow(/row-level security/);
  });

  it("operador não personaliza", async () => {
    await expect(novaColuna(USER.giovana, EQUIPE.marketing)).rejects.toThrow(/row-level security/);
  });

  it("excluir coluna leva as tarefas para outra coluna", async () => {
    const id = await criarTarefa(USER.thiago, EQUIPE.tech, "Na coluna que some");
    const [primeira] = await colunas(EQUIPE.tech);
    await como(db, USER.thiago, (tx) => tx.query(`delete from public.kanban_colunas where id = $1`, [primeira!.id]));
    // (rollback) — confere dentro da mesma transação
    await como(db, USER.thiago, async (tx) => {
      await tx.query(`delete from public.kanban_colunas where id = $1`, [primeira!.id]);
      const v = await umValor<string>(tx, `select coluna_id as v from public.tarefas where id = $1`, [id]);
      expect(v).toBeTruthy();
      expect(v).not.toBe(primeira!.id);
    });
  });
});

describe("esteira de aprovação", () => {
  let tarefa: string;
  let aprovacao: string;

  const enviar = (userId: string, tarefaId: string, extra = "") =>
    como(
      db,
      userId,
      async (tx) => {
        const [a] = await linhas<{ id: string }>(
          tx,
          `insert into public.aprovacoes (tarefa_id, contexto ${extra ? ", tipo, opcoes" : ""})
           values ($1, 'Revisar o texto da campanha' ${extra}) returning id`,
          [tarefaId],
        );
        return a!.id;
      },
      { persistir: true },
    );

  const decidir = (userId: string, id: string, status: string, opcao: string | null = null) =>
    como(db, userId, (tx) => tx.query(`select public.decidir_aprovacao($1, $2, 'ok', $3)`, [id, status, opcao]), {
      persistir: true,
    });

  beforeAll(async () => {
    tarefa = await criarTarefa(USER.giovana, EQUIPE.marketing, "Campanha de dezembro");
    aprovacao = await enviar(USER.giovana, tarefa);
  });

  it("enviar marca a tarefa como pendente e notifica direção e PM", async () => {
    const { rows } = await db.query<{ situacao_aprovacao: string }>(`select situacao_aprovacao from public.tarefas where id = $1`, [tarefa]);
    expect(rows[0]!.situacao_aprovacao).toBe("pendente");
    for (const u of [USER.bianca, USER.cristian]) {
      await como(db, u, async (tx) => {
        expect(await linhas(tx, `select * from public.notificacoes where link = '/kanban/aprovacoes'`)).not.toHaveLength(0);
      });
    }
  });

  it("não aceita duas solicitações pendentes para a mesma tarefa", async () => {
    await expect(enviar(USER.giovana, tarefa)).rejects.toThrow(/aprovacoes_uma_pendente|duplicate/);
  });

  it("direção, PM e coordenação veem a esteira toda; os demais só o que enviaram", async () => {
    const ve = (u: string) => como(db, u, (tx) => linhas(tx, `select id from public.aprovacoes where id = $1`, [aprovacao]));
    for (const u of [USER.bianca, USER.cristian, USER.igor, USER.bia, USER.giovana]) expect(await ve(u)).toHaveLength(1);
    // Bia não tem acesso a Marketing, mas lê o título pelo retrato guardado na solicitação.
    await como(db, USER.bia, async (tx) => {
      expect(await linhas(tx, `select id from public.tarefas where id = $1`, [tarefa])).toHaveLength(0);
      const [a] = await linhas<{ tarefa_titulo: string; equipe_id: string }>(
        tx,
        `select tarefa_titulo, equipe_id from public.aprovacoes where id = $1`,
        [aprovacao],
      );
      expect(a).toEqual({ tarefa_titulo: "Campanha de dezembro", equipe_id: EQUIPE.marketing });
    });
    for (const u of [USER.thiago, USER.caio, USER.admin, USER.eduardo]) expect(await ve(u)).toHaveLength(0);
  });

  it("coordenação, admin e solicitante não decidem", async () => {
    for (const u of [USER.igor, USER.admin, USER.giovana]) {
      await expect(decidir(u, aprovacao, "aprovada")).rejects.toThrow(/Só a direção e o PM/);
    }
  });

  it("ninguém altera a solicitação direto (só pela RPC)", async () => {
    await expect(
      como(db, USER.bianca, (tx) => tx.query(`update public.aprovacoes set status = 'aprovada' where id = $1`, [aprovacao])),
    ).rejects.toThrow(/permission denied/);
  });

  it("PM pede ajustes: tarefa e solicitante ficam sabendo; histórico fica", async () => {
    await decidir(USER.cristian, aprovacao, "ajustes");
    const { rows } = await db.query<{ situacao_aprovacao: string }>(`select situacao_aprovacao from public.tarefas where id = $1`, [tarefa]);
    expect(rows[0]!.situacao_aprovacao).toBe("ajustes");
    await como(db, USER.giovana, async (tx) => {
      const n = await linhas<{ titulo: string }>(tx, `select titulo from public.notificacoes`);
      expect(n.map((x) => x.titulo)).toContain("Ajustes solicitados");
      const a = await linhas<{ status: string; decidido_por: string }>(tx, `select status, decidido_por from public.aprovacoes where id = $1`, [aprovacao]);
      expect(a[0]).toEqual({ status: "ajustes", decidido_por: PESSOA.cristian });
    });
    await expect(decidir(USER.bianca, aprovacao, "aprovada")).rejects.toThrow(/já foi decidida/);
  });

  it("decisão exige opções e a escolha precisa ser uma delas", async () => {
    await expect(enviar(USER.giovana, tarefa, ", 'decisao', array['Só A']")).rejects.toThrow(/pelo menos duas opções/);
    const id = await enviar(USER.giovana, tarefa, ", 'decisao', array['Fornecedor A', 'Fornecedor B']");
    await expect(decidir(USER.bianca, id, "aprovada")).rejects.toThrow(/escolha uma das opções/i);
    await expect(decidir(USER.bianca, id, "decidida", "Fornecedor C")).rejects.toThrow(/Escolha uma das opções/);
    await decidir(USER.bianca, id, "decidida", "Fornecedor B");
    const { rows } = await db.query<{ opcao_escolhida: string }>(`select opcao_escolhida from public.aprovacoes where id = $1`, [id]);
    expect(rows[0]!.opcao_escolhida).toBe("Fornecedor B");
  });

  it("com 'mover aprovadas' ligado, aprovar leva o cartão para Concluído", async () => {
    await db.query(`update public.kanban_config set mover_aprovadas = true where equipe_id = $1`, [EQUIPE.marketing]);
    const t = await criarTarefa(USER.giovana, EQUIPE.marketing, "Vai para concluído");
    const a = await enviar(USER.giovana, t);
    await decidir(USER.bianca, a, "aprovada");
    const { rows } = await db.query<{ situacao_aprovacao: string; concluida: boolean; concluida_em: string | null }>(
      `select t.situacao_aprovacao, c.concluida, t.concluida_em from public.tarefas t join public.kanban_colunas c on c.id = t.coluna_id where t.id = $1`,
      [t],
    );
    expect(rows[0]).toMatchObject({ situacao_aprovacao: "aprovada", concluida: true });
    expect(rows[0]!.concluida_em).not.toBeNull();
  });
});

describe("colaborações", () => {
  it("líder da equipe convidada aceita e a tarefa aparece para a outra equipe", async () => {
    const tarefa = await criarTarefa(USER.giovana, EQUIPE.marketing, "Landing com dados");
    const colab = await como(
      db,
      USER.giovana,
      async (tx) =>
        (
          await linhas<{ id: string }>(
            tx,
            `insert into public.colaboracoes (tarefa_id, equipe_origem_id, equipe_destino_id, mensagem)
             values ($1, $2, $3, 'Precisamos dos números') returning id`,
            [tarefa, EQUIPE.tech, EQUIPE.dados], // origem errada de propósito: o banco corrige
          )
        )[0]!.id,
      { persistir: true },
    );
    const { rows } = await db.query<{ equipe_origem_id: string; tarefa_titulo: string }>(
      `select equipe_origem_id, tarefa_titulo from public.colaboracoes where id = $1`,
      [colab],
    );
    expect(rows[0]).toEqual({ equipe_origem_id: EQUIPE.marketing, tarefa_titulo: "Landing com dados" });

    await como(db, USER.italo, async (tx) => {
      expect(await linhas(tx, `select * from public.notificacoes where titulo = 'Pedido de colaboração'`)).not.toHaveLength(0);
      expect(await linhas(tx, `select * from public.tarefas where id = $1`, [tarefa])).toHaveLength(0);
    });
    await expect(
      como(db, USER.thiago, (tx) => tx.query(`select public.decidir_colaboracao($1, true)`, [colab])),
    ).rejects.toThrow(/Só o líder ou a coordenação/);

    await como(db, USER.italo, (tx) => tx.query(`select public.decidir_colaboracao($1, true)`, [colab]), { persistir: true });
    await como(db, USER.italo, async (tx) => {
      expect(await linhas(tx, `select * from public.tarefas where id = $1`, [tarefa])).toHaveLength(1);
      const r = await tx.query(`update public.tarefas set descricao = 'Dados anexados' where id = $1`, [tarefa]);
      expect(r.affectedRows).toBe(1);
    });
    // Leitor da equipe convidada vê, mas não edita.
    await como(db, USER.eduardo, async (tx) => {
      expect(await linhas(tx, `select * from public.tarefas where id = $1`, [tarefa])).toHaveLength(1);
      expect((await tx.query(`update public.tarefas set descricao = 'x' where id = $1`, [tarefa])).affectedRows).toBe(0);
    });
  });
});

describe("notificações e eventos", () => {
  it("ninguém cria notificação direto e cada um só vê as suas", async () => {
    await expect(
      como(db, USER.bianca, (tx) =>
        tx.query(`insert into public.notificacoes (pessoa_id, titulo) values ($1, 'x')`, [PESSOA.giovana]),
      ),
    ).rejects.toThrow(/permission denied/);
    await como(db, USER.caio, async (tx) => {
      const ns = await linhas<{ pessoa_id: string }>(tx, `select pessoa_id from public.notificacoes`);
      expect(ns.every((n) => n.pessoa_id === PESSOA.caio)).toBe(true);
    });
  });

  it("eventos: a pessoa vê os seus; coordenador as suas equipes; admin não vê os dos outros", async () => {
    const equipesVistas = (u: string) =>
      como(db, u, async (tx) => new Set((await linhas<{ equipe_id: string }>(tx, `select distinct equipe_id from public.eventos_atividade`)).map((r) => r.equipe_id)));
    const pessoasVistas = (u: string) =>
      como(db, u, async (tx) => new Set((await linhas<{ pessoa_id: string }>(tx, `select distinct pessoa_id from public.eventos_atividade`)).map((r) => r.pessoa_id)));

    expect([...(await pessoasVistas(USER.giovana))]).toEqual([PESSOA.giovana]);
    expect((await equipesVistas(USER.igor)).has(EQUIPE.marketing)).toBe(true);
    expect((await pessoasVistas(USER.bia)).has(PESSOA.giovana)).toBe(false);
    expect((await pessoasVistas(USER.admin)).size).toBe(0);
    const bianca = await equipesVistas(USER.bianca);
    expect(bianca.has(EQUIPE.marketing) && bianca.has(EQUIPE.dados)).toBe(true);
  });

  it("ninguém escreve direto nos eventos", async () => {
    await expect(
      como(db, USER.bianca, (tx) => tx.query(`insert into public.eventos_atividade (acao) values ('falso')`)),
    ).rejects.toThrow(/permission denied/);
  });
});
