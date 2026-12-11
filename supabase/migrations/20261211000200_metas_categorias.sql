-- Metas por categoria (editais, submissões, posts, relatórios...) com progresso lançado
-- pela liderança. Substitui o indicador fixo de metas_pessoa (tabela ainda vazia).

-- ---------------------------------------------------------------------
-- Categorias. `automatica` indica que o realizado vem do sistema (hoje só
-- 'editais_manuais'); nas demais o progresso é lançado à mão.
-- ---------------------------------------------------------------------
create table public.categorias_meta (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null unique check (length(trim(nome)) between 1 and 60),
  automatica text check (automatica in ('editais_manuais')),
  ativa      boolean not null default true,
  posicao    int not null default 0,
  created_at timestamptz not null default now()
);
create trigger auditoria after insert or update or delete on public.categorias_meta
  for each row execute function public.tg_auditoria();

insert into public.categorias_meta (nome, automatica, posicao) values
  ('Editais', 'editais_manuais', 1),
  ('Submissões', null, 2),
  ('Posts', null, 3),
  ('Relatórios', null, 4);

alter table public.categorias_meta enable row level security;
create policy categorias_meta_select on public.categorias_meta for select to authenticated
  using (public.usuario_ativo());
create policy categorias_meta_escrita on public.categorias_meta for all to authenticated
  using (public.acesso_total()) with check (public.acesso_total());

-- ---------------------------------------------------------------------
-- Quem lança metas e progresso de uma pessoa: líder de equipe em diante
-- (nível 3 numa equipe da pessoa; direção/PM/admin do sistema em todas).
-- Ninguém mexe nas próprias metas, salvo acesso total.
-- ---------------------------------------------------------------------
create or replace function public.lidera_pessoa(p_pessoa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.acesso_total()
    or (p_pessoa is distinct from public.minha_pessoa_id() and (
      coalesce(public.meu_cargo() in ('diretor', 'pm'), false)
      or exists (select 1 from public.equipe_membros m
                  where m.pessoa_id = p_pessoa and public.meu_nivel(m.equipe_id) >= 3)
    ))
$$;
revoke execute on function public.lidera_pessoa(uuid) from public, anon;
grant execute on function public.lidera_pessoa(uuid) to authenticated;

-- Metas: troca o indicador fixo pela categoria.
drop policy metas_pessoa_select on public.metas_pessoa;
drop policy metas_pessoa_insert on public.metas_pessoa;
drop policy metas_pessoa_update on public.metas_pessoa;
drop policy metas_pessoa_delete on public.metas_pessoa;
delete from public.metas_pessoa;
alter table public.metas_pessoa drop constraint if exists metas_pessoa_pessoa_id_indicador_vigente_desde_key;
alter table public.metas_pessoa drop column indicador;
alter table public.metas_pessoa add column categoria_id uuid not null references public.categorias_meta (id) on delete cascade;
alter table public.metas_pessoa add constraint metas_pessoa_unica unique (pessoa_id, categoria_id, vigente_desde);

create policy metas_pessoa_select on public.metas_pessoa for select to authenticated
  using (public.acompanha(pessoa_id) or public.lidera_pessoa(pessoa_id));
create policy metas_pessoa_escrita on public.metas_pessoa for all to authenticated
  using (public.lidera_pessoa(pessoa_id)) with check (public.lidera_pessoa(pessoa_id));

-- Progresso lançado à mão (quantidade pode ser negativa para corrigir).
create table public.metas_progresso (
  id           uuid primary key default gen_random_uuid(),
  pessoa_id    uuid not null references public.pessoas (id) on delete cascade,
  categoria_id uuid not null references public.categorias_meta (id) on delete cascade,
  dia          date not null default public.hoje_sp(),
  quantidade   int not null check (quantidade <> 0),
  observacao   text check (length(observacao) <= 300),
  criado_por   uuid references public.pessoas (id) on delete set null default public.minha_pessoa_id(),
  created_at   timestamptz not null default now()
);
create index metas_progresso_pessoa_idx on public.metas_progresso (pessoa_id, dia);
create trigger auditoria after insert or update or delete on public.metas_progresso
  for each row execute function public.tg_auditoria();

alter table public.metas_progresso enable row level security;
create policy metas_progresso_select on public.metas_progresso for select to authenticated
  using (public.acompanha(pessoa_id) or public.lidera_pessoa(pessoa_id));
create policy metas_progresso_insert on public.metas_progresso for insert to authenticated
  with check (public.lidera_pessoa(pessoa_id) and criado_por = public.minha_pessoa_id());
create policy metas_progresso_delete on public.metas_progresso for delete to authenticated
  using (public.lidera_pessoa(pessoa_id));
