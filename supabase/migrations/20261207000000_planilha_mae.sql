-- =====================================================================
-- Fase 5 — Planilha Mãe (núcleo): editais, listas, regras de preenchimento,
-- embaixadas, hubs, situação (aberto/vencido) e job diário.
--
-- Permissões (5.11): seguem o nível da pessoa nos espaços onde a ferramenta
-- "planilha-mae" está montada (nivel_ferramenta):
--   1 leitor   → vê tudo
--   2 operador → cria e edita editais, embaixadas e hubs
--   3 gestão   → edita linhas protegidas, exclui, listas e regras
-- =====================================================================

-- ---------------------------------------------------------------------
-- Listas (dados, não código). O formulário, a grade e o importador leem daqui.
-- ---------------------------------------------------------------------
create table public.listas (
  id         uuid primary key default gen_random_uuid(),
  lista      text not null check (lista in (
               'categoria', 'tipo_incentivo', 'pj_pf', 'nacional_inter', 'estado',
               'lei_incentivo', 'hub', 'fonte', 'pais', 'moeda')),
  valor      text not null check (length(trim(valor)) between 1 and 120),
  ordem      int not null default 0,
  ativo      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lista, valor)
);

-- Regras de preenchimento, avaliadas pelo formulário, pela grade e pelo importador.
--   obrigatorio  : campo precisa estar preenchido
--   padrao       : se vazio, recebe `valor`
--   exigir_valor : campo precisa ser exatamente `valor` (ou vazio)
--   evitar_valor : campo não deveria conter `valor`
-- `quando_campo`/`quando_valor`: condição opcional (ex.: nacional_inter = Internacional).
create table public.regras_preenchimento (
  id           uuid primary key default gen_random_uuid(),
  descricao    text not null default '',
  campo        text not null,
  acao         text not null check (acao in ('obrigatorio', 'padrao', 'exigir_valor', 'evitar_valor')),
  valor        text,
  quando_campo text,
  quando_valor text,
  severidade   text not null default 'erro' check (severidade in ('erro', 'aviso')),
  ativo        boolean not null default true,
  ordem        int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Editais: as 16 colunas da planilha + campos da plataforma + tratados.
-- As abas Geral e Vencidos são filtros de `situacao` (sem copiar linhas).
-- ---------------------------------------------------------------------
create table public.editais (
  id                      uuid primary key default gen_random_uuid(),
  parent_id               uuid references public.editais (id) on delete set null,
  -- 16 colunas (5.2)
  categorias              text[] not null default '{}',
  titulo                  text not null check (length(trim(titulo)) between 1 and 500),
  tipo_incentivo          text,
  deadline                date,
  prazo_continuo          boolean not null default false,
  valor_incentivo         text,
  pj_pf                   text,
  descricao               text,
  nacional_inter          text,
  estados                 text[] not null default '{}',
  leis_incentivo          text[] not null default '{}',
  site                    text not null check (length(trim(site)) between 1 and 2000),
  contato                 text,
  hub                     text,
  fonte                   text,
  data_add                date not null default public.hoje_sp(),
  subiu_no_site           boolean not null default false,
  -- campos da plataforma (5.3)
  paises                  text[] not null default '{}',
  moeda                   text,
  valor_minimo            numeric,
  valor_maximo            numeric,
  valor_maximo_por_projeto numeric,
  restricao_especifica    text,
  data_abertura           date,
  requisitos              text,
  criterios_elegibilidade text,
  processo_participacao   text,
  pdf_urls                text[] not null default '{}',
  -- tratados (5.6). trt_maior_valor/trt_moeda/trt_obs_incentivo vêm do parser de valor (cliente).
  trt_categoria           text,
  trt_maior_valor         numeric,
  trt_moeda               text,
  trt_obs_incentivo       text,
  trt_menor_data_deadline date,
  trt_deadline_obs        text,
  legacy_area             text,
  -- controle
  situacao                text not null default 'aberto' check (situacao in ('aberto', 'vencido')),
  protegido               boolean not null default false,
  import_batch_id         uuid,
  created_by              uuid references public.pessoas (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check (not (prazo_continuo and deadline is not null)),
  check (valor_minimo is null or valor_maximo is null or valor_minimo <= valor_maximo),
  check (parent_id is null or parent_id <> id)
);
create index on public.editais (situacao, deadline);
create index on public.editais (parent_id);
create index on public.editais (data_add);

-- Situação: prazo igual a hoje ainda está aberto (aviso inicial, ponto 6). Contínuo e vazio nunca vencem.
create or replace function public.situacao_do_prazo(p_deadline date, p_continuo boolean)
returns text language sql stable as $$
  select case when p_continuo or p_deadline is null or p_deadline >= public.hoje_sp() then 'aberto' else 'vencido' end
$$;

create or replace function public.tg_editais_antes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_usuario boolean := auth.uid() is not null; -- falso no job diário e em scripts
begin
  if v_usuario and public.nivel_ferramenta('planilha-mae') < 3 then
    if tg_op = 'INSERT' and new.protegido then
      raise exception 'Só líder e acima criam editais protegidos.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and (old.protegido or new.protegido) then
      raise exception 'Este edital é protegido: só líder e acima editam.' using errcode = '42501';
    end if;
  end if;

  new.titulo := regexp_replace(trim(new.titulo), '\s+', ' ', 'g');
  new.site := trim(new.site);
  if new.prazo_continuo then new.deadline := null; end if;
  new.situacao := public.situacao_do_prazo(new.deadline, new.prazo_continuo);
  new.trt_categoria := nullif(trim(coalesce(new.categorias[1], '')), '');
  new.trt_menor_data_deadline := new.deadline;
  new.trt_deadline_obs := case when new.prazo_continuo then 'contínuo' end;
  if tg_op = 'INSERT' then
    new.created_by := coalesce(public.minha_pessoa_id(), new.created_by);
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
create trigger antes before insert or update on public.editais
  for each row execute function public.tg_editais_antes();
create trigger updated_at before update on public.editais for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.editais
  for each row execute function public.tg_auditoria();

-- Job diário (03:00 em São Paulo): recalcula a situação de quem venceu ou voltou a abrir.
create or replace function public.atualizar_situacao_editais()
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update public.editais
     set situacao = public.situacao_do_prazo(deadline, prazo_continuo)
   where situacao is distinct from public.situacao_do_prazo(deadline, prazo_continuo);
  get diagnostics v = row_count;
  return v;
end $$;
revoke execute on function public.atualizar_situacao_editais() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Embaixadas e HUBs
-- ---------------------------------------------------------------------
create table public.embaixadas (
  id            uuid primary key default gen_random_uuid(),
  pais_org      text not null check (length(trim(pais_org)) between 1 and 200),
  site          text,
  foco          text,
  programas     text,
  potencial     text,
  prioridade    int check (prioridade between 0 and 5),
  pesquisador   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.hubs (
  id               uuid primary key default gen_random_uuid(),
  nome             text not null check (length(trim(nome)) between 1 and 200),
  site             text,
  contato          text,
  extracao         text,
  resumo           text,
  data_verificacao date,
  qtd_extraidos    int check (qtd_extraidos >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create trigger updated_at before update on public.listas for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.regras_preenchimento for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.embaixadas for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.hubs for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.listas for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.regras_preenchimento for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.embaixadas for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.hubs for each row execute function public.tg_auditoria();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.listas enable row level security;
alter table public.regras_preenchimento enable row level security;
alter table public.editais enable row level security;
alter table public.embaixadas enable row level security;
alter table public.hubs enable row level security;

create policy listas_select on public.listas for select to authenticated using (public.usuario_ativo());
create policy listas_write on public.listas for all to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 3) with check (public.nivel_ferramenta('planilha-mae') >= 3);

create policy regras_select on public.regras_preenchimento for select to authenticated using (public.usuario_ativo());
create policy regras_write on public.regras_preenchimento for all to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 3) with check (public.nivel_ferramenta('planilha-mae') >= 3);

create policy editais_select on public.editais for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy editais_insert on public.editais for insert to authenticated with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy editais_update on public.editais for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 2) with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy editais_delete on public.editais for delete to authenticated using (public.nivel_ferramenta('planilha-mae') >= 3);

create policy embaixadas_select on public.embaixadas for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy embaixadas_insert on public.embaixadas for insert to authenticated with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy embaixadas_update on public.embaixadas for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 2) with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy embaixadas_delete on public.embaixadas for delete to authenticated using (public.nivel_ferramenta('planilha-mae') >= 3);

create policy hubs_select on public.hubs for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy hubs_insert on public.hubs for insert to authenticated with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy hubs_update on public.hubs for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 2) with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy hubs_delete on public.hubs for delete to authenticated using (public.nivel_ferramenta('planilha-mae') >= 3);

