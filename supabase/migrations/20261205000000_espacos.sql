-- Fase 3: espaços das equipes — ferramentas montadas, avisos, metas e indicadores de entrega.

-- ---------------------------------------------------------------------
-- Ferramentas montadas em cada espaço. A ferramenta é registrada no código
-- (manifesto); aqui só se diz em quais espaços ela aparece.
-- ---------------------------------------------------------------------
create table public.espaco_ferramentas (
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  ferramenta text not null check (ferramenta ~ '^[a-z0-9-]{2,40}$'),
  ordem      int not null default 0,
  criado_por uuid references public.pessoas (id) on delete set null default public.minha_pessoa_id(),
  created_at timestamptz not null default now(),
  primary key (equipe_id, ferramenta)
);

-- Dados começa com a Planilha Mãe e o importador de CSV (no banco remoto a equipe já existe;
-- nos testes o seed repete isto depois de criar as equipes).
insert into public.espaco_ferramentas (equipe_id, ferramenta, ordem)
select id, f.ferramenta, f.ordem from public.equipes
cross join (values ('planilha-mae', 0), ('importador-csv', 1)) as f (ferramenta, ordem)
where slug = 'dados'
on conflict do nothing;

-- Nível que a pessoa logada tem numa ferramenta: o maior entre os espaços que a montam.
create or replace function public.nivel_ferramenta(p_ferramenta text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(public.meu_nivel(ef.equipe_id)), 0)
    from public.espaco_ferramentas ef where ef.ferramenta = p_ferramenta
$$;

-- ---------------------------------------------------------------------
-- Avisos da equipe (líder e acima escrevem; todos com acesso leem).
-- ---------------------------------------------------------------------
create table public.equipe_avisos (
  id         uuid primary key default gen_random_uuid(),
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  autor_id   uuid references public.pessoas (id) on delete set null,
  titulo     text not null check (length(trim(titulo)) between 1 and 160),
  texto      text not null default '' check (length(texto) <= 4000),
  fixado     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.equipe_avisos (equipe_id, fixado desc, created_at desc);

-- ---------------------------------------------------------------------
-- Metas da equipe (coordenação e acima definem), medidas pelos indicadores do Kanban.
-- ---------------------------------------------------------------------
create table public.equipe_metas (
  id         uuid primary key default gen_random_uuid(),
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  titulo     text not null check (length(trim(titulo)) between 1 and 160),
  indicador  text not null check (indicador in ('concluidas', 'criadas', 'no_prazo', 'taxa_conclusao', 'em_atraso', 'aprovadas')),
  alvo       numeric not null check (alvo >= 0),
  periodo    text not null default 'mes' check (periodo in ('semana', 'mes', 'trimestre', 'personalizado')),
  inicio     date,
  fim        date,
  ativa      boolean not null default true,
  criado_por uuid references public.pessoas (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (periodo <> 'personalizado' or (inicio is not null and fim is not null and fim >= inicio)),
  check (indicador not in ('no_prazo', 'taxa_conclusao') or alvo <= 100)
);
create index on public.equipe_metas (equipe_id, ativa);

create or replace function public.tg_autor_padrao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'equipe_avisos' then
    new.autor_id := coalesce(public.minha_pessoa_id(), new.autor_id);
  else
    new.criado_por := coalesce(public.minha_pessoa_id(), new.criado_por);
  end if;
  return new;
end $$;
create trigger autor before insert on public.equipe_avisos for each row execute function public.tg_autor_padrao();
create trigger autor before insert on public.equipe_metas for each row execute function public.tg_autor_padrao();
create trigger updated_at before update on public.equipe_avisos for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.equipe_metas for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.espaco_ferramentas
  for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.equipe_metas
  for each row execute function public.tg_auditoria();

-- Indicadores de entrega de uma equipe num período [p_inicio, p_fim] (datas, fuso de São Paulo).
-- Contam as tarefas do quadro da equipe (não as colaborativas de outras equipes).
create or replace function public.indicadores_equipe(p_equipe uuid, p_inicio date, p_fim date)
returns table (
  criadas              int,
  concluidas           int,
  concluidas_com_prazo int,
  concluidas_no_prazo  int,
  em_atraso            int,
  em_aberto            int,
  aprovadas            int
) language plpgsql stable security definer set search_path = public as $$
declare
  v_ini timestamptz := (p_inicio::timestamp at time zone 'America/Sao_Paulo');
  v_fim timestamptz := ((p_fim + 1)::timestamp at time zone 'America/Sao_Paulo');
begin
  if public.meu_nivel(p_equipe) < 1 then
    raise exception 'Sem acesso a esta equipe.' using errcode = '42501';
  end if;
  return query
  select
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe and t.created_at >= v_ini and t.created_at < v_fim)::int,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe and t.concluida_em >= v_ini and t.concluida_em < v_fim)::int,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe and t.concluida_em >= v_ini and t.concluida_em < v_fim
        and t.prazo is not null)::int,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe and t.concluida_em >= v_ini and t.concluida_em < v_fim
        and t.prazo is not null and (t.concluida_em at time zone 'America/Sao_Paulo')::date <= t.prazo)::int,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe and t.concluida_em is null
        and t.prazo < public.hoje_sp())::int,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe and t.concluida_em is null)::int,
    (select count(*) from public.aprovacoes a where a.equipe_id = p_equipe and a.status in ('aprovada', 'decidida')
        and a.decidido_em >= v_ini and a.decidido_em < v_fim)::int;
