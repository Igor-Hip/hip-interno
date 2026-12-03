-- Painéis do Looker Studio embutidos no espaço da equipe (ferramenta "paineis-looker").
-- Só aparecem em equipes que montaram a ferramenta. Leitor vê; operador e acima cadastram.
create table public.paineis_looker (
  id         uuid primary key default gen_random_uuid(),
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  titulo     text not null check (length(trim(titulo)) between 1 and 120),
  -- só o endereço de incorporação do Looker Studio (nada de sites quaisquer dentro do sistema)
  url        text not null check (url ~ '^https://lookerstudio\.google\.com/embed/'),
  ordem      int not null default 0,
  criado_por uuid references public.pessoas (id) on delete set null default public.minha_pessoa_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.paineis_looker (equipe_id, ordem);
create trigger updated_at before update on public.paineis_looker for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.paineis_looker for each row execute function public.tg_auditoria();

create or replace function public.paineis_montados(p_equipe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.espaco_ferramentas where equipe_id = p_equipe and ferramenta = 'paineis-looker')
$$;

alter table public.paineis_looker enable row level security;
create policy paineis_select on public.paineis_looker for select to authenticated
  using (public.meu_nivel(equipe_id) >= 1 and public.paineis_montados(equipe_id));
create policy paineis_insert on public.paineis_looker for insert to authenticated
  with check (public.meu_nivel(equipe_id) >= 2 and public.paineis_montados(equipe_id));
create policy paineis_update on public.paineis_looker for update to authenticated
  using (public.meu_nivel(equipe_id) >= 2 and public.paineis_montados(equipe_id))
  with check (public.meu_nivel(equipe_id) >= 2 and public.paineis_montados(equipe_id));
create policy paineis_delete on public.paineis_looker for delete to authenticated
  using (public.meu_nivel(equipe_id) >= 2 and public.paineis_montados(equipe_id));

-- Dados já começa com a ferramenta montada.
insert into public.espaco_ferramentas (equipe_id, ferramenta, ordem)
select id, 'paineis-looker', 2 from public.equipes where slug = 'dados'
on conflict do nothing;
