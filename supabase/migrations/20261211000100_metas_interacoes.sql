-- Metas individuais (por mês) e métricas de editais manuais e interações no acompanhamento.

-- ---------------------------------------------------------------------
-- Metas por pessoa. Uma meta vale a partir do mês de `vigente_desde` até
-- ser substituída por outra mais recente do mesmo indicador.
-- ---------------------------------------------------------------------
create table public.metas_pessoa (
  id            uuid primary key default gen_random_uuid(),
  pessoa_id     uuid not null references public.pessoas (id) on delete cascade,
  indicador     text not null check (indicador in ('editais_manuais')),
  alvo          int not null check (alvo >= 0),
  vigente_desde date not null check (extract(day from vigente_desde) = 1),
  criado_por    uuid references public.pessoas (id) on delete set null default public.minha_pessoa_id(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (pessoa_id, indicador, vigente_desde)
);
create trigger updated_at before update on public.metas_pessoa for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.metas_pessoa
  for each row execute function public.tg_auditoria();

alter table public.metas_pessoa enable row level security;

-- Vê quem acompanha a pessoa (ela mesma, direção/PM, coordenador da equipe) ou quem a gere.
create policy metas_pessoa_select on public.metas_pessoa for select to authenticated
  using (public.acompanha(pessoa_id) or public.pode_gerir_pessoa(pessoa_id));
-- Define quem gere a pessoa; ninguém define a própria meta, salvo acesso total.
create policy metas_pessoa_insert on public.metas_pessoa for insert to authenticated
  with check (public.pode_gerir_pessoa(pessoa_id)
    and (pessoa_id is distinct from public.minha_pessoa_id() or public.acesso_total()));
create policy metas_pessoa_update on public.metas_pessoa for update to authenticated
  using (public.pode_gerir_pessoa(pessoa_id)
    and (pessoa_id is distinct from public.minha_pessoa_id() or public.acesso_total()))
  with check (public.pode_gerir_pessoa(pessoa_id)
    and (pessoa_id is distinct from public.minha_pessoa_id() or public.acesso_total()));
create policy metas_pessoa_delete on public.metas_pessoa for delete to authenticated
  using (public.pode_gerir_pessoa(pessoa_id)
    and (pessoa_id is distinct from public.minha_pessoa_id() or public.acesso_total()));

-- ---------------------------------------------------------------------
-- Métricas por pessoa: + editais manuais e interações.
--  editais_manuais: editais criados pela pessoa fora de importação.
--  interacoes: eventos de tarefa + ações registradas na auditoria
--              (editais, cadastros, listas...), sem contar linhas de importação.
-- ---------------------------------------------------------------------
create index if not exists audit_log_ator_idx on public.audit_log (ator_id, created_at);
create index if not exists editais_created_by_idx on public.editais (created_by, created_at);

drop function if exists public.metricas_pessoas(timestamptz, timestamptz, uuid[]);
create function public.metricas_pessoas(
  p_inicio  timestamptz,
  p_fim     timestamptz,
  p_pessoas uuid[] default null
) returns table (
  pessoa_id        uuid,
  incluidas        int,
  atribuidas       int,
  concluidas       int,
  enviadas         int,
  em_atraso        int,
  ultima_atividade timestamptz,
  editais_manuais  int,
  interacoes       int
) language sql stable security definer set search_path = public as $$
  with alvo as (
    select p.id from public.pessoas p
     where p.situacao <> 'desligado'
       and (p_pessoas is null or p.id = any (p_pessoas))
       and public.acompanha(p.id)
  ),
  ev as (
    select e.* from public.eventos_atividade e
     where e.created_at >= p_inicio and e.created_at < p_fim
  )
  select a.id,
    (select count(*) from ev where ev.acao = 'tarefa_criada' and ev.pessoa_id = a.id)::int,
    (select count(*) from ev where ev.acao = 'tarefa_atribuida' and ev.dados ->> 'responsavel_id' = a.id::text)::int,
    (select count(*) from ev left join public.tarefas t on t.id = ev.tarefa_id
      where ev.acao = 'tarefa_concluida' and coalesce(t.responsavel_id, ev.pessoa_id) = a.id)::int,
    (select count(*) from ev where ev.acao = 'aprovacao_solicitada' and ev.pessoa_id = a.id)::int,
    (select count(*) from public.tarefas t
      where t.responsavel_id = a.id and t.prazo < public.hoje_sp() and t.concluida_em is null)::int,
    greatest(
      (select max(e2.created_at) from public.eventos_atividade e2 where e2.pessoa_id = a.id),
      (select max(l2.created_at) from public.audit_log l2 where l2.ator_id = a.id)
    ),
    (select count(*) from public.editais ed
      where ed.created_by = a.id and ed.import_batch_id is null
        and ed.created_at >= p_inicio and ed.created_at < p_fim)::int,
    ((select count(*) from ev where ev.pessoa_id = a.id)
     + (select count(*) from public.audit_log l
         where l.ator_id = a.id and l.created_at >= p_inicio and l.created_at < p_fim
           and not (l.entidade = 'editais' and l.acao = 'insert'
                    and l.dados -> 'depois' ->> 'import_batch_id' is not null)))::int
  from alvo a
$$;
revoke execute on function public.metricas_pessoas(timestamptz, timestamptz, uuid[]) from public, anon;
grant execute on function public.metricas_pessoas(timestamptz, timestamptz, uuid[]) to authenticated;
