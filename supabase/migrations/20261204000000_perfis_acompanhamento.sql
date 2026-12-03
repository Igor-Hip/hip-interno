-- Fase 2: métricas de perfil e Acompanhamento, fotos de perfil.
-- Definições (também no README):
--   incluídas  = tarefas criadas pela pessoa (evento tarefa_criada, autor = pessoa)
--   atribuídas = vezes em que uma tarefa passou a ter a pessoa como responsável
--   concluídas = tarefas que entraram numa coluna concluída e cujo responsável é a pessoa
--                (sem responsável, conta para quem concluiu)
--   em atraso  = agora: tarefas da pessoa com prazo antes de hoje e não concluídas
--   enviadas   = solicitações enviadas à esteira pela pessoa
-- Semana: segunda a domingo em America/Sao_Paulo.

create or replace function public.hoje_sp()
returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- Métricas por pessoa num período [p_inicio, p_fim). Só devolve quem a pessoa logada acompanha.
create or replace function public.metricas_pessoas(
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
  ultima_atividade timestamptz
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
    (select max(e2.created_at) from public.eventos_atividade e2 where e2.pessoa_id = a.id)
  from alvo a
$$;

-- Série semanal de tarefas incluídas (últimas N semanas, inclusive a atual).
create or replace function public.serie_semanal(p_pessoa uuid, p_semanas int default 8)
returns table (semana date, incluidas int, concluidas int)
language sql stable security definer set search_path = public as $$
  with semanas as (
    select (date_trunc('week', public.hoje_sp()::timestamp) - make_interval(weeks => g))::date as semana
      from generate_series(0, least(greatest(p_semanas, 1), 52) - 1) g
  )
  select s.semana,
    (select count(*) from public.eventos_atividade e
      where e.acao = 'tarefa_criada' and e.pessoa_id = p_pessoa
        and date_trunc('week', e.created_at at time zone 'America/Sao_Paulo')::date = s.semana)::int,
    (select count(*) from public.eventos_atividade e left join public.tarefas t on t.id = e.tarefa_id
      where e.acao = 'tarefa_concluida' and coalesce(t.responsavel_id, e.pessoa_id) = p_pessoa
        and date_trunc('week', e.created_at at time zone 'America/Sao_Paulo')::date = s.semana)::int
  from semanas s
  where public.acompanha(p_pessoa)
  order by s.semana
$$;

-- Esteira no período: pendentes agora e tempo médio até a decisão, nas equipes que a pessoa acompanha.
create or replace function public.resumo_esteira(p_inicio timestamptz, p_fim timestamptz, p_equipe uuid default null)
returns table (pendentes int, decididas int, horas_media numeric)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.aprovacoes a
      where a.status = 'pendente' and public.ve_metricas_equipe(a.equipe_id)
        and (p_equipe is null or a.equipe_id = p_equipe))::int,
    (select count(*) from public.aprovacoes a
      where a.decidido_em >= p_inicio and a.decidido_em < p_fim and public.ve_metricas_equipe(a.equipe_id)
        and (p_equipe is null or a.equipe_id = p_equipe))::int,
    (select round(avg(extract(epoch from a.decidido_em - a.created_at) / 3600)::numeric, 1) from public.aprovacoes a
      where a.decidido_em >= p_inicio and a.decidido_em < p_fim and public.ve_metricas_equipe(a.equipe_id)
        and (p_equipe is null or a.equipe_id = p_equipe))
$$;

-- Cada abertura do Acompanhamento fica no audit_log.
create or replace function public.registrar_acesso_acompanhamento(p_filtros jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_lideranca() then
    raise exception 'Acompanhamento é só para a liderança.' using errcode = '42501';
  end if;
  perform public.registrar_auditoria('acesso', 'acompanhamento', null, coalesce(p_filtros, '{}'::jsonb));
end $$;

revoke execute on function public.metricas_pessoas(timestamptz, timestamptz, uuid[]) from public, anon;
revoke execute on function public.serie_semanal(uuid, int) from public, anon;
revoke execute on function public.resumo_esteira(timestamptz, timestamptz, uuid) from public, anon;
revoke execute on function public.registrar_acesso_acompanhamento(jsonb) from public, anon;
grant execute on function public.metricas_pessoas(timestamptz, timestamptz, uuid[]) to authenticated;
grant execute on function public.serie_semanal(uuid, int) to authenticated;
grant execute on function public.resumo_esteira(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.registrar_acesso_acompanhamento(jsonb) to authenticated;

create index if not exists eventos_atividade_pessoa_idx on public.eventos_atividade (pessoa_id, created_at);
create index if not exists eventos_atividade_acao_idx on public.eventos_atividade (acao, created_at);
create index if not exists tarefas_responsavel_idx on public.tarefas (responsavel_id) where concluida_em is null;

-- Fotos de perfil: bucket público para leitura; cada pessoa grava na própria pasta <pessoa_id>/.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('fotos', 'fotos', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do nothing;
    execute $p$
      create policy fotos_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'fotos' and public.tarefa_do_anexo(name) is not null
        and (public.tarefa_do_anexo(name) = public.minha_pessoa_id() or public.pode_gerir_pessoa(public.tarefa_do_anexo(name))))
    $p$;
    execute $p$
      create policy fotos_delete on storage.objects for delete to authenticated
      using (bucket_id = 'fotos'
        and (public.tarefa_do_anexo(name) = public.minha_pessoa_id() or public.pode_gerir_pessoa(public.tarefa_do_anexo(name))))
    $p$;
  end if;
end $$;
