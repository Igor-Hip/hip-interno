-- Sem semelhança de conteúdo (título, descrição ou PDF), o par fica no máximo como "possível":
-- mesmo site de listagem + contato + prazo não bastam para "muito provável". Igual a pontuarPar().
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

  if not (s ? 'titulo' or s ? 'descricao' or s ? 'pdf') then
    total := least(total, c.limite_alto - 1);
  end if;

  pontos := least(100, round(total))::int;
  sinais := s;
  return next;
end $$;
