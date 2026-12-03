-- =====================================================================
-- Fase 1 — Kanban: quadros por equipe, tarefas, subtarefas, comentários,
-- esteira de aprovação, colaborações, notificações e eventos de atividade.
-- Portado de reference/kanban (Lovable) e ampliado conforme o prompt.
-- Níveis (public.meu_nivel): 1 leitor · 2 operador · 3 gestão.
-- =====================================================================

create type public.status_aprovacao as enum ('pendente', 'aprovada', 'reprovada', 'ajustes', 'decidida');
create type public.tipo_aprovacao as enum ('aprovacao', 'decisao');
create type public.urgencia as enum ('baixa', 'normal', 'alta', 'urgente');
create type public.status_colaboracao as enum ('pendente', 'aceita', 'recusada');

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table public.kanban_config (
  equipe_id       uuid primary key references public.equipes (id) on delete cascade,
  -- ao aprovar/decidir, mover o cartão para a primeira coluna "concluída"
  mover_aprovadas boolean not null default false,
  updated_at      timestamptz not null default now()
);

create table public.kanban_colunas (
  id         uuid primary key default gen_random_uuid(),
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  nome       text not null check (length(trim(nome)) > 0),
  cor        text not null default '#94A3B8',
  posicao    int not null default 0,
  limite_wip int check (limite_wip is null or limite_wip > 0),
  concluida  boolean not null default false
);
create index on public.kanban_colunas (equipe_id, posicao);

create table public.kanban_prioridades (
  id        uuid primary key default gen_random_uuid(),
  equipe_id uuid not null references public.equipes (id) on delete cascade,
  nome      text not null check (length(trim(nome)) > 0),
  cor       text not null default '#F59E0B',
  posicao   int not null default 0
);
create index on public.kanban_prioridades (equipe_id, posicao);