end $$;

-- Criadas e concluídas por semana (últimas N semanas), para o gráfico do espaço.
create or replace function public.serie_equipe(p_equipe uuid, p_semanas int default 8)
returns table (semana date, criadas int, concluidas int)
language sql stable security definer set search_path = public as $$
  with semanas as (
    select (date_trunc('week', public.hoje_sp()::timestamp) - make_interval(weeks => g))::date as semana
      from generate_series(0, least(greatest(p_semanas, 1), 52) - 1) g
  )
  select s.semana,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe
       and date_trunc('week', t.created_at at time zone 'America/Sao_Paulo')::date = s.semana)::int,
    (select count(*) from public.tarefas t where t.equipe_id = p_equipe
       and date_trunc('week', t.concluida_em at time zone 'America/Sao_Paulo')::date = s.semana)::int
  from semanas s
  where public.meu_nivel(p_equipe) >= 1
  order by s.semana
$$;

revoke execute on function public.indicadores_equipe(uuid, date, date) from public, anon;
revoke execute on function public.serie_equipe(uuid, int) from public, anon;
grant execute on function public.indicadores_equipe(uuid, date, date) to authenticated;
grant execute on function public.serie_equipe(uuid, int) to authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.espaco_ferramentas enable row level security;
alter table public.equipe_avisos enable row level security;
alter table public.equipe_metas enable row level security;

create policy ferramentas_select on public.espaco_ferramentas for select to authenticated
  using (public.meu_nivel(equipe_id) >= 1);
create policy ferramentas_insert on public.espaco_ferramentas for insert to authenticated
  with check (public.pode_conceder(equipe_id));
create policy ferramentas_update on public.espaco_ferramentas for update to authenticated
  using (public.pode_conceder(equipe_id)) with check (public.pode_conceder(equipe_id));
create policy ferramentas_delete on public.espaco_ferramentas for delete to authenticated
  using (public.pode_conceder(equipe_id));

create policy avisos_select on public.equipe_avisos for select to authenticated
  using (public.meu_nivel(equipe_id) >= 1);
create policy avisos_insert on public.equipe_avisos for insert to authenticated
  with check (public.meu_nivel(equipe_id) >= 3);
create policy avisos_update on public.equipe_avisos for update to authenticated
  using (public.meu_nivel(equipe_id) >= 3) with check (public.meu_nivel(equipe_id) >= 3);
create policy avisos_delete on public.equipe_avisos for delete to authenticated
  using (public.meu_nivel(equipe_id) >= 3);

create policy metas_select on public.equipe_metas for select to authenticated
  using (public.meu_nivel(equipe_id) >= 1);
create policy metas_insert on public.equipe_metas for insert to authenticated
  with check (public.pode_conceder(equipe_id));
create policy metas_update on public.equipe_metas for update to authenticated
  using (public.pode_conceder(equipe_id)) with check (public.pode_conceder(equipe_id));
create policy metas_delete on public.equipe_metas for delete to authenticated
  using (public.pode_conceder(equipe_id));