-- Painel de qualidade: filhos que apontam para pai inexistente ou para si (check_ids da clean_db).
create or replace function public.qualidade_editais()
returns table (problema text, quantidade bigint) language sql stable security definer set search_path = public as $$
  select * from (
    select 'Sem categoria'::text, count(*) from public.editais where cardinality(categorias) = 0
    union all
    select 'Sem prazo nem prazo contínuo', count(*) from public.editais where deadline is null and not prazo_continuo
    union all
    select 'Internacional sem país', count(*) from public.editais where nacional_inter = 'Internacional' and cardinality(paises) = 0
    union all
    select 'Valor sem número reconhecido', count(*) from public.editais
      where coalesce(trim(valor_incentivo), '') <> '' and trt_maior_valor is null
    union all
    select 'Pai é outro filho (cadeia de IDs)', count(*) from public.editais f
      join public.editais p on p.id = f.parent_id where p.parent_id is not null
  ) q
  where public.nivel_ferramenta('planilha-mae') >= 1
$$;

-- ---------------------------------------------------------------------
-- Listas e regras iniciais (5.2 e 5.7). Editáveis em "Listas e regras".
-- ---------------------------------------------------------------------
insert into public.listas (lista, valor, ordem)
select 'categoria', v, o from unnest(array[
  'Agricultura', 'Comércio Eletrônico', 'Cultura', 'Educação', 'Esportes', 'Fabricação', 'Saúde',
  'Sustentabilidade', 'Tecnologia e Inovação', 'Óleo & Gás']) with ordinality as t(v, o)
