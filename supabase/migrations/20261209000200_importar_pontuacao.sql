-- Importador guarda a pontuação dos candidatos a duplicado e liga os repetidos do próprio arquivo
-- à linha que entrou (original_pos = posição em p_editais).
create or replace function public.importar_editais(
  p_arquivo text, p_perfil text, p_total int, p_editais jsonb, p_duplicados jsonb, p_rejeicoes jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_lote uuid;
  v_ids uuid[] := '{}';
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
    v_ids := v_ids || public.inserir_edital_json(v_item, v_lote);
  end loop;

  insert into public.editais_duplicados (dados, original_id, motivo, similaridade, pontos, sinais, import_batch_id)
  select d -> 'dados',
         coalesce(nullif(d ->> 'original_id', '')::uuid, v_ids[(d ->> 'original_pos')::int + 1]),
         d ->> 'motivo', (d ->> 'similaridade')::real, (d ->> 'pontos')::int, d -> 'sinais', v_lote
    from jsonb_array_elements(p_duplicados) d;
  return v_lote;
end $$;
