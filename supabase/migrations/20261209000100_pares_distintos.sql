-- "Não é o mesmo edital": registra o par para o detector não acusar de novo (operador e acima).
create or replace function public.marcar_distintos(p_a uuid, p_b uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.nivel_ferramenta('planilha-mae') < 2 then
    raise exception 'Exige nível operador na Planilha Mãe.' using errcode = '42501';
  end if;
  if p_a = p_b then return; end if;
  insert into public.pares_distintos (a, b, decidido_por)
  values (least(p_a, p_b), greatest(p_a, p_b), public.minha_pessoa_id())
  on conflict do nothing;
end $$;
revoke execute on function public.marcar_distintos(uuid, uuid) from public, anon;
grant execute on function public.marcar_distintos(uuid, uuid) to authenticated;