on conflict do nothing;
insert into public.listas (lista, valor, ordem, ativo) values ('categoria', 'Categoria (Plataforma)', 99, false)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'pj_pf', v, o from unnest(array['PF', 'PJ', 'Ambos']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'nacional_inter', v, o from unnest(array['Nacional', 'Internacional', 'Ambos']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'estado', v, o from unnest(array[
  '-', 'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE',
  'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
  'REGIÃO SUL', 'REGIÃO SUDESTE', 'REGIÃO NORTE', 'REGIÃO NORDESTE', 'REGIÃO CENTROESTE']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'lei_incentivo', v, o from unnest(array[
  '-', 'ICMS', 'ISS', 'IR', 'Rouanet', 'Lei do Audiovisual', 'Lei do Esporte', 'FIA', 'Lei do Bem', 'Lei de TIC',
  'FSA', 'PRONAC', 'ProAC', 'LIC', 'PRONAS', 'FUMCAD', 'Inovação', 'PNAB', 'Outro']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'fonte', v, o from unnest(array[
  'Igor', 'Eduardo', 'Beatriz', 'Giovanna', 'Thiago', 'Italo', 'Pedro', 'Amanda', 'Bruno', 'Planilha Hubs']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'hub', v, o from unnest(array['Prosas', 'Propel', 'FGV']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'tipo_incentivo', v, o from unnest(array['Bolsas', 'Subvenção', 'Patrocínio', 'Prêmio', 'Financiamento']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem)
select 'moeda', v, o from unnest(array['BRL', 'USD', 'EUR', 'GBP']) with ordinality as t(v, o)
on conflict do nothing;

insert into public.listas (lista, valor, ordem) values ('pais', 'Brasil', 1) on conflict do nothing;

insert into public.regras_preenchimento (descricao, campo, acao, valor, quando_campo, quando_valor, severidade, ordem) values
  ('Título é obrigatório',                          'titulo',     'obrigatorio',  null, null,             null,            'erro',  1),
  ('Site é obrigatório',                            'site',       'obrigatorio',  null, null,             null,            'erro',  2),
  ('Internacional exige país',                      'paises',     'obrigatorio',  null, 'nacional_inter', 'Internacional', 'erro',  3),
  ('Internacional: Estado vira "-"',                'estados',    'padrao',       '-',  'nacional_inter', 'Internacional', 'erro',  4),
  ('Internacional não leva UF',                     'estados',    'exigir_valor', '-',  'nacional_inter', 'Internacional', 'erro',  5),
  ('Nacional com Estado "-": confira a UF',         'estados',    'evitar_valor', '-',  'nacional_inter', 'Nacional',      'aviso', 6),
  ('Sem prazo: marque a data ou "Prazo contínuo"',  'deadline',   'obrigatorio',  null, null,             null,            'aviso', 7),
  ('Sem categoria',                                 'categorias', 'obrigatorio',  null, null,             null,            'aviso', 8);

-- ---------------------------------------------------------------------
-- pg_cron (só onde existe; nos testes com PGlite não há).
-- 06:00 UTC = 03:00 em São Paulo.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('editais-situacao-diaria', '0 6 * * *', 'select public.atualizar_situacao_editais()');
  else
    raise notice 'pg_cron indisponível: job diário de situação não agendado.';
  end if;
end $$;
