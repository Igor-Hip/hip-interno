-- Fase 4: manuais. Por decisão do Igor (03/12), manual = arquivo anexado (a HIP já tem os arquivos);
-- quem anexa e edita: coordenação, PM, direção e admin.

create type public.situacao_manual as enum ('rascunho', 'publicado', 'arquivado');

create table public.manuais (
  id              uuid primary key default gen_random_uuid(),
  titulo          text not null check (length(trim(titulo)) between 1 and 200),
  resumo          text not null default '' check (length(resumo) <= 2000),
  tags            text[] not null default '{}',
  situacao        public.situacao_manual not null default 'publicado',
  obrigatorio     boolean not null default false,
  versao          int not null default 1,
  arquivo_caminho text not null,
  arquivo_nome    text not null,
  arquivo_tipo    text,
  arquivo_tamanho bigint,
  responsavel_id  uuid references public.pessoas (id) on delete set null,
  criado_por      uuid references public.pessoas (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Onde o manual aparece. Um manual pode ter vários escopos.
create table public.manual_escopos (
  id         uuid primary key default gen_random_uuid(),
  manual_id  uuid not null references public.manuais (id) on delete cascade,
  tipo       text not null check (tipo in ('geral', 'equipe', 'ferramenta')),
  equipe_id  uuid references public.equipes (id) on delete cascade,
  ferramenta text,
  check ((tipo = 'geral' and equipe_id is null and ferramenta is null)
      or (tipo = 'equipe' and equipe_id is not null and ferramenta is null)
      or (tipo = 'ferramenta' and ferramenta is not null and equipe_id is null))
);
create unique index manual_escopos_unico
  on public.manual_escopos (manual_id, tipo, coalesce(equipe_id::text, ''), coalesce(ferramenta, ''));

create table public.manual_versoes (
  id              uuid primary key default gen_random_uuid(),
  manual_id       uuid not null references public.manuais (id) on delete cascade,
  versao          int not null,
  arquivo_caminho text not null,
  arquivo_nome    text not null,
  arquivo_tipo    text,
  arquivo_tamanho bigint,
  enviado_por     uuid references public.pessoas (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (manual_id, versao)
);

create table public.manual_favoritos (
  pessoa_id  uuid not null references public.pessoas (id) on delete cascade default public.minha_pessoa_id(),
  manual_id  uuid not null references public.manuais (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (pessoa_id, manual_id)
);

-- "Li e entendi" vale por versão: um arquivo novo pede nova confirmação.
create table public.manual_leituras (
  pessoa_id     uuid not null references public.pessoas (id) on delete cascade default public.minha_pessoa_id(),
  manual_id     uuid not null references public.manuais (id) on delete cascade,
  versao        int not null,
  confirmado_em timestamptz not null default now(),
  primary key (pessoa_id, manual_id, versao)
);

-- ---------------------------------------------------------------------
-- Regras
-- ---------------------------------------------------------------------
create or replace function public.escreve_manuais()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_cargo() in ('coordenador', 'pm', 'diretor', 'admin'), false) and public.usuario_ativo()
$$;

create or replace function public.ve_manual(p_manual uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.escreve_manuais() or (
    public.usuario_ativo()
    and exists (select 1 from public.manuais m where m.id = p_manual and m.situacao = 'publicado')
    and exists (
      select 1 from public.manual_escopos s
       where s.manual_id = p_manual
         and (s.tipo = 'geral'
              or (s.tipo = 'equipe' and public.meu_nivel(s.equipe_id) >= 1)
              or (s.tipo = 'ferramenta' and public.nivel_ferramenta(s.ferramenta) >= 1))
    )
  )
$$;

create or replace function public.tg_manuais_antes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.criado_por := coalesce(public.minha_pessoa_id(), new.criado_por);
    new.responsavel_id := coalesce(new.responsavel_id, new.criado_por);
    new.versao := 1;
  elsif new.arquivo_caminho is distinct from old.arquivo_caminho then
    new.versao := old.versao + 1;
  else
    new.versao := old.versao;
  end if;
  new.tags := array(select distinct trim(t) from unnest(new.tags) t where trim(t) <> '');
  return new;
end $$;
create trigger antes before insert or update on public.manuais
  for each row execute function public.tg_manuais_antes();
create trigger updated_at before update on public.manuais for each row execute function public.tg_updated_at();

-- Cada arquivo enviado vira uma versão (histórico com restauração).
create or replace function public.tg_manuais_versao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.arquivo_caminho is distinct from old.arquivo_caminho then
    insert into public.manual_versoes (manual_id, versao, arquivo_caminho, arquivo_nome, arquivo_tipo, arquivo_tamanho, enviado_por)
    values (new.id, new.versao, new.arquivo_caminho, new.arquivo_nome, new.arquivo_tipo, new.arquivo_tamanho, public.minha_pessoa_id())
    on conflict (manual_id, versao) do nothing;
  end if;
  return new;
end $$;
create trigger versao after insert or update on public.manuais
  for each row execute function public.tg_manuais_versao();
create trigger auditoria after insert or update or delete on public.manuais
  for each row execute function public.tg_auditoria();

-- ---------------------------------------------------------------------
-- Privilégios e RLS
-- ---------------------------------------------------------------------
revoke insert, update, delete on public.manual_versoes from authenticated;
revoke update on public.manual_leituras, public.manual_favoritos from authenticated;

alter table public.manuais enable row level security;
alter table public.manual_escopos enable row level security;
alter table public.manual_versoes enable row level security;
alter table public.manual_favoritos enable row level security;
alter table public.manual_leituras enable row level security;

create policy manuais_select on public.manuais for select to authenticated using (public.ve_manual(id));
create policy manuais_insert on public.manuais for insert to authenticated with check (public.escreve_manuais());
create policy manuais_update on public.manuais for update to authenticated
  using (public.escreve_manuais()) with check (public.escreve_manuais());
create policy manuais_delete on public.manuais for delete to authenticated using (public.escreve_manuais());

-- Coordenador só põe manual no espaço das equipes que coordena.
create policy escopos_select on public.manual_escopos for select to authenticated using (public.ve_manual(manual_id));
create policy escopos_insert on public.manual_escopos for insert to authenticated
  with check (public.escreve_manuais() and (tipo <> 'equipe' or public.pode_conceder(equipe_id)));
create policy escopos_delete on public.manual_escopos for delete to authenticated
  using (public.escreve_manuais() and (tipo <> 'equipe' or public.pode_conceder(equipe_id)));

create policy versoes_select on public.manual_versoes for select to authenticated using (public.escreve_manuais());

create policy favoritos_select on public.manual_favoritos for select to authenticated
  using (pessoa_id = public.minha_pessoa_id());
create policy favoritos_insert on public.manual_favoritos for insert to authenticated
  with check (pessoa_id = public.minha_pessoa_id() and public.ve_manual(manual_id));
create policy favoritos_delete on public.manual_favoritos for delete to authenticated
  using (pessoa_id = public.minha_pessoa_id());

create policy leituras_select on public.manual_leituras for select to authenticated
  using (pessoa_id = public.minha_pessoa_id() or public.escreve_manuais());
create policy leituras_insert on public.manual_leituras for insert to authenticated
  with check (pessoa_id = public.minha_pessoa_id() and public.ve_manual(manual_id));

-- Arquivos: bucket privado "manuais", caminho <manual_id>/<arquivo>.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('manuais', 'manuais', false, 52428800)
    on conflict (id) do nothing;
    execute $p$
      create policy manuais_arquivo_select on storage.objects for select to authenticated
      using (bucket_id = 'manuais' and public.ve_manual(public.tarefa_do_anexo(name)))
    $p$;
    execute $p$
      create policy manuais_arquivo_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'manuais' and public.escreve_manuais() and public.tarefa_do_anexo(name) is not null)
    $p$;
    execute $p$
      create policy manuais_arquivo_delete on storage.objects for delete to authenticated
      using (bucket_id = 'manuais' and public.escreve_manuais())
    $p$;
  end if;
end $$;
