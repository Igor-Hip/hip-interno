-- Desempenho com a base real (~2.900 editais):
-- 1) políticas de editais avaliam o nível uma vez por consulta (subselect), não uma vez por linha;
-- 2) detector busca candidatos só pelos índices (site, título trigram, contato) e pontua só esses.
drop policy editais_select on public.editais;
drop policy editais_insert on public.editais;
drop policy editais_update on public.editais;
drop policy editais_delete on public.editais;
create policy editais_select on public.editais for select to authenticated using ((select public.nivel_ferramenta('planilha-mae')) >= 1);
create policy editais_insert on public.editais for insert to authenticated with check ((select public.nivel_ferramenta('planilha-mae')) >= 2);
create policy editais_update on public.editais for update to authenticated
  using ((select public.nivel_ferramenta('planilha-mae')) >= 2) with check ((select public.nivel_ferramenta('planilha-mae')) >= 2);
create policy editais_delete on public.editais for delete to authenticated using ((select public.nivel_ferramenta('planilha-mae')) >= 3);

create index if not exists editais_contato_norm on public.editais ((lower(trim(contato))));

create or replace function public.detectar_duplicados(p_itens jsonb)
returns table (idx int, original_id uuid, original_titulo text, pontos int, nivel text, sinais jsonb)
language sql stable security invoker set search_path = public, extensions as $$
  with itens as (
    select (i ->> 'idx')::int as idx, i as item, public.chave_url(i ->> 'site') as chave,
           public.normalizar_titulo(i ->> 'titulo') as tnorm, nullif(i ->> 'ignorar_id', '')::uuid as ignorar,
           nullif(lower(trim(coalesce(i ->> 'contato', ''))), '') as contato
      from jsonb_array_elements(p_itens) i
  ),
  candidatos as (
    select it.idx, e.id from itens it join public.editais e on e.chave_site = it.chave
    union
    select it.idx, e.id from itens it join public.editais e on e.titulo_norm % it.tnorm
    union
    select it.idx, e.id from itens it join public.editais e on lower(trim(e.contato)) = it.contato
  )
  select it.idx, x.id, x.titulo, x.pontos,
         case when x.pontos >= c.limite_alto then 'alto' else 'possivel' end, x.sinais
    from itens it
    cross join public.config_duplicados c
    cross join lateral (
      select e.id, e.titulo, sc.pontos, sc.sinais
        from candidatos ca
        join public.editais e on e.id = ca.id
        cross join lateral public.pontuar_duplicidade(it.item, e, c) sc
       where ca.idx = it.idx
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