create table public.tarefas (
  id                 uuid primary key default gen_random_uuid(),
  equipe_id          uuid not null references public.equipes (id) on delete cascade,
  coluna_id          uuid references public.kanban_colunas (id) on delete set null,
  titulo             text not null check (length(trim(titulo)) > 0),
  descricao          text not null default '',
  prioridade_id      uuid references public.kanban_prioridades (id) on delete set null,
  responsavel_id     uuid references public.pessoas (id) on delete set null,
  prazo              date,
  etiquetas          text[] not null default '{}',
  posicao            double precision not null default 0,
  situacao_aprovacao text not null default 'nenhuma'
    check (situacao_aprovacao in ('nenhuma', 'pendente', 'aprovada', 'reprovada', 'ajustes', 'decidida')),
  equipe_colab_id    uuid references public.equipes (id) on delete set null,
  criado_por         uuid references public.pessoas (id) on delete set null,
  concluida_em       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index on public.tarefas (equipe_id);
create index on public.tarefas (equipe_colab_id) where equipe_colab_id is not null;
create index on public.tarefas (responsavel_id);
create index on public.tarefas (criado_por, created_at);

create table public.subtarefas (
  id             uuid primary key default gen_random_uuid(),
  tarefa_id      uuid not null references public.tarefas (id) on delete cascade,
  titulo         text not null check (length(trim(titulo)) > 0),
  feita          boolean not null default false,
  responsavel_id uuid references public.pessoas (id) on delete set null,
  prioridade_id  uuid references public.kanban_prioridades (id) on delete set null,
  posicao        int not null default 0,
  created_at     timestamptz not null default now()
);
create index on public.subtarefas (tarefa_id, posicao);

create table public.tarefa_comentarios (
  id         uuid primary key default gen_random_uuid(),
  tarefa_id  uuid not null references public.tarefas (id) on delete cascade,
  autor_id   uuid references public.pessoas (id) on delete set null,
  texto      text not null check (length(trim(texto)) > 0 and length(texto) <= 4000),
  created_at timestamptz not null default now()
);
create index on public.tarefa_comentarios (tarefa_id, created_at);

create table public.aprovacoes (
  id              uuid primary key default gen_random_uuid(),
  tarefa_id       uuid not null references public.tarefas (id) on delete cascade,
  -- retrato da tarefa no envio: quem vê a esteira nem sempre tem acesso à equipe
  tarefa_titulo   text not null default '',
  equipe_id       uuid references public.equipes (id) on delete set null,
  solicitado_por  uuid references public.pessoas (id) on delete set null,
  tipo           public.tipo_aprovacao not null default 'aprovacao',
  contexto        text not null check (length(trim(contexto)) >= 3 and length(contexto) <= 4000),
  opcoes          text[] not null default '{}',
  urgencia        public.urgencia not null default 'normal',
  prazo_desejado  date,
  anexos          jsonb not null default '[]'::jsonb,
  status          public.status_aprovacao not null default 'pendente',
  opcao_escolhida text,
  parecer         text,
  decidido_por    uuid references public.pessoas (id) on delete set null,
  decidido_em     timestamptz,
  created_at      timestamptz not null default now()
);
create index on public.aprovacoes (status, created_at);
create index on public.aprovacoes (solicitado_por);
-- No máximo uma solicitação pendente por tarefa.
create unique index aprovacoes_uma_pendente on public.aprovacoes (tarefa_id) where status = 'pendente';

create table public.colaboracoes (
  id                uuid primary key default gen_random_uuid(),
  tarefa_id         uuid not null references public.tarefas (id) on delete cascade,
  equipe_origem_id  uuid not null references public.equipes (id) on delete cascade,
  equipe_destino_id uuid not null references public.equipes (id) on delete cascade,
  -- retrato: a equipe convidada ainda não enxerga a tarefa antes de aceitar
  tarefa_titulo     text not null default '',
  solicitado_por    uuid references public.pessoas (id) on delete set null,
  mensagem          text not null default '' check (length(mensagem) <= 1000),
  status            public.status_colaboracao not null default 'pendente',
  decidido_por      uuid references public.pessoas (id) on delete set null,
  decidido_em       timestamptz,
  created_at        timestamptz not null default now(),
  check (equipe_origem_id <> equipe_destino_id)
);
create unique index colaboracoes_uma_pendente on public.colaboracoes (tarefa_id, equipe_destino_id) where status = 'pendente';

create table public.notificacoes (
  id         uuid primary key default gen_random_uuid(),
  pessoa_id  uuid not null references public.pessoas (id) on delete cascade,
  titulo     text not null,
  corpo      text not null default '',
  link       text,
  lida       boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.notificacoes (pessoa_id, lida, created_at desc);

-- Fonte única de Analytics, perfis e Acompanhamento. Sem FK em tarefa_id:
-- o histórico sobrevive à exclusão da tarefa.
create table public.eventos_atividade (
  id         bigint generated always as identity primary key,
  pessoa_id  uuid references public.pessoas (id) on delete set null,
  equipe_id  uuid references public.equipes (id) on delete set null,
  tarefa_id  uuid,
  acao       text not null,
  dados      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.eventos_atividade (pessoa_id, created_at);
create index on public.eventos_atividade (equipe_id, created_at);
create index on public.eventos_atividade (acao, created_at);

-- ---------------------------------------------------------------------
-- Funções de autorização
-- ---------------------------------------------------------------------

-- Nível da pessoa logada numa tarefa: o maior entre a equipe dona e a convidada.
create or replace function public.nivel_tarefa(p_tarefa uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((
    select greatest(
      public.meu_nivel(t.equipe_id),
      case when t.equipe_colab_id is not null then public.meu_nivel(t.equipe_colab_id) else 0 end
    )
    from public.tarefas t where t.id = p_tarefa
  ), 0)
$$;

-- Decidem na esteira: direção e PM.
create or replace function public.decide_esteira()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('diretor', 'pm'), false)
$$;

-- Veem a esteira inteira: direção, PM e coordenação.
create or replace function public.ve_esteira()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('diretor', 'pm', 'coordenador'), false)
$$;

-- Métricas por equipe (Analytics/Acompanhamento): direção e PM tudo,
-- coordenador as equipes que coordena. Admin técnico não.
create or replace function public.ve_metricas_equipe(p_equipe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('diretor', 'pm'), false)
    or (public.meu_cargo() = 'coordenador' and public.coordena(p_equipe))
$$;

-- ---------------------------------------------------------------------
-- Auxiliares de eventos e notificações (só chamadas por gatilhos/RPCs)
-- ---------------------------------------------------------------------

create or replace function public.registrar_evento(p_acao text, p_equipe uuid, p_tarefa uuid, p_dados jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.eventos_atividade (pessoa_id, equipe_id, tarefa_id, acao, dados)
  values (public.minha_pessoa_id(), p_equipe, p_tarefa, p_acao, coalesce(p_dados, '{}'::jsonb))
$$;

-- Não notifica a própria pessoa que causou o evento.
create or replace function public.notificar(p_pessoa uuid, p_titulo text, p_corpo text, p_link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notificacoes (pessoa_id, titulo, corpo, link)
  select p_pessoa, p_titulo, coalesce(p_corpo, ''), p_link
  where p_pessoa is not null and p_pessoa is distinct from public.minha_pessoa_id()
$$;

revoke execute on function public.registrar_evento(text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.notificar(uuid, text, text, text) from public, anon, authenticated;

-- Marca "atualização feita pelo sistema" na transação, para o gatilho de
-- proteção liberar campos que o cliente não pode mexer.
create or replace function public.modo_sistema(p_ligado boolean)
returns void language sql as $$
  select set_config('hip.sistema', case when p_ligado then '1' else '' end, true)
$$;
revoke execute on function public.modo_sistema(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Quadro padrão de cada equipe
-- ---------------------------------------------------------------------

create or replace function public.criar_quadro_padrao(p_equipe uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.kanban_config (equipe_id) values (p_equipe) on conflict do nothing;
  if not exists (select 1 from public.kanban_colunas where equipe_id = p_equipe) then
    insert into public.kanban_colunas (equipe_id, nome, cor, posicao, concluida) values
      (p_equipe, 'A fazer',      '#94A3B8', 0, false),
      (p_equipe, 'Em andamento', '#29B6D8', 1, false),
      (p_equipe, 'Revisão',      '#F59E0B', 2, false),
      (p_equipe, 'Concluído',    '#22C55E', 3, true);
  end if;
  if not exists (select 1 from public.kanban_prioridades where equipe_id = p_equipe) then
    insert into public.kanban_prioridades (equipe_id, nome, cor, posicao) values
      (p_equipe, 'Baixa',   '#94A3B8', 0),
      (p_equipe, 'Média',   '#29B6D8', 1),
      (p_equipe, 'Alta',    '#F59E0B', 2),
      (p_equipe, 'Urgente', '#EF4444', 3);
  end if;
end $$;
revoke execute on function public.criar_quadro_padrao(uuid) from public, anon, authenticated;

create or replace function public.tg_equipe_quadro()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.criar_quadro_padrao(new.id);
  return new;
end $$;
create trigger quadro_padrao after insert on public.equipes
  for each row execute function public.tg_equipe_quadro();

select public.criar_quadro_padrao(id) from public.equipes;

-- Excluir coluna não "some" com as tarefas: elas vão para outra coluna.
create or replace function public.tg_coluna_excluir()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_destino uuid;
begin
  select id into v_destino from public.kanban_colunas
   where equipe_id = old.equipe_id and id <> old.id
   order by concluida, posicao limit 1;
  if v_destino is null and exists (select 1 from public.equipes where id = old.equipe_id) then
    raise exception 'O quadro precisa de pelo menos uma coluna.' using errcode = '23514';
  end if;
  update public.tarefas set coluna_id = v_destino where coluna_id = old.id;
  return old;
end $$;
create trigger mover_tarefas before delete on public.kanban_colunas
  for each row execute function public.tg_coluna_excluir();

-- ---------------------------------------------------------------------
-- Tarefas: proteção, conclusão e eventos
-- ---------------------------------------------------------------------

create or replace function public.tg_tarefas_antes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sistema boolean := coalesce(current_setting('hip.sistema', true), '') = '1';
  v_concluida boolean;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.criado_por := public.minha_pessoa_id();
      new.situacao_aprovacao := 'nenhuma';
      new.equipe_colab_id := null;
    end if;
  elsif auth.uid() is not null and not v_sistema and (
       new.equipe_id is distinct from old.equipe_id
    or new.equipe_colab_id is distinct from old.equipe_colab_id
    or new.situacao_aprovacao is distinct from old.situacao_aprovacao
    or new.criado_por is distinct from old.criado_por
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Estes campos da tarefa só mudam pela esteira ou pelas colaborações.' using errcode = '42501';
  end if;

  if new.coluna_id is not null and not exists (
    select 1 from public.kanban_colunas where id = new.coluna_id and equipe_id = new.equipe_id
  ) then
    raise exception 'A coluna não pertence ao quadro desta equipe.' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' or new.coluna_id is distinct from old.coluna_id then
    select concluida into v_concluida from public.kanban_colunas where id = new.coluna_id;
    if coalesce(v_concluida, false) then
      new.concluida_em := case when tg_op = 'UPDATE' then coalesce(old.concluida_em, now()) else now() end;
    else
      new.concluida_em := null;
    end if;
  elsif tg_op = 'UPDATE' and not v_sistema then
    new.concluida_em := old.concluida_em;
  end if;

  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

create trigger antes before insert or update on public.tarefas
  for each row execute function public.tg_tarefas_antes();

create or replace function public.tg_tarefas_eventos()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.registrar_evento('tarefa_criada', new.equipe_id, new.id, jsonb_build_object('titulo', new.titulo));
    if new.responsavel_id is not null then
      perform public.registrar_evento('tarefa_atribuida', new.equipe_id, new.id, jsonb_build_object('responsavel_id', new.responsavel_id));
      perform public.notificar(new.responsavel_id, 'Nova tarefa para você', '"' || new.titulo || '"', '/kanban/quadro?tarefa=' || new.id);
    end if;
    if new.concluida_em is not null then
      perform public.registrar_evento('tarefa_concluida', new.equipe_id, new.id);
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    perform public.registrar_evento('tarefa_excluida', old.equipe_id, old.id, jsonb_build_object('titulo', old.titulo));
    return old;
  end if;

  if new.coluna_id is distinct from old.coluna_id then
    perform public.registrar_evento('tarefa_movida', new.equipe_id, new.id,
      jsonb_build_object('de', old.coluna_id, 'para', new.coluna_id));
    if new.concluida_em is not null and old.concluida_em is null then
      perform public.registrar_evento('tarefa_concluida', new.equipe_id, new.id);
    end if;
  end if;
  if new.responsavel_id is distinct from old.responsavel_id and new.responsavel_id is not null then
    perform public.registrar_evento('tarefa_atribuida', new.equipe_id, new.id, jsonb_build_object('responsavel_id', new.responsavel_id));
    perform public.notificar(new.responsavel_id, 'Tarefa atribuída a você', '"' || new.titulo || '"', '/kanban/quadro?tarefa=' || new.id);
  end if;
  if (new.titulo, new.descricao, new.prioridade_id, new.prazo, new.etiquetas)
     is distinct from (old.titulo, old.descricao, old.prioridade_id, old.prazo, old.etiquetas) then
    perform public.registrar_evento('tarefa_atualizada', new.equipe_id, new.id);
  end if;
  return new;
end $$;

create trigger eventos after insert or update or delete on public.tarefas
  for each row execute function public.tg_tarefas_eventos();

-- ---------------------------------------------------------------------
-- Subtarefas e comentários
-- ---------------------------------------------------------------------

create or replace function public.tg_subtarefas_eventos()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_equipe uuid; v_tarefa uuid := coalesce(new.tarefa_id, old.tarefa_id);
begin
  select equipe_id into v_equipe from public.tarefas where id = v_tarefa;
  if v_equipe is null then return coalesce(new, old); end if; -- tarefa sendo excluída
  perform public.registrar_evento(
    case
      when tg_op = 'INSERT' then 'subtarefa_criada'
      when tg_op = 'DELETE' then 'subtarefa_excluida'
      when new.feita and not old.feita then 'subtarefa_concluida'
      else 'subtarefa_atualizada'
    end, v_equipe, v_tarefa, jsonb_build_object('subtarefa_id', coalesce(new.id, old.id)));
  return coalesce(new, old);
end $$;
create trigger eventos after insert or update or delete on public.subtarefas
  for each row execute function public.tg_subtarefas_eventos();

create or replace function public.tg_comentarios_antes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.autor_id := public.minha_pessoa_id(); end if;
  return new;
end $$;
create trigger antes before insert on public.tarefa_comentarios
  for each row execute function public.tg_comentarios_antes();

create or replace function public.tg_comentarios_eventos()
returns trigger language plpgsql security definer set search_path = public as $$
declare t public.tarefas;
begin
  select * into t from public.tarefas where id = new.tarefa_id;
  perform public.registrar_evento('comentario', t.equipe_id, t.id, jsonb_build_object('comentario_id', new.id));
  perform public.notificar(t.responsavel_id, 'Novo comentário', '"' || t.titulo || '"', '/kanban/quadro?tarefa=' || t.id);
  if t.criado_por is distinct from t.responsavel_id then
    perform public.notificar(t.criado_por, 'Novo comentário', '"' || t.titulo || '"', '/kanban/quadro?tarefa=' || t.id);
  end if;
  return new;
end $$;
create trigger eventos after insert on public.tarefa_comentarios
  for each row execute function public.tg_comentarios_eventos();

-- ---------------------------------------------------------------------
-- Esteira de aprovação
-- ---------------------------------------------------------------------

create or replace function public.tg_aprovacoes_antes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.solicitado_por := public.minha_pessoa_id();
  end if;
  select titulo, equipe_id into new.tarefa_titulo, new.equipe_id from public.tarefas where id = new.tarefa_id;
  new.status := 'pendente';
  new.opcao_escolhida := null;
  new.parecer := null;
  new.decidido_por := null;
  new.decidido_em := null;
  new.opcoes := array(select trim(o) from unnest(new.opcoes) o where trim(o) <> '');
  if new.tipo = 'decisao' and cardinality(new.opcoes) < 2 then
    raise exception 'Uma decisão precisa de pelo menos duas opções.' using errcode = '23514';
  end if;
  if new.tipo = 'aprovacao' then new.opcoes := '{}'; end if;
  return new;
end $$;
create trigger antes before insert on public.aprovacoes
  for each row execute function public.tg_aprovacoes_antes();

create or replace function public.tg_aprovacoes_enviada()
returns trigger language plpgsql security definer set search_path = public as $$
declare t public.tarefas; p record;
begin
  select * into t from public.tarefas where id = new.tarefa_id;
  perform public.modo_sistema(true);
  update public.tarefas set situacao_aprovacao = 'pendente' where id = t.id;
  perform public.modo_sistema(false);
  perform public.registrar_evento('aprovacao_solicitada', t.equipe_id, t.id,
    jsonb_build_object('aprovacao_id', new.id, 'tipo', new.tipo, 'urgencia', new.urgencia));
  for p in select id from public.pessoas where cargo in ('diretor', 'pm') and situacao = 'ativo' loop
    perform public.notificar(p.id,
      case when new.tipo = 'decisao' then 'Nova decisão na esteira' else 'Nova aprovação na esteira' end,
      '"' || t.titulo || '"' || case when new.urgencia in ('alta', 'urgente') then ' · urgência ' || new.urgencia else '' end,
      '/kanban/aprovacoes');
  end loop;
  return new;
end $$;
create trigger enviada after insert on public.aprovacoes
  for each row execute function public.tg_aprovacoes_enviada();

-- Decisão da diretoria. Nada se apaga: a solicitação vira histórico.
create or replace function public.decidir_aprovacao(
  p_aprovacao uuid,
  p_status    public.status_aprovacao,
  p_parecer   text default null,
  p_opcao     text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  a public.aprovacoes;
  t public.tarefas;
  v_destino uuid;
begin
  if not public.decide_esteira() then
    raise exception 'Só a direção e o PM decidem na esteira.' using errcode = '42501';
  end if;
  select * into a from public.aprovacoes where id = p_aprovacao for update;
  if not found then raise exception 'Solicitação não encontrada.' using errcode = 'P0002'; end if;
  if a.status <> 'pendente' then raise exception 'Esta solicitação já foi decidida.' using errcode = '22023'; end if;
  if p_status = 'pendente' then raise exception 'Escolha uma decisão.' using errcode = '22023'; end if;
  if p_status = 'decidida' and (a.tipo <> 'decisao' or p_opcao is null or not (p_opcao = any (a.opcoes))) then
    raise exception 'Escolha uma das opções da decisão.' using errcode = '22023';
  end if;
  if p_status = 'aprovada' and a.tipo <> 'aprovacao' then
    raise exception 'Para uma decisão, escolha uma das opções.' using errcode = '22023';
  end if;

  update public.aprovacoes
     set status = p_status, parecer = nullif(trim(p_parecer), ''),
         opcao_escolhida = case when p_status = 'decidida' then p_opcao end,
         decidido_por = public.minha_pessoa_id(), decidido_em = now()
   where id = a.id;

  select * into t from public.tarefas where id = a.tarefa_id;
  perform public.modo_sistema(true);
  update public.tarefas set situacao_aprovacao = p_status::text where id = t.id;
  perform public.modo_sistema(false);

  if p_status in ('aprovada', 'decidida')
     and coalesce((select mover_aprovadas from public.kanban_config where equipe_id = t.equipe_id), false) then
    select id into v_destino from public.kanban_colunas
     where equipe_id = t.equipe_id and concluida order by posicao limit 1;
    if v_destino is not null and v_destino is distinct from t.coluna_id then
      update public.tarefas set coluna_id = v_destino where id = t.id;
    end if;
  end if;

  perform public.registrar_evento('aprovacao_' || p_status::text, t.equipe_id, t.id,
    jsonb_build_object('aprovacao_id', a.id, 'opcao', p_opcao));
  perform public.notificar(a.solicitado_por,
    case p_status
      when 'aprovada' then 'Tarefa aprovada'
      when 'reprovada' then 'Tarefa reprovada'
      when 'ajustes' then 'Ajustes solicitados'
      else 'Decisão tomada'
    end,
    '"' || t.titulo || '"' || coalesce(': ' || nullif(trim(p_opcao), ''), '') || coalesce(' — ' || nullif(trim(p_parecer), ''), ''),
    '/kanban/aprovacoes?aba=historico');
end $$;

-- ---------------------------------------------------------------------
-- Colaborações entre equipes
-- ---------------------------------------------------------------------

create or replace function public.tg_colaboracoes_antes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.solicitado_por := public.minha_pessoa_id(); end if;
  select equipe_id, titulo into new.equipe_origem_id, new.tarefa_titulo from public.tarefas where id = new.tarefa_id;
  new.status := 'pendente';
  new.decidido_por := null;
  new.decidido_em := null;
  return new;
end $$;
create trigger antes before insert on public.colaboracoes
  for each row execute function public.tg_colaboracoes_antes();

create or replace function public.tg_colaboracoes_enviada()
returns trigger language plpgsql security definer set search_path = public as $$
declare t public.tarefas; v_origem text; p record;
begin
  select * into t from public.tarefas where id = new.tarefa_id;
  select nome into v_origem from public.equipes where id = new.equipe_origem_id;
  perform public.registrar_evento('colaboracao_solicitada', new.equipe_origem_id, t.id,
    jsonb_build_object('colaboracao_id', new.id, 'destino', new.equipe_destino_id));
  for p in
    select lider_id as id from public.equipes where id = new.equipe_destino_id and lider_id is not null
    union
    select pessoa_id from public.equipe_coordenadores where equipe_id = new.equipe_destino_id
  loop
    perform public.notificar(p.id, 'Pedido de colaboração',
      v_origem || ' pediu colaboração na tarefa "' || t.titulo || '"', '/kanban/colaboracoes');
  end loop;
  return new;
end $$;
create trigger enviada after insert on public.colaboracoes
  for each row execute function public.tg_colaboracoes_enviada();

create or replace function public.decidir_colaboracao(p_colaboracao uuid, p_aceitar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c public.colaboracoes; t public.tarefas;
begin
  select * into c from public.colaboracoes where id = p_colaboracao for update;
  if not found then raise exception 'Pedido não encontrado.' using errcode = 'P0002'; end if;
  if public.meu_nivel(c.equipe_destino_id) < 3 then
    raise exception 'Só o líder ou a coordenação da equipe convidada decide.' using errcode = '42501';
  end if;
  if c.status <> 'pendente' then raise exception 'Este pedido já foi decidido.' using errcode = '22023'; end if;

  update public.colaboracoes
     set status = case when p_aceitar then 'aceita' else 'recusada' end::public.status_colaboracao,
         decidido_por = public.minha_pessoa_id(), decidido_em = now()
   where id = c.id;
  select * into t from public.tarefas where id = c.tarefa_id;
  if p_aceitar then
    perform public.modo_sistema(true);
    update public.tarefas set equipe_colab_id = c.equipe_destino_id where id = t.id;
    perform public.modo_sistema(false);
  end if;
  perform public.registrar_evento(case when p_aceitar then 'colaboracao_aceita' else 'colaboracao_recusada' end,
    c.equipe_destino_id, t.id, jsonb_build_object('colaboracao_id', c.id));
  perform public.notificar(c.solicitado_por,
    case when p_aceitar then 'Colaboração aceita' else 'Colaboração recusada' end,
    '"' || t.titulo || '"', '/kanban/colaboracoes');
end $$;

-- ---------------------------------------------------------------------
-- Privilégios (além do padrão da migração de grants)
-- ---------------------------------------------------------------------
revoke insert, update, delete on public.eventos_atividade from authenticated;
revoke insert on public.notificacoes from authenticated;
revoke update on public.notificacoes from authenticated;
grant update (lida) on public.notificacoes to authenticated;
revoke update, delete on public.aprovacoes from authenticated;
revoke update, delete on public.colaboracoes from authenticated;
revoke update on public.tarefa_comentarios from authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.kanban_config enable row level security;
alter table public.kanban_colunas enable row level security;
alter table public.kanban_prioridades enable row level security;
alter table public.tarefas enable row level security;
alter table public.subtarefas enable row level security;
alter table public.tarefa_comentarios enable row level security;
alter table public.aprovacoes enable row level security;
alter table public.colaboracoes enable row level security;
alter table public.notificacoes enable row level security;
alter table public.eventos_atividade enable row level security;

-- Estrutura do quadro: vê quem tem nível ≥ 1; muda quem tem gestão (3).
create policy config_select on public.kanban_config for select to authenticated using (public.meu_nivel(equipe_id) >= 1);
create policy config_update on public.kanban_config for update to authenticated
  using (public.meu_nivel(equipe_id) >= 3) with check (public.meu_nivel(equipe_id) >= 3);

create policy colunas_select on public.kanban_colunas for select to authenticated using (public.meu_nivel(equipe_id) >= 1);
create policy colunas_insert on public.kanban_colunas for insert to authenticated with check (public.meu_nivel(equipe_id) >= 3);
create policy colunas_update on public.kanban_colunas for update to authenticated
  using (public.meu_nivel(equipe_id) >= 3) with check (public.meu_nivel(equipe_id) >= 3);
create policy colunas_delete on public.kanban_colunas for delete to authenticated using (public.meu_nivel(equipe_id) >= 3);

create policy prioridades_select on public.kanban_prioridades for select to authenticated using (public.meu_nivel(equipe_id) >= 1);
create policy prioridades_insert on public.kanban_prioridades for insert to authenticated with check (public.meu_nivel(equipe_id) >= 3);
create policy prioridades_update on public.kanban_prioridades for update to authenticated
  using (public.meu_nivel(equipe_id) >= 3) with check (public.meu_nivel(equipe_id) >= 3);
create policy prioridades_delete on public.kanban_prioridades for delete to authenticated using (public.meu_nivel(equipe_id) >= 3);

-- Tarefas: leitor vê; operador (da dona ou da convidada) edita; só a dona cria e exclui.
create policy tarefas_select on public.tarefas for select to authenticated using (
  public.meu_nivel(equipe_id) >= 1 or (equipe_colab_id is not null and public.meu_nivel(equipe_colab_id) >= 1)
);
create policy tarefas_insert on public.tarefas for insert to authenticated with check (public.meu_nivel(equipe_id) >= 2);
create policy tarefas_update on public.tarefas for update to authenticated
  using (public.meu_nivel(equipe_id) >= 2 or (equipe_colab_id is not null and public.meu_nivel(equipe_colab_id) >= 2))
  with check (public.meu_nivel(equipe_id) >= 2 or (equipe_colab_id is not null and public.meu_nivel(equipe_colab_id) >= 2));
create policy tarefas_delete on public.tarefas for delete to authenticated using (public.meu_nivel(equipe_id) >= 2);

create policy subtarefas_select on public.subtarefas for select to authenticated using (public.nivel_tarefa(tarefa_id) >= 1);
create policy subtarefas_insert on public.subtarefas for insert to authenticated with check (public.nivel_tarefa(tarefa_id) >= 2);
create policy subtarefas_update on public.subtarefas for update to authenticated
  using (public.nivel_tarefa(tarefa_id) >= 2) with check (public.nivel_tarefa(tarefa_id) >= 2);
create policy subtarefas_delete on public.subtarefas for delete to authenticated using (public.nivel_tarefa(tarefa_id) >= 2);

-- Comentários: leitor comenta; cada um apaga o seu.
create policy comentarios_select on public.tarefa_comentarios for select to authenticated using (public.nivel_tarefa(tarefa_id) >= 1);
create policy comentarios_insert on public.tarefa_comentarios for insert to authenticated with check (public.nivel_tarefa(tarefa_id) >= 1);
create policy comentarios_delete on public.tarefa_comentarios for delete to authenticated using (autor_id = public.minha_pessoa_id());

-- Esteira: direção, PM e coordenação veem tudo; os demais, o que enviaram.
create policy aprovacoes_select on public.aprovacoes for select to authenticated
  using (public.ve_esteira() or solicitado_por = public.minha_pessoa_id());
create policy aprovacoes_insert on public.aprovacoes for insert to authenticated
  with check (public.nivel_tarefa(tarefa_id) >= 2);

create policy colaboracoes_select on public.colaboracoes for select to authenticated
  using (public.meu_nivel(equipe_origem_id) >= 1 or public.meu_nivel(equipe_destino_id) >= 1);
create policy colaboracoes_insert on public.colaboracoes for insert to authenticated
  with check (public.nivel_tarefa(tarefa_id) >= 2);

create policy notificacoes_select on public.notificacoes for select to authenticated using (pessoa_id = public.minha_pessoa_id());
create policy notificacoes_update on public.notificacoes for update to authenticated
  using (pessoa_id = public.minha_pessoa_id()) with check (pessoa_id = public.minha_pessoa_id());
create policy notificacoes_delete on public.notificacoes for delete to authenticated using (pessoa_id = public.minha_pessoa_id());

-- Eventos: a própria pessoa vê os seus; direção/PM tudo; coordenador as suas equipes.
create policy eventos_select on public.eventos_atividade for select to authenticated
  using (pessoa_id = public.minha_pessoa_id() or public.ve_metricas_equipe(equipe_id));

-- ---------------------------------------------------------------------
-- Tempo real e anexos (só existem no Supabase; ignorados nos testes)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.tarefas, public.subtarefas, public.kanban_colunas, public.kanban_prioridades,
      public.tarefa_comentarios, public.notificacoes, public.aprovacoes, public.colaboracoes;
  end if;
end $$;

-- Anexos da esteira: bucket privado "anexos", caminho <tarefa_id>/<arquivo>.
create or replace function public.tarefa_do_anexo(p_nome text)
returns uuid language sql immutable as $$
  select case when split_part(p_nome, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p_nome, '/', 1)::uuid end
$$;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public) values ('anexos', 'anexos', false) on conflict (id) do nothing;
    execute $p$
      create policy anexos_select on storage.objects for select to authenticated
      using (bucket_id = 'anexos' and (public.ve_esteira() or public.nivel_tarefa(public.tarefa_do_anexo(name)) >= 1))
    $p$;
    execute $p$
      create policy anexos_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'anexos' and public.nivel_tarefa(public.tarefa_do_anexo(name)) >= 2)
    $p$;
  end if;
end $$;
