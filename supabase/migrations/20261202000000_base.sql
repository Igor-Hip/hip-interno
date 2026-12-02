-- =====================================================================
-- Fase 0 — Base: pessoas, papéis, equipes, hierarquia, níveis de acesso,
-- solicitações de acesso e auditoria. Toda permissão é aplicada por RLS.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.cargo as enum ('admin', 'diretor', 'pm', 'coordenador', 'lider', 'membro');
create type public.nivel_acesso as enum ('sem_acesso', 'leitor', 'operador');
create type public.situacao_pessoa as enum ('ativo', 'ausente', 'desligado');
create type public.status_solicitacao as enum ('pendente', 'aprovada', 'recusada');
create type public.tipo_hierarquia as enum ('lider_direto', 'coordenador');

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

-- Uma pessoa existe mesmo sem login (o seed carrega o organograma sem senhas).
-- O vínculo com o Supabase Auth acontece quando uma solicitação é aprovada.
create table public.pessoas (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid unique references auth.users (id) on delete set null,
  nome          text not null check (length(trim(nome)) > 0),
  usuario       text unique check (usuario ~ '^[a-z0-9._-]{3,40}$'),
  cargo         public.cargo not null default 'membro',
  situacao      public.situacao_pessoa not null default 'ativo',
  foto_url      text,
  email_contato text,
  telefone      text,
  data_entrada  date,
  funcoes       text,
  areas_atuacao text[] not null default '{}',
  cor           text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.equipes (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]+$'),
  nome       text not null check (length(trim(nome)) > 0),
  descricao  text,
  cor        text not null default '#1F4E9C',
  lider_id   uuid references public.pessoas (id) on delete set null,
  ativa      boolean not null default true,
  ordem      int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.equipe_membros (
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  pessoa_id  uuid not null references public.pessoas (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (equipe_id, pessoa_id)
);
create index on public.equipe_membros (pessoa_id);

create table public.equipe_coordenadores (
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  pessoa_id  uuid not null references public.pessoas (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (equipe_id, pessoa_id)
);
create index on public.equipe_coordenadores (pessoa_id);

-- Nível explícito de cada pessoa em cada equipe. Ausência de linha = sem acesso.
create table public.acessos_equipe (
  pessoa_id     uuid not null references public.pessoas (id) on delete cascade,
  equipe_id     uuid not null references public.equipes (id) on delete cascade,
  nivel         public.nivel_acesso not null,
  concedido_por uuid references public.pessoas (id) on delete set null,
  updated_at    timestamptz not null default now(),
  primary key (pessoa_id, equipe_id)
);
create index on public.acessos_equipe (equipe_id);

-- Quem responde a quem. Uma linha por (pessoa, tipo).
create table public.hierarquia (
  pessoa_id   uuid not null references public.pessoas (id) on delete cascade,
  tipo        public.tipo_hierarquia not null,
  superior_id uuid not null references public.pessoas (id) on delete cascade,
  updated_at  timestamptz not null default now(),
  primary key (pessoa_id, tipo),
  check (pessoa_id <> superior_id)
);
create index on public.hierarquia (superior_id);

-- Criada automaticamente quando alguém usa "Solicitar acesso" no login.
create table public.solicitacoes_acesso (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null unique references auth.users (id) on delete cascade,
  nome               text not null,
  usuario            text not null,
  mensagem           text,
  status             public.status_solicitacao not null default 'pendente',
  pessoa_id          uuid references public.pessoas (id) on delete set null,
  decidido_por       uuid references public.pessoas (id) on delete set null,
  decidido_em        timestamptz,
  motivo             text,
  created_at         timestamptz not null default now()
);
create index on public.solicitacoes_acesso (status);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  ator_id     uuid references public.pessoas (id) on delete set null,
  ator_user   uuid,
  acao        text not null,
  entidade    text not null,
  entidade_id text,
  dados       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index on public.audit_log (entidade, entidade_id);
create index on public.audit_log (created_at desc);

-- ---------------------------------------------------------------------
-- Funções auxiliares de autorização (SECURITY DEFINER evita recursão de RLS)
-- ---------------------------------------------------------------------

create or replace function public.minha_pessoa_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.pessoas
  where user_id = auth.uid() and situacao <> 'desligado'
$$;

create or replace function public.meu_cargo()
returns public.cargo language sql stable security definer set search_path = public as $$
  select cargo from public.pessoas
  where user_id = auth.uid() and situacao <> 'desligado'
$$;

create or replace function public.usuario_ativo()
returns boolean language sql stable security definer set search_path = public as $$
  select public.minha_pessoa_id() is not null
$$;

-- Admin técnico, direção e PM: acesso total às equipes e à administração.
create or replace function public.acesso_total()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('admin', 'diretor', 'pm'), false)
$$;

-- Liderança = direção, PM e coordenação (admin técnico NÃO entra).
create or replace function public.eh_lideranca()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('diretor', 'pm', 'coordenador'), false)
$$;

create or replace function public.coordena(p_equipe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.equipe_coordenadores
    where equipe_id = p_equipe and pessoa_id = public.minha_pessoa_id()
  )
$$;

-- Quem pode conceder/alterar acessos e membros numa equipe.
create or replace function public.pode_conceder(p_equipe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.acesso_total() or public.coordena(p_equipe)
$$;

create or replace function public.pode_conceder_algum()
returns boolean language sql stable security definer set search_path = public as $$
  select public.acesso_total() or exists (
    select 1 from public.equipe_coordenadores where pessoa_id = public.minha_pessoa_id()
  )
$$;

-- Pode editar papel/equipe/situação de uma pessoa: acesso total, ou coordenador
-- de uma equipe da pessoa, ou coordenador e a pessoa ainda não está em equipe.
create or replace function public.pode_gerir_pessoa(p_pessoa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.acesso_total() or (
    exists (select 1 from public.equipe_coordenadores where pessoa_id = public.minha_pessoa_id())
    and (
      exists (
        select 1 from public.equipe_membros m
        join public.equipe_coordenadores c on c.equipe_id = m.equipe_id
        where m.pessoa_id = p_pessoa and c.pessoa_id = public.minha_pessoa_id()
      )
      or not exists (select 1 from public.equipe_membros where pessoa_id = p_pessoa)
    )
  )
$$;

-- Nível efetivo de uma pessoa numa equipe, como número:
--   0 sem acesso · 1 leitor · 2 operador · 3 gestão (personaliza quadro, listas, desfaz lotes)
create or replace function public.nivel_rank(p_pessoa uuid, p_equipe uuid)
returns int language sql stable security definer set search_path = public as $$
  select case
    when p.id is null or p.situacao = 'desligado' then 0
    when p.cargo in ('admin', 'diretor', 'pm') then 3
    when exists (select 1 from public.equipe_coordenadores c
                 where c.equipe_id = p_equipe and c.pessoa_id = p.id) then 3
    when p.cargo <> 'membro' and exists (select 1 from public.equipes e
                 where e.id = p_equipe and e.lider_id = p.id) then 3
    else coalesce((
      select case a.nivel when 'operador' then 2 when 'leitor' then 1 else 0 end
      from public.acessos_equipe a
      where a.pessoa_id = p.id and a.equipe_id = p_equipe
    ), 0)
  end
  from (select 1) _
  left join public.pessoas p on p.id = p_pessoa
$$;

create or replace function public.meu_nivel(p_equipe uuid)
returns int language sql stable security definer set search_path = public as $$
  select public.nivel_rank(public.minha_pessoa_id(), p_equipe)
$$;

-- Níveis da pessoa logada em todas as equipes (usado pelo menu).
create or replace function public.meus_niveis()
returns table (equipe_id uuid, nivel int)
language sql stable security definer set search_path = public as $$
  select e.id, public.nivel_rank(public.minha_pessoa_id(), e.id)
  from public.equipes e
  where public.usuario_ativo()
$$;

-- Quem pode ver métricas e atividade de uma pessoa: ela mesma, direção, PM e
-- coordenadores das equipes dela.
create or replace function public.acompanha(p_pessoa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_pessoa = public.minha_pessoa_id()
    or coalesce(public.meu_cargo() in ('diretor', 'pm'), false)
    or (public.meu_cargo() = 'coordenador' and exists (
      select 1 from public.equipe_membros m
      join public.equipe_coordenadores c on c.equipe_id = m.equipe_id
      where m.pessoa_id = p_pessoa and c.pessoa_id = public.minha_pessoa_id()
    ))
$$;

-- ---------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------

create or replace function public.registrar_auditoria(
  p_acao text, p_entidade text, p_entidade_id text, p_dados jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (ator_id, ator_user, acao, entidade, entidade_id, dados)
  values (public.minha_pessoa_id(), auth.uid(), p_acao, p_entidade, p_entidade_id, coalesce(p_dados, '{}'::jsonb))
$$;
revoke execute on function public.registrar_auditoria(text, text, text, jsonb) from public;

create or replace function public.tg_auditoria()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_id text;
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  v_id := coalesce(v_row ->> 'id', concat_ws(':', v_row ->> 'pessoa_id', v_row ->> 'equipe_id', v_row ->> 'tipo'));
  perform public.registrar_auditoria(
    lower(tg_op), tg_table_name, v_id,
    jsonb_build_object(
      'antes', case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
      'depois', case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
    )
  );
  return null;
end $$;

create trigger auditoria after insert or update or delete on public.pessoas
  for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.equipes
  for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.equipe_membros
  for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.equipe_coordenadores
  for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.acessos_equipe
  for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.hierarquia
  for each row execute function public.tg_auditoria();

-- ---------------------------------------------------------------------
-- Gatilhos de integridade
-- ---------------------------------------------------------------------

create or replace function public.tg_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger updated_at before update on public.pessoas for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.equipes for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.acessos_equipe for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.hierarquia for each row execute function public.tg_updated_at();

-- A própria pessoa edita foto, contatos e funções. Papel, situação, login e nome
-- só quem pode gerir a pessoa. Cargos de liderança só quem tem acesso total.
-- Chamadas sem usuário (seed, service role, SQL editor) passam direto.
create or replace function public.tg_pessoas_protecao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and (
       new.cargo is distinct from old.cargo
    or new.situacao is distinct from old.situacao
    or new.user_id is distinct from old.user_id
    or new.usuario is distinct from old.usuario
    or new.nome is distinct from old.nome
    or new.data_entrada is distinct from old.data_entrada
  ) and not public.pode_gerir_pessoa(old.id) then
    raise exception 'Sem permissão para alterar papel, situação ou login desta pessoa.'
      using errcode = '42501';
  end if;

  if (tg_op = 'INSERT' or new.cargo is distinct from old.cargo)
     and new.cargo in ('admin', 'diretor', 'pm', 'coordenador')
     and not public.acesso_total() then
    raise exception 'Só direção, PM ou admin podem atribuir o cargo %.', new.cargo
      using errcode = '42501';
  end if;

  return new;
end $$;

create trigger protecao before insert or update on public.pessoas
  for each row execute function public.tg_pessoas_protecao();

create or replace function public.tg_acesso_concedido_por()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.concedido_por := coalesce(public.minha_pessoa_id(), new.concedido_por);
  return new;
end $$;

create trigger concedido_por before insert or update on public.acessos_equipe
  for each row execute function public.tg_acesso_concedido_por();

-- "Solicitar acesso": cada cadastro novo no Auth vira uma solicitação pendente.
-- Usuários criados por script (app_metadata.origem = 'script') não geram solicitação.
create or replace function public.tg_nova_solicitacao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'origem', '') = 'script' then
    return new;
  end if;
  insert into public.solicitacoes_acesso (user_id, nome, usuario, mensagem)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)),
    lower(coalesce(nullif(trim(new.raw_user_meta_data ->> 'usuario'), ''), split_part(new.email, '@', 1))),
    nullif(trim(new.raw_user_meta_data ->> 'mensagem'), '')
  );
  return new;
end $$;

create trigger nova_solicitacao after insert on auth.users
  for each row execute function public.tg_nova_solicitacao();

-- ---------------------------------------------------------------------
-- RPCs de aprovação
-- ---------------------------------------------------------------------

-- Aprova uma solicitação. Vincula a uma pessoa existente (p_pessoa_id) ou cria
-- uma nova. Padrão: operador na equipe escolhida, sem acesso nas demais.
create or replace function public.aprovar_solicitacao(
  p_solicitacao uuid,
  p_cargo       public.cargo default 'membro',
  p_equipe_id   uuid default null,
  p_nivel       public.nivel_acesso default 'operador',
  p_pessoa_id   uuid default null,
  p_nome        text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  s public.solicitacoes_acesso;
  v_pessoa uuid;
begin
  select * into s from public.solicitacoes_acesso where id = p_solicitacao for update;
  if not found then
    raise exception 'Solicitação não encontrada.' using errcode = 'P0002';
  end if;
  if s.status <> 'pendente' then
    raise exception 'Esta solicitação já foi decidida.' using errcode = '22023';
  end if;

  if p_equipe_id is not null then
    if not public.pode_conceder(p_equipe_id) then
      raise exception 'Você não pode conceder acesso a esta equipe.' using errcode = '42501';
    end if;
  elsif not public.acesso_total() then
    raise exception 'Escolha uma equipe que você coordena.' using errcode = '42501';
  end if;

  if p_cargo in ('admin', 'diretor', 'pm', 'coordenador') and not public.acesso_total() then
    raise exception 'Só direção, PM ou admin podem atribuir o cargo %.', p_cargo using errcode = '42501';
  end if;

  if p_pessoa_id is not null then
    if not public.pode_gerir_pessoa(p_pessoa_id) then
      raise exception 'Você não pode gerir esta pessoa.' using errcode = '42501';
    end if;
    update public.pessoas
       set user_id = s.user_id, usuario = s.usuario, cargo = p_cargo, situacao = 'ativo',
           nome = coalesce(nullif(trim(p_nome), ''), nome)
     where id = p_pessoa_id and user_id is null
    returning id into v_pessoa;
    if v_pessoa is null then
      raise exception 'Esta pessoa já tem login vinculado.' using errcode = '23505';
    end if;
  else
    insert into public.pessoas (user_id, nome, usuario, cargo, data_entrada)
    values (s.user_id, coalesce(nullif(trim(p_nome), ''), s.nome), s.usuario, p_cargo, current_date)
    returning id into v_pessoa;
  end if;

  if p_equipe_id is not null then
    insert into public.equipe_membros (equipe_id, pessoa_id) values (p_equipe_id, v_pessoa)
      on conflict do nothing;
    insert into public.acessos_equipe (pessoa_id, equipe_id, nivel) values (v_pessoa, p_equipe_id, p_nivel)
      on conflict (pessoa_id, equipe_id) do update set nivel = excluded.nivel;
  end if;

  update public.solicitacoes_acesso
     set status = 'aprovada', pessoa_id = v_pessoa, decidido_por = public.minha_pessoa_id(), decidido_em = now()
   where id = s.id;

  perform public.registrar_auditoria('aprovar_solicitacao', 'solicitacoes_acesso', s.id::text,
    jsonb_build_object('pessoa_id', v_pessoa, 'cargo', p_cargo, 'equipe_id', p_equipe_id, 'nivel', p_nivel));
  return v_pessoa;
end $$;

create or replace function public.recusar_solicitacao(p_solicitacao uuid, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.pode_conceder_algum() then
    raise exception 'Sem permissão para decidir solicitações.' using errcode = '42501';
  end if;
  update public.solicitacoes_acesso
     set status = 'recusada', motivo = nullif(trim(p_motivo), ''),
         decidido_por = public.minha_pessoa_id(), decidido_em = now()
   where id = p_solicitacao and status = 'pendente';
  if not found then
    raise exception 'Solicitação não encontrada ou já decidida.' using errcode = 'P0002';
  end if;
  perform public.registrar_auditoria('recusar_solicitacao', 'solicitacoes_acesso', p_solicitacao::text,
    jsonb_build_object('motivo', p_motivo));
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.pessoas enable row level security;
alter table public.equipes enable row level security;
alter table public.equipe_membros enable row level security;
alter table public.equipe_coordenadores enable row level security;
alter table public.acessos_equipe enable row level security;
alter table public.hierarquia enable row level security;
alter table public.solicitacoes_acesso enable row level security;
alter table public.audit_log enable row level security;

-- pessoas: dados básicos visíveis para todos os usuários ativos.
create policy pessoas_select on public.pessoas for select to authenticated
  using (public.usuario_ativo());
create policy pessoas_insert on public.pessoas for insert to authenticated
  with check (public.pode_conceder_algum());
create policy pessoas_update on public.pessoas for update to authenticated
  using (user_id = auth.uid() or public.pode_gerir_pessoa(id))
  with check (user_id = auth.uid() or public.pode_gerir_pessoa(id));
create policy pessoas_delete on public.pessoas for delete to authenticated
  using (public.acesso_total());

-- equipes
create policy equipes_select on public.equipes for select to authenticated
  using (public.usuario_ativo());
create policy equipes_insert on public.equipes for insert to authenticated
  with check (public.acesso_total());
create policy equipes_update on public.equipes for update to authenticated
  using (public.pode_conceder(id)) with check (public.pode_conceder(id));
create policy equipes_delete on public.equipes for delete to authenticated
  using (public.acesso_total());

-- membros
create policy membros_select on public.equipe_membros for select to authenticated
  using (public.usuario_ativo());
create policy membros_insert on public.equipe_membros for insert to authenticated
  with check (public.pode_conceder(equipe_id));
create policy membros_delete on public.equipe_membros for delete to authenticated
  using (public.pode_conceder(equipe_id));

-- coordenadores
create policy coord_select on public.equipe_coordenadores for select to authenticated
  using (public.usuario_ativo());
create policy coord_insert on public.equipe_coordenadores for insert to authenticated
  with check (public.acesso_total());
create policy coord_delete on public.equipe_coordenadores for delete to authenticated
  using (public.acesso_total());

-- acessos: a pessoa vê os próprios; quem concede vê e altera os da equipe.
create policy acessos_select on public.acessos_equipe for select to authenticated
  using (pessoa_id = public.minha_pessoa_id() or public.pode_conceder(equipe_id));
create policy acessos_insert on public.acessos_equipe for insert to authenticated
  with check (public.pode_conceder(equipe_id));
create policy acessos_update on public.acessos_equipe for update to authenticated
  using (public.pode_conceder(equipe_id)) with check (public.pode_conceder(equipe_id));
create policy acessos_delete on public.acessos_equipe for delete to authenticated
  using (public.pode_conceder(equipe_id));

-- hierarquia
create policy hierarquia_select on public.hierarquia for select to authenticated
  using (public.usuario_ativo());
create policy hierarquia_insert on public.hierarquia for insert to authenticated
  with check (public.pode_gerir_pessoa(pessoa_id));
create policy hierarquia_update on public.hierarquia for update to authenticated
  using (public.pode_gerir_pessoa(pessoa_id)) with check (public.pode_gerir_pessoa(pessoa_id));
create policy hierarquia_delete on public.hierarquia for delete to authenticated
  using (public.pode_gerir_pessoa(pessoa_id));

-- solicitações: o solicitante vê a sua; quem concede vê todas. Escrita só por RPC/gatilho.
create policy solicitacoes_select on public.solicitacoes_acesso for select to authenticated
  using (user_id = auth.uid() or public.pode_conceder_algum());

-- auditoria: leitura para admin, direção, PM e coordenação. Escrita só por funções.
create policy audit_select on public.audit_log for select to authenticated
  using (coalesce(public.meu_cargo() in ('admin', 'diretor', 'pm', 'coordenador'), false));
