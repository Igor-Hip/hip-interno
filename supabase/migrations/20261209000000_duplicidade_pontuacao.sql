-- =====================================================================
-- Detector de duplicados por pontuação (0 a 100).
-- Soma sinais com pesos configuráveis: título parecido (normalizado, mesmo
-- escrito diferente), mesmo site, mesmo domínio, mesmo PDF, mesmo contato,
-- prazo igual/próximo, mesmo valor, descrição parecida e mesmo hub.
--   pontos >= limite_aviso → "possível duplicado" (pede revisão)
--   pontos >= limite_alto  → "muito provável" (operador não cadastra direto)
-- Também varre a base atrás de duplicatas que já existem (carga da planilha).
-- =====================================================================

-- Título comparável: sem acentos, minúsculas, só letras e números.
create or replace function public.normalizar_titulo(t text)
returns text language sql immutable as $$
  select nullif(trim(regexp_replace(lower(translate(coalesce(t, ''),
    'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '[^a-z0-9]+', ' ', 'g')), '')
$$;

drop index if exists public.editais_titulo_trgm;
alter table public.editais
  add column titulo_norm text generated always as (public.normalizar_titulo(titulo)) stored,
  add column dominio text generated always as (
    nullif(split_part(split_part(coalesce(public.chave_url(site), ''), '/', 1), '?', 1), '')) stored;
create index editais_titulo_norm_trgm on public.editais using gin (titulo_norm extensions.gin_trgm_ops);
create index on public.editais (dominio);

-- Pesos e limites (gestão edita em Listas e regras).
create table public.config_duplicados (
  id           int primary key default 1 check (id = 1),
  pesos        jsonb not null default '{"titulo": 45, "site": 55, "dominio": 10, "pdf": 50, "contato": 15, "prazo": 15, "valor": 15, "descricao": 15, "hub": 5}',
  limite_aviso int not null default 40 check (limite_aviso between 1 and 100),
  limite_alto  int not null default 70 check (limite_alto between 1 and 100),
  updated_at   timestamptz not null default now(),
  check (limite_alto >= limite_aviso)
);
insert into public.config_duplicados (id) values (1) on conflict do nothing;
create trigger updated_at before update on public.config_duplicados for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.config_duplicados for each row execute function public.tg_auditoria();

-- Pares que alguém já disse que NÃO são o mesmo edital (não voltam a ser acusados).
create table public.pares_distintos (
  a            uuid not null references public.editais (id) on delete cascade,
  b            uuid not null references public.editais (id) on delete cascade,
  decidido_por uuid references public.pessoas (id) on delete set null,
  created_at   timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

alter table public.editais_duplicados
  add column candidato_id uuid references public.editais (id) on delete set null,
  add column pontos int,
  add column sinais jsonb;
alter table public.editais_duplicados drop constraint editais_duplicados_motivo_check;
alter table public.editais_duplicados
  add constraint editais_duplicados_motivo_check check (motivo in ('url', 'titulo', 'arquivo', 'planilha', 'pontuacao', 'varredura'));
create index on public.editais_duplicados (candidato_id);

alter table public.config_duplicados enable row level security;
alter table public.pares_distintos enable row level security;
create policy cfgdup_select on public.config_duplicados for select to authenticated using (public.usuario_ativo());
create policy cfgdup_update on public.config_duplicados for update to authenticated
  using (public.nivel_ferramenta('planilha-mae') >= 3) with check (public.nivel_ferramenta('planilha-mae') >= 3);
create policy pares_select on public.pares_distintos for select to authenticated using (public.nivel_ferramenta('planilha-mae') >= 1);
revoke insert, update, delete on public.pares_distintos from authenticated;
revoke insert, delete on public.config_duplicados from authenticated;

-- ---------------------------------------------------------------------
-- Pontuação de um par: p (edital novo, jsonb) contra e (edital da base).
-- Mesma regra de pontuarPar() no navegador (o teste de banco compara).
-- ---------------------------------------------------------------------
create or replace function public.pontuar_duplicidade(p jsonb, e public.editais, c public.config_duplicados)
returns table (pontos int, sinais jsonb)
language plpgsql stable set search_path = public, extensions as $$
declare
  w jsonb := c.pesos;
  s jsonb := '{}';
  total numeric := 0;
  v_pts numeric;
  v_sim real;
  v_site text := public.chave_url(p ->> 'site');
  v_dom text := nullif(split_part(split_part(coalesce(v_site, ''), '/', 1), '?', 1), '');
  v_dead date := nullif(p ->> 'deadline', '')::date;
  v_cont boolean := coalesce((p ->> 'prazo_continuo')::boolean, false);
  v_valor numeric := coalesce(nullif(p ->> 'trt_maior_valor', '')::numeric, nullif(p ->> 'valor_maximo', '')::numeric);
  v_valor_e numeric := coalesce(e.trt_maior_valor, e.valor_maximo);
  v_desc text := lower(left(coalesce(p ->> 'descricao', ''), 600));
  v_desc_e text := lower(left(coalesce(e.descricao, ''), 600));
  v_contato text := nullif(lower(trim(coalesce(p ->> 'contato', ''))), '');
  v_hub text := nullif(lower(trim(coalesce(p ->> 'hub', ''))), '');
  v_tnorm text := public.normalizar_titulo(p ->> 'titulo');
begin
  -- título: 0 pontos até 50% de semelhança, peso cheio a partir de 90%
  if v_tnorm is not null and e.titulo_norm is not null then
    v_sim := similarity(v_tnorm, e.titulo_norm);
    v_pts := (w ->> 'titulo')::numeric * least(1, greatest(0, (v_sim - 0.5) / 0.4));
    if v_pts > 0 then
      total := total + v_pts;
      s := s || jsonb_build_object('titulo', jsonb_build_object('pontos', round(v_pts), 'similaridade', round(v_sim::numeric, 2)));
    end if;
  end if;
  -- site (mesma URL normalizada) ou, mais fraco, mesmo domínio
  if v_site is not null and v_site = e.chave_site then
    total := total + (w ->> 'site')::numeric;
    s := s || jsonb_build_object('site', jsonb_build_object('pontos', (w ->> 'site')::int));
  elsif v_dom is not null and v_dom = e.dominio then
    total := total + (w ->> 'dominio')::numeric;
    s := s || jsonb_build_object('dominio', jsonb_build_object('pontos', (w ->> 'dominio')::int));
  end if;
  -- mesmo PDF
  if exists (
    select 1 from jsonb_array_elements_text(coalesce(p -> 'pdf_urls', '[]')) x, unnest(e.pdf_urls) y
     where public.chave_url(x) = public.chave_url(y)) then
    total := total + (w ->> 'pdf')::numeric;
    s := s || jsonb_build_object('pdf', jsonb_build_object('pontos', (w ->> 'pdf')::int));
  end if;
  -- mesmo contato
  if v_contato is not null and v_contato = lower(trim(e.contato)) then
    total := total + (w ->> 'contato')::numeric;
    s := s || jsonb_build_object('contato', jsonb_build_object('pontos', (w ->> 'contato')::int));
  end if;
  -- prazo igual (cheio) ou até 3 dias de diferença / ambos contínuos (metade)
  if v_dead is not null and e.deadline is not null and v_dead = e.deadline then
    v_pts := (w ->> 'prazo')::numeric;
  elsif (v_dead is not null and e.deadline is not null and abs(v_dead - e.deadline) <= 3) or (v_cont and e.prazo_continuo) then
    v_pts := (w ->> 'prazo')::numeric / 2;
  else
    v_pts := 0;
  end if;
  if v_pts > 0 then
    total := total + v_pts;
    s := s || jsonb_build_object('prazo', jsonb_build_object('pontos', round(v_pts)));
  end if;
  -- mesmo valor
  if v_valor is not null and v_valor_e is not null and v_valor = v_valor_e then
    total := total + (w ->> 'valor')::numeric;
    s := s || jsonb_build_object('valor', jsonb_build_object('pontos', (w ->> 'valor')::int));
  end if;
  -- descrição parecida (0 até 40%, cheio a partir de 80%)
  if length(v_desc) >= 30 and length(v_desc_e) >= 30 then
    v_sim := similarity(v_desc, v_desc_e);
    v_pts := (w ->> 'descricao')::numeric * least(1, greatest(0, (v_sim - 0.4) / 0.4));
    if v_pts > 0 then
      total := total + v_pts;
      s := s || jsonb_build_object('descricao', jsonb_build_object('pontos', round(v_pts), 'similaridade', round(v_sim::numeric, 2)));
    end if;
  end if;
  -- mesmo hub
  if v_hub is not null and v_hub = lower(trim(e.hub)) then
    total := total + (w ->> 'hub')::numeric;
    s := s || jsonb_build_object('hub', jsonb_build_object('pontos', (w ->> 'hub')::int));
  end if;

  pontos := least(100, round(total))::int;
  sinais := s;
  return next;
end $$;

-- Candidatos para cada item: mesmo site, título parecido (índice trigram) ou mesmo contato; depois pontua.
-- p_itens: [{ "idx": 0, "titulo": ..., "site": ..., ..., "ignorar_id": "<id ao editar>" }]
drop function if exists public.detectar_duplicados(jsonb);
create function public.detectar_duplicados(p_itens jsonb)
returns table (idx int, original_id uuid, original_titulo text, pontos int, nivel text, sinais jsonb)
language sql stable security invoker set search_path = public, extensions as $$
  with itens as (
    select (i ->> 'idx')::int as idx, i as item, public.chave_url(i ->> 'site') as chave,
           public.normalizar_titulo(i ->> 'titulo') as tnorm, nullif(i ->> 'ignorar_id', '')::uuid as ignorar,
           nullif(lower(trim(coalesce(i ->> 'contato', ''))), '') as contato
      from jsonb_array_elements(p_itens) i
  )
  select it.idx, x.id, x.titulo, x.pontos,
         case when x.pontos >= c.limite_alto then 'alto' else 'possivel' end, x.sinais
    from itens it
    cross join public.config_duplicados c
    cross join lateral (
      select e.id, e.titulo, sc.pontos, sc.sinais
        from public.editais e
        cross join lateral public.pontuar_duplicidade(it.item, e, c) sc
       where (e.chave_site = it.chave or e.titulo_norm % it.tnorm or lower(trim(e.contato)) = it.contato)
         and e.id is distinct from it.ignorar
         and not exists (
           select 1 from public.pares_distintos pd
            where it.ignorar is not null and pd.a = least(e.id, it.ignorar) and pd.b = greatest(e.id, it.ignorar))
         and sc.pontos >= c.limite_aviso
       order by sc.pontos desc
       limit 3
    ) x
   where c.id = 1
   order by it.idx, x.pontos desc
$$;

-- Varre a base inteira: pares já existentes com pontuação de aviso viram candidatos na aba Duplicados.
create or replace function public.varrer_duplicados()
returns int language plpgsql security invoker set search_path = public, extensions as $$
declare
  c public.config_duplicados;
  r record;
  v int := 0;
begin
  if public.nivel_ferramenta('planilha-mae') < 2 then
    raise exception 'Varrer duplicados exige nível operador.' using errcode = '42501';
  end if;
  select * into c from public.config_duplicados where id = 1;
  for r in
    select a.id as a_id, b.id as b_id, to_jsonb(b) as dados, sc.pontos, sc.sinais
      from public.editais a
      join public.editais b
        on (b.created_at, b.id) > (a.created_at, a.id)
       and (b.chave_site = a.chave_site or b.titulo_norm % a.titulo_norm)
      cross join lateral public.pontuar_duplicidade(to_jsonb(b), a, c) sc
     where sc.pontos >= c.limite_aviso
       and not exists (select 1 from public.pares_distintos pd where pd.a = least(a.id, b.id) and pd.b = greatest(a.id, b.id))
       and not exists (
         select 1 from public.editais_duplicados d
          where d.decisao = 'pendente'
            and ((d.candidato_id = b.id and d.original_id = a.id) or (d.candidato_id = a.id and d.original_id = b.id)))
  loop
    insert into public.editais_duplicados (dados, candidato_id, original_id, motivo, pontos, sinais)
    values (r.dados, r.b_id, r.a_id, 'varredura', r.pontos, r.sinais);
    v := v + 1;
  end loop;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Decisão sobre um candidato (operador e acima; linhas protegidas exigem líder e acima).
--   mesclar   : grava no original os campos de p_mesclado; se o candidato já estava na base, ele é apagado
--   manter    : "não é o mesmo": mantém os dois e não acusa mais o par (p_vincular liga como ciclo do original)
--   descartar : candidato novo é descartado; se já estava na base, é apagado
-- ---------------------------------------------------------------------
drop function if exists public.decidir_duplicado(uuid, text, jsonb);
create function public.decidir_duplicado(p_id uuid, p_decisao text, p_mesclado jsonb default null, p_vincular boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  d public.editais_duplicados;
  v_nivel int := public.nivel_ferramenta('planilha-mae');
  v_novo uuid;
  v_outro uuid;
begin
  if v_nivel < 2 then
    raise exception 'Tratar duplicados exige nível operador.' using errcode = '42501';
  end if;
  select * into d from public.editais_duplicados where id = p_id for update;
  if d.id is null or d.decisao <> 'pendente' then
    raise exception 'Candidato não encontrado ou já decidido.';
  end if;
  if d.candidato_id is not null and p_decisao in ('mesclar', 'descartar') and v_nivel < 3
     and exists (select 1 from public.editais where id = d.candidato_id and protegido) then
    raise exception 'O candidato é uma linha protegida: só líder e acima apagam.' using errcode = '42501';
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
    if d.candidato_id is null then
      v_novo := public.inserir_edital_json(d.dados, d.import_batch_id, case when p_vincular then d.original_id end);
    else
      v_novo := d.candidato_id;
      if p_vincular then
        update public.editais set parent_id = d.original_id where id = d.candidato_id;
      end if;
    end if;
    if d.original_id is not null then
      insert into public.pares_distintos (a, b, decidido_por)
      values (least(v_novo, d.original_id), greatest(v_novo, d.original_id), public.minha_pessoa_id())
      on conflict do nothing;
    end if;
  elsif p_decisao <> 'descartar' then
    raise exception 'Decisão inválida: %', p_decisao;
  end if;

  update public.editais_duplicados
     set decisao = case p_decisao when 'mesclar' then 'mesclado' when 'manter' then 'mantido' else 'descartado' end,
         edital_criado_id = case when p_decisao = 'manter' and d.candidato_id is null then v_novo end,
         decidido_por = public.minha_pessoa_id(),
         decidido_em = now()
   where id = p_id;

  -- Candidato que já estava na base e foi mesclado/descartado sai da base; outros pares dele são encerrados.
  if d.candidato_id is not null and p_decisao in ('mesclar', 'descartar') then
    v_outro := d.candidato_id;
    update public.editais_duplicados
       set decisao = 'descartado', decidido_por = public.minha_pessoa_id(), decidido_em = now()
     where decisao = 'pendente' and (candidato_id = v_outro or original_id = v_outro);
    delete from public.editais where id = v_outro;
  end if;
  return v_novo;
end $$;

revoke execute on function public.varrer_duplicados() from public, anon;
revoke execute on function public.decidir_duplicado(uuid, text, jsonb, boolean) from public, anon;
revoke execute on function public.detectar_duplicados(jsonb) from public, anon;
grant execute on function public.varrer_duplicados(), public.decidir_duplicado(uuid, text, jsonb, boolean),
  public.detectar_duplicados(jsonb) to authenticated;
