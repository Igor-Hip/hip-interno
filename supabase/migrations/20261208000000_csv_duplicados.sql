-- =====================================================================
-- Fase 6 — Importação e exportação de CSV, duplicados e desfazer lote.
-- Permissões (5.11), pelo nível na ferramenta planilha-mae:
--   operador (2): importa, trata duplicados, salva perfil de importação
--   gestão   (3): exporta para a plataforma, perfis de exportação,
--                 mapeamentos e desfaz lotes
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
grant usage on schema extensions to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Chave de URL para duplicados (mesma regra de chaveUrl no cliente):
-- sem protocolo, sem www, sem utm_*, sem âncora, sem barra final, minúsculas.
-- ---------------------------------------------------------------------
create or replace function public.chave_url(p_url text)
returns text language plpgsql immutable as $$
declare
  v text := lower(trim(coalesce(p_url, '')));
  v_base text;
  v_query text;
  v_params text[];
begin
  if v = '' then return null; end if;
  v := regexp_replace(v, '^[a-z]+://', '');
  v := regexp_replace(v, '^www\.', '');
  v := regexp_replace(v, '#.*$', '');
  v_base := split_part(v, '?', 1);
  v_query := substr(v, length(v_base) + 2);
  if v_query <> '' then
    select array_agg(p) into v_params
      from unnest(string_to_array(v_query, '&')) p
     where p <> '' and p not like 'utm\_%';
  end if;
  v_base := regexp_replace(v_base, '/+$', '');
  if v_params is not null and cardinality(v_params) > 0 then
    return v_base || '?' || array_to_string(v_params, '&');
  end if;
  return v_base;
end $$;

alter table public.editais add column chave_site text generated always as (public.chave_url(site)) stored;
create index on public.editais (chave_site);
create index editais_titulo_trgm on public.editais using gin (titulo extensions.gin_trgm_ops);
create index on public.editais (import_batch_id);

-- ---------------------------------------------------------------------
-- Lotes de importação e exportação
-- ---------------------------------------------------------------------
create table public.import_batches (
  id           uuid primary key default gen_random_uuid(),
  arquivo_nome text not null,
  perfil       text not null,
  total        int not null default 0,
  importadas   int not null default 0,
  duplicadas   int not null default 0,
  rejeitadas   int not null default 0,
  -- linhas rejeitadas com o motivo, para baixar o relatório depois
  rejeicoes    jsonb not null default '[]',
  criado_por   uuid references public.pessoas (id) on delete set null,
  created_at   timestamptz not null default now(),
  desfeito_em  timestamptz,
  desfeito_por uuid references public.pessoas (id) on delete set null
);
alter table public.editais
  add constraint editais_import_batch_fk foreign key (import_batch_id) references public.import_batches (id) on delete set null;

create table public.export_batches (
  id           uuid primary key default gen_random_uuid(),
  perfil       text not null,
  filtros      jsonb not null default '{}',
  arquivo_nome text not null,
  quantidade   int not null,
  edital_ids   uuid[] not null default '{}',
  marcou_subiu boolean not null default false,
  criado_por   uuid references public.pessoas (id) on delete set null,
  created_at   timestamptz not null default now()
);

