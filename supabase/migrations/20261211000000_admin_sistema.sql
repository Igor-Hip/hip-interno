-- "Admin do sistema" separado do cargo: quem desenvolve/administra o sistema tem acesso total
-- (equipes, acessos, administração) sem mudar a posição no organograma.
alter table public.pessoas add column admin_sistema boolean not null default false;

create or replace function public.sou_admin_sistema()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select admin_sistema from public.pessoas
                    where user_id = auth.uid() and situacao <> 'desligado'), false)
$$;

-- Acesso total: cargo de direção/PM/admin ou admin do sistema.
create or replace function public.acesso_total()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('admin', 'diretor', 'pm'), false) or public.sou_admin_sistema()
$$;

create or replace function public.nivel_rank(p_pessoa uuid, p_equipe uuid)
returns int language sql stable security definer set search_path = public as $$
  select case
    when p.id is null or p.situacao = 'desligado' then 0
    when p.cargo in ('admin', 'diretor', 'pm') or p.admin_sistema then 3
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

-- Proteção de pessoas: admin_sistema só é alterado por outro admin do sistema, nunca em si mesmo.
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

  if (tg_op = 'INSERT' and new.admin_sistema) or (tg_op = 'UPDATE' and new.admin_sistema is distinct from old.admin_sistema) then
    if not public.sou_admin_sistema() or new.id = public.minha_pessoa_id() then
      raise exception 'Só outro admin do sistema altera essa marcação.' using errcode = '42501';
    end if;
  end if;

  if (tg_op = 'INSERT' or new.cargo is distinct from old.cargo)
     and new.cargo in ('admin', 'diretor', 'pm', 'coordenador')
     and not public.acesso_total() then
    raise exception 'Só direção, PM ou admin podem atribuir o cargo %.', new.cargo
      using errcode = '42501';
  end if;

  return new;
end $$;

-- Quem escreve manuais: coordenação, PM, direção, admin (cargo ou do sistema).
create or replace function public.escreve_manuais()
returns boolean language sql stable security definer set search_path = public as $$
  select (coalesce(public.meu_cargo() in ('coordenador', 'pm', 'diretor', 'admin'), false) or public.sou_admin_sistema())
         and public.usuario_ativo()
$$;

-- Login ligado a uma pessoa: a solicitação pendente dele deixa de fazer sentido.
create or replace function public.tg_fechar_solicitacao_ligada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and new.user_id is distinct from old.user_id then
    delete from public.solicitacoes_acesso where user_id = new.user_id and status = 'pendente';
  end if;
  return new;
end $$;
create trigger fechar_solicitacao_ligada after update of user_id on public.pessoas
  for each row execute function public.tg_fechar_solicitacao_ligada();

-- Desligar quem saiu: situação "desligado", sai das equipes e acessos, e o login é apagado.
-- A pessoa continua no histórico (tarefas, auditoria). Só acesso total; ninguém desliga a si mesmo.
create or replace function public.desligar_pessoa(p_pessoa uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if not public.acesso_total() then
    raise exception 'Só direção, PM ou admin do sistema desligam pessoas.' using errcode = '42501';
  end if;
  if p_pessoa = public.minha_pessoa_id() then
    raise exception 'Você não pode desligar a si mesmo.' using errcode = '42501';
  end if;
  select user_id into v_user from public.pessoas where id = p_pessoa;
  update public.pessoas set situacao = 'desligado', user_id = null, admin_sistema = false where id = p_pessoa;
  delete from public.acessos_equipe where pessoa_id = p_pessoa;
  delete from public.equipe_membros where pessoa_id = p_pessoa;
  delete from public.equipe_coordenadores where pessoa_id = p_pessoa;
  if v_user is not null then
    delete from auth.users where id = v_user;
  end if;
end $$;
revoke execute on function public.desligar_pessoa(uuid) from public, anon;
grant execute on function public.desligar_pessoa(uuid) to authenticated;

-- Igor: admin do sistema (desenvolvimento), continua Coordenador no organograma.
update public.pessoas set admin_sistema = true where usuario = 'igor';
