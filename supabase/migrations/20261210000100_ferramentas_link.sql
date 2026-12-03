-- Ferramentas cadastradas pela equipe: um link externo que o botão "Abrir" leva.
-- Quem tem acesso à equipe vê; líder e acima (nível gestão na equipe) cadastram, editam e removem.
create table public.ferramentas_link (
  id         uuid primary key default gen_random_uuid(),
  equipe_id  uuid not null references public.equipes (id) on delete cascade,
  nome       text not null check (length(trim(nome)) between 1 and 80),
  descricao  text not null default '' check (length(descricao) <= 300),
  url        text not null check (url ~ '^https?://[^\s]+$' and length(url) <= 2000),
  ordem      int not null default 0,
  criado_por uuid references public.pessoas (id) on delete set null default public.minha_pessoa_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ferramentas_link (equipe_id, ordem);
create trigger updated_at before update on public.ferramentas_link for each row execute function public.tg_updated_at();
create trigger auditoria after insert or update or delete on public.ferramentas_link for each row execute function public.tg_auditoria();

alter table public.ferramentas_link enable row level security;
create policy flink_select on public.ferramentas_link for select to authenticated using (public.meu_nivel(equipe_id) >= 1);
create policy flink_insert on public.ferramentas_link for insert to authenticated with check (public.meu_nivel(equipe_id) >= 3);
create policy flink_update on public.ferramentas_link for update to authenticated
  using (public.meu_nivel(equipe_id) >= 3) with check (public.meu_nivel(equipe_id) >= 3);
create policy flink_delete on public.ferramentas_link for delete to authenticated using (public.meu_nivel(equipe_id) >= 3);