-- Candidatos a duplicado. O candidato fica em `dados` (jsonb) e não aparece nas abas Geral/Vencidos.
create table public.editais_duplicados (
  id               uuid primary key default gen_random_uuid(),
  dados            jsonb not null,
  original_id      uuid references public.editais (id) on delete set null,
  motivo           text not null check (motivo in ('url', 'titulo', 'arquivo', 'planilha')),
  similaridade     real,
  import_batch_id  uuid references public.import_batches (id) on delete cascade,
  decisao          text not null default 'pendente' check (decisao in ('pendente', 'mesclado', 'mantido', 'descartado')),
  edital_criado_id uuid references public.editais (id) on delete set null,
  decidido_por     uuid references public.pessoas (id) on delete set null,
  decidido_em      timestamptz,
  criado_por       uuid references public.pessoas (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index on public.editais_duplicados (decisao, created_at desc);

-- Tradução lista interna → vocabulário da plataforma (5.9). Sem linha = vai como está.
create table public.mapeamentos_plataforma (
  id               uuid primary key default gen_random_uuid(),
  campo            text not null check (campo in ('industrias', 'categorias', 'paises', 'leis_incentivo', 'proponente', 'tipo_prazo', 'status')),
  valor_interno    text not null check (length(trim(valor_interno)) > 0),
  valor_plataforma text not null check (length(trim(valor_plataforma)) > 0),
  suposicao        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (campo, valor_interno)
);

-- Perfis de exportação: colunas (cabeçalho + origem), delimitador, BOM e formato de data.
create table public.perfis_exportacao (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique check (length(trim(nome)) between 1 and 80),
  colunas     jsonb not null,
  delimitador text not null default ',' check (delimitador in (',', ';', E'\t')),
  bom         boolean not null default true,
  formato_data text not null default 'iso' check (formato_data in ('iso', 'br')),
  sistema     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Perfis de importação para cabeçalhos desconhecidos (mapeamento manual salvo por fonte).
create table public.perfis_importacao (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique check (length(trim(nome)) between 1 and 80),
  cabecalhos  text[] not null,
  mapeamento  jsonb not null,
  criado_por  uuid references public.pessoas (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.tg_lote_autor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.criado_por := public.minha_pessoa_id();
  return new;
end $$;
create trigger autor before insert on public.import_batches for each row execute function public.tg_lote_autor();
create trigger autor before insert on public.export_batches for each row execute function public.tg_lote_autor();
create trigger autor before insert on public.editais_duplicados for each row execute function public.tg_lote_autor();
create trigger autor before insert on public.perfis_importacao for each row execute function public.tg_lote_autor();

create trigger updated_at before update on public.mapeamentos_plataforma for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.perfis_exportacao for each row execute function public.tg_updated_at();
create trigger updated_at before update on public.perfis_importacao for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.import_batches for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.export_batches for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.editais_duplicados for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.mapeamentos_plataforma for each row execute function public.tg_auditoria();
create trigger auditoria after insert or update or delete on public.perfis_exportacao for each row execute function public.tg_auditoria();

-- Perfis do sistema não são apagados nem renomeados.
create or replace function public.tg_perfil_sistema()
returns trigger language plpgsql as $$
begin
  if old.sistema and (tg_op = 'DELETE' or new.nome <> old.nome or not new.sistema) then
    raise exception 'Perfil do sistema: pode ajustar, mas não apagar nem renomear.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger sistema before update or delete on public.perfis_exportacao
  for each row execute function public.tg_perfil_sistema();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.import_batches enable row level security;
alter table public.export_batches enable row level security;
alter table public.editais_duplicados enable row level security;
alter table public.mapeamentos_plataforma enable row level security;
alter table public.perfis_exportacao enable row level security;
alter table public.perfis_importacao enable row level security;

create policy lotes_imp_select on public.import_batches for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy lotes_imp_insert on public.import_batches for insert to authenticated with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy lotes_imp_update on public.import_batches for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 2) with check (public.nivel_ferramenta('planilha-mae') >= 2);

create policy lotes_exp_select on public.export_batches for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy lotes_exp_insert on public.export_batches for insert to authenticated with check (public.nivel_ferramenta('planilha-mae') >= 3);
create policy lotes_exp_update on public.export_batches for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 3) with check (public.nivel_ferramenta('planilha-mae') >= 3);

create policy dup_select on public.editais_duplicados for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy dup_insert on public.editais_duplicados for insert to authenticated with check (public.nivel_ferramenta('planilha-mae') >= 2);
create policy dup_update on public.editais_duplicados for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 2) with check (public.nivel_ferramenta('planilha-mae') >= 2);

create policy map_select on public.mapeamentos_plataforma for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy map_write on public.mapeamentos_plataforma for all to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 3) with check (public.nivel_ferramenta('planilha-mae') >= 3);

create policy pexp_select on public.perfis_exportacao for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy pexp_write on public.perfis_exportacao for all to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 3) with check (public.nivel_ferramenta('planilha-mae') >= 3);

create policy pimp_select on public.perfis_importacao for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
create policy pimp_write on public.perfis_importacao for all to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 2) with check (public.nivel_ferramenta('planilha-mae') >= 2);

-- Lotes e decisões só mudam pelas funções abaixo (que conferem o nível).
revoke update, delete on public.import_batches, public.export_batches from authenticated;
revoke delete on public.editais_duplicados from authenticated;

-- ---------------------------------------------------------------------
-- Funções (security invoker: a RLS de editais continua valendo)
-- ---------------------------------------------------------------------

-- Insere um edital a partir de jsonb (importação e "Manter os dois").
create or replace function public.inserir_edital_json(p jsonb, p_lote uuid default null, p_parent uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  insert into public.editais (
    parent_id, categorias, titulo, tipo_incentivo, deadline, prazo_continuo, valor_incentivo, pj_pf, descricao,
    nacional_inter, estados, leis_incentivo, site, contato, hub, fonte, data_add, subiu_no_site, paises, moeda,
    valor_minimo, valor_maximo, valor_maximo_por_projeto, restricao_especifica, data_abertura, requisitos,
    criterios_elegibilidade, processo_participacao, pdf_urls, trt_maior_valor, trt_moeda, trt_obs_incentivo,
    legacy_area, import_batch_id)
  select
    coalesce(p_parent, r.parent_id), coalesce(r.categorias, '{}'), r.titulo, r.tipo_incentivo, r.deadline,
    coalesce(r.prazo_continuo, false), r.valor_incentivo, r.pj_pf, r.descricao, r.nacional_inter,
    coalesce(r.estados, '{}'), coalesce(r.leis_incentivo, '{}'), r.site, r.contato, r.hub, r.fonte,
    coalesce(r.data_add, public.hoje_sp()), coalesce(r.subiu_no_site, false), coalesce(r.paises, '{}'), r.moeda,
    r.valor_minimo, r.valor_maximo, r.valor_maximo_por_projeto, r.restricao_especifica, r.data_abertura,
    r.requisitos, r.criterios_elegibilidade, r.processo_participacao, coalesce(r.pdf_urls, '{}'),
    r.trt_maior_valor, r.trt_moeda, r.trt_obs_incentivo, r.legacy_area, p_lote
  from jsonb_populate_record(null::public.editais, p) r
  returning id into v_id;
  return v_id;
end $$;

-- Detector de duplicados (5.4.5): mesma URL normalizada, ou título com similaridade ≥ 0,9 no mesmo hub.
-- p_itens: [{ "idx": 0, "site": "...", "titulo": "...", "hub": "..." }, ...]
create or replace function public.detectar_duplicados(p_itens jsonb)
returns table (idx int, original_id uuid, original_titulo text, motivo text, similaridade real)
language sql stable security invoker set search_path = public, extensions as $$
  select i.idx, m.id, m.titulo, m.motivo, m.sim
    from jsonb_to_recordset(p_itens) as i(idx int, site text, titulo text, hub text)
    cross join lateral (
      (select e.id, e.titulo, 'url'::text as motivo, 1::real as sim
         from public.editais e
        where e.chave_site = public.chave_url(i.site)
        limit 1)
      union all
      (select e.id, e.titulo, 'titulo', similarity(lower(e.titulo), lower(i.titulo))
         from public.editais e
        where coalesce(lower(trim(e.hub)), '') = coalesce(lower(trim(i.hub)), '')
          and similarity(lower(e.titulo), lower(i.titulo)) >= 0.9
        order by 4 desc
        limit 1)
      limit 1
    ) m
$$;

-- Importa um lote numa transação só: editais, candidatos a duplicado e rejeições.
create or replace function public.importar_editais(
  p_arquivo text, p_perfil text, p_total int, p_editais jsonb, p_duplicados jsonb, p_rejeicoes jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_lote uuid;
  v_item jsonb;
begin
  if public.nivel_ferramenta('planilha-mae') < 2 then
    raise exception 'Importar exige nível operador na Planilha Mãe.' using errcode = '42501';
  end if;
  insert into public.import_batches (arquivo_nome, perfil, total, importadas, duplicadas, rejeitadas, rejeicoes)
  values (p_arquivo, p_perfil, p_total, jsonb_array_length(p_editais), jsonb_array_length(p_duplicados),
          jsonb_array_length(p_rejeicoes), p_rejeicoes)
  returning id into v_lote;

  for v_item in select * from jsonb_array_elements(p_editais) loop
    perform public.inserir_edital_json(v_item, v_lote);
  end loop;

  insert into public.editais_duplicados (dados, original_id, motivo, similaridade, import_batch_id)
  select d -> 'dados', nullif(d ->> 'original_id', '')::uuid, d ->> 'motivo', (d ->> 'similaridade')::real, v_lote
    from jsonb_array_elements(p_duplicados) d;
  return v_lote;
end $$;

-- Desfaz um lote inteiro (gestão): apaga os editais e os candidatos pendentes dele.
create or replace function public.desfazer_importacao(p_lote uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if public.nivel_ferramenta('planilha-mae') < 3 then
    raise exception 'Desfazer lote exige líder e acima na Planilha Mãe.' using errcode = '42501';
  end if;
  if exists (select 1 from public.import_batches where id = p_lote and desfeito_em is not null) then
    raise exception 'Este lote já foi desfeito.';
  end if;
  delete from public.editais where import_batch_id = p_lote;
  get diagnostics v = row_count;
  delete from public.editais_duplicados where import_batch_id = p_lote and decisao = 'pendente';
  update public.import_batches set desfeito_em = now(), desfeito_por = public.minha_pessoa_id() where id = p_lote;
  return v;
end $$;

-- Decide um candidato a duplicado (operador e acima).
--   mesclar   : grava no original os campos de p_mesclado (o cliente monta a mescla)
--   manter    : cria o candidato como edital novo, filho do original (trt_ID_Pai)
--   descartar : só registra a decisão
create or replace function public.decidir_duplicado(p_id uuid, p_decisao text, p_mesclado jsonb default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  d public.editais_duplicados;
  v_novo uuid;
begin
  if public.nivel_ferramenta('planilha-mae') < 2 then
    raise exception 'Tratar duplicados exige nível operador.' using errcode = '42501';
  end if;
  select * into d from public.editais_duplicados where id = p_id for update;
  if d.id is null or d.decisao <> 'pendente' then
    raise exception 'Candidato não encontrado ou já decidido.';
  end if;

  if p_decisao = 'mesclar' then
    if d.original_id is null or p_mesclado is null then
      raise exception 'Mesclar exige o edital original.';
    end if;
    update public.editais e set
      (categorias, titulo, tipo_incentivo, deadline, prazo_continuo, valor_incentivo, pj_pf, descricao, nacional_inter,
       estados, leis_incentivo, site, contato, hub, fonte, paises, moeda, valor_minimo, valor_maximo,
       valor_maximo_por_projeto, restricao_especifica, data_abertura, requisitos, criterios_elegibilidade,
       processo_participacao, pdf_urls, trt_maior_valor, trt_moeda, trt_obs_incentivo)
      = (select r.categorias, r.titulo, r.tipo_incentivo, r.deadline, r.prazo_continuo, r.valor_incentivo, r.pj_pf,
                r.descricao, r.nacional_inter, r.estados, r.leis_incentivo, r.site, r.contato, r.hub, r.fonte, r.paises,
                r.moeda, r.valor_minimo, r.valor_maximo, r.valor_maximo_por_projeto, r.restricao_especifica,
                r.data_abertura, r.requisitos, r.criterios_elegibilidade, r.processo_participacao, r.pdf_urls,
                r.trt_maior_valor, r.trt_moeda, r.trt_obs_incentivo
           from jsonb_populate_record(e, p_mesclado) r)
     where e.id = d.original_id;
    v_novo := d.original_id;
  elsif p_decisao = 'manter' then
    v_novo := public.inserir_edital_json(d.dados, d.import_batch_id, d.original_id);
  elsif p_decisao <> 'descartar' then
    raise exception 'Decisão inválida: %', p_decisao;
  end if;

  update public.editais_duplicados
     set decisao = case p_decisao when 'mesclar' then 'mesclado' when 'manter' then 'mantido' else 'descartado' end,
         edital_criado_id = case when p_decisao = 'manter' then v_novo end,
         decidido_por = public.minha_pessoa_id(),
         decidido_em = now()
   where id = p_id;
  return v_novo;
end $$;

-- Depois do download, quem exportou confirma: marca "Subiu no Site? = Sim" nos editais do lote.
create or replace function public.marcar_subiu_no_site(p_lote uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if public.nivel_ferramenta('planilha-mae') < 3 then
    raise exception 'Exportar exige líder e acima na Planilha Mãe.' using errcode = '42501';
  end if;
  update public.editais set subiu_no_site = true
   where id = any (select unnest(edital_ids) from public.export_batches where id = p_lote) and not subiu_no_site;
  get diagnostics v = row_count;
  update public.export_batches set marcou_subiu = true where id = p_lote;
  return v;
end $$;

revoke execute on function public.desfazer_importacao(uuid) from public, anon;
revoke execute on function public.marcar_subiu_no_site(uuid) from public, anon;
revoke execute on function public.importar_editais(text, text, int, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.decidir_duplicado(uuid, text, jsonb) from public, anon;
revoke execute on function public.inserir_edital_json(jsonb, uuid, uuid) from public, anon;
grant execute on function public.desfazer_importacao(uuid), public.marcar_subiu_no_site(uuid),
  public.importar_editais(text, text, int, jsonb, jsonb, jsonb), public.decidir_duplicado(uuid, text, jsonb),
  public.inserir_edital_json(jsonb, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Dados iniciais. Valores marcados como suposição aguardam as listas da plataforma.
-- ---------------------------------------------------------------------
insert into public.mapeamentos_plataforma (campo, valor_interno, valor_plataforma, suposicao) values
  ('leis_incentivo', 'Rouanet', 'Lei Rouanet', false),
  ('proponente', 'PF', 'pf', true),
  ('proponente', 'PJ', 'pj', true),
  ('proponente', 'Ambos', 'pf_pj', false),
  ('tipo_prazo', 'data', 'date', false),
  ('tipo_prazo', 'continuo', 'continuous', true),
  ('status', 'aberto', 'active', false),
  ('status', 'vencido', 'expired', true)
on conflict do nothing;

insert into public.perfis_exportacao (nome, colunas, delimitador, bom, formato_data, sistema) values
  ('Plataforma HipGlobal',
   (select jsonb_agg(jsonb_build_object('cabecalho', c, 'origem', 'plat.' || c) order by o)
      from unnest(array['titulo', 'descricao', 'industrias', 'categorias', 'paises', 'estados_uf', 'moeda',
        'valor_minimo', 'valor_maximo', 'valor_maximo_por_projeto', 'leis_incentivo', 'proponente',
        'restricao_especifica', 'tipo_prazo', 'data_abertura', 'data_encerramento', 'requisitos',
        'criterios_elegibilidade', 'processo_participacao', 'contato', 'website', 'pdf_urls', 'status'])
      with ordinality as t(c, o)),
   ',', true, 'iso', true),
  ('Planilha Mãe (16 colunas)',
   (select jsonb_agg(jsonb_build_object('cabecalho', c, 'origem', 'campo.' || k) order by o)
      from unnest(
        array['Categoria', 'Título', 'Tipo de Incentivo', 'Deadline', 'Valor do incentivo', 'PJ ou PF', 'Descrição',
              'Nacional/Inter', 'Estado', 'Leis de Incentivo', 'Site', 'Contato', 'Hub', 'Fonte', 'Data de Add', 'Subiu no Site?'],
        array['categorias', 'titulo', 'tipo_incentivo', 'deadline', 'valor_incentivo', 'pj_pf', 'descricao',
              'nacional_inter', 'estados', 'leis_incentivo', 'site', 'contato', 'hub', 'fonte', 'data_add', 'subiu_no_site'])
      with ordinality as t(c, k, o)),
   ',', true, 'br', true)
on conflict (nome) do nothing;
