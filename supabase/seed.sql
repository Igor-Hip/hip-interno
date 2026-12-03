-- =====================================================================
-- Seed do organograma aprovado da HIP. Idempotente: pode rodar várias vezes.
-- Sem e-mails nem senhas: cada pessoa ganha login quando a solicitação dela
-- for aprovada (vinculando a esta pessoa) ou pelo script de admin.
-- =====================================================================

-- Equipes de teste do Kanban antigo, substituídas pelas equipes oficiais.
delete from public.equipes where nome in ('Comercial', 'Operações');

insert into public.pessoas (id, nome, cargo, cor) values
  ('00000000-0000-4000-a000-000000000001', 'Bianca',    'diretor',     '#8A67D0'),
  ('00000000-0000-4000-a000-000000000002', 'Cristian',  'pm',          '#3F78CC'),
  ('00000000-0000-4000-a000-000000000003', 'Igor',      'coordenador', '#E58A45'),
  ('00000000-0000-4000-a000-000000000004', 'Bia',       'coordenador', '#D4619A'),
  ('00000000-0000-4000-a000-000000000005', 'Thiago',    'lider',       null),
  ('00000000-0000-4000-a000-000000000006', 'Ítalo',     'lider',       null),
  ('00000000-0000-4000-a000-000000000007', 'Caio',      'lider',       null),
  ('00000000-0000-4000-a000-000000000008', 'Giovana',   'membro',      null),
  ('00000000-0000-4000-a000-000000000009', 'Eduardo',   'membro',      null),
  ('00000000-0000-4000-a000-00000000000a', 'Amanda',    'membro',      null),
  ('00000000-0000-4000-a000-00000000000b', 'Bruno',     'membro',      null),
  ('00000000-0000-4000-a000-00000000000c', 'Pedro',     'membro',      null)
on conflict (id) do nothing;

insert into public.equipes (id, slug, nome, descricao, cor, lider_id, ordem) values
  ('00000000-0000-4000-b000-000000000001', 'tech',        'Tech',                       'Desenvolvimento e infraestrutura do sistema e da plataforma.', '#234993', '00000000-0000-4000-a000-000000000005', 1),
  ('00000000-0000-4000-b000-000000000002', 'dados',       'Dados',                      'Planilha Mãe, scrapers e qualidade da base de editais.',       '#26B4D3', '00000000-0000-4000-a000-000000000006', 2),
  ('00000000-0000-4000-b000-000000000003', 'marketing',   'Marketing',                  'Comunicação, conteúdo e presença digital.',                    '#F59E0B', '00000000-0000-4000-a000-000000000007', 3),
  ('00000000-0000-4000-b000-000000000004', 'adm-comercial','Administração e Comercial', 'Rotinas administrativas, parcerias e vendas.',                  '#34A853', '00000000-0000-4000-a000-000000000004', 4),
  ('00000000-0000-4000-b000-000000000005', 'rh',          'Recursos Humanos',           'Pessoas, contratação e desenvolvimento.',                      '#0F766E', '00000000-0000-4000-a000-000000000004', 5)
on conflict (id) do nothing;

-- Coordenação: Igor (Tech, Dados, Marketing), Bia (Adm. e Comercial, RH).
insert into public.equipe_coordenadores (equipe_id, pessoa_id) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000003'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000003'),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000003'),
  ('00000000-0000-4000-b000-000000000004', '00000000-0000-4000-a000-000000000004'),
  ('00000000-0000-4000-b000-000000000005', '00000000-0000-4000-a000-000000000004')
on conflict do nothing;

-- Membros (o líder também é membro da equipe).
insert into public.equipe_membros (equipe_id, pessoa_id) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000005'), -- Tech: Thiago
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000006'), -- Dados: Ítalo
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000007'), -- Marketing: Caio
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000008'), -- Marketing: Giovana
  ('00000000-0000-4000-b000-000000000004', '00000000-0000-4000-a000-000000000004'), -- Adm: Bia
  ('00000000-0000-4000-b000-000000000005', '00000000-0000-4000-a000-000000000004')  -- RH: Bia
on conflict do nothing;

-- Padrão: operador na própria equipe, sem acesso nas demais.
insert into public.acessos_equipe (pessoa_id, equipe_id, nivel)
select pessoa_id, equipe_id, 'operador' from public.equipe_membros
on conflict do nothing;

-- Hierarquia: Direção > PM > Coordenação > Líder > Membro.
insert into public.hierarquia (pessoa_id, tipo, superior_id) values
  ('00000000-0000-4000-a000-000000000002', 'lider_direto', '00000000-0000-4000-a000-000000000001'), -- Cristian → Bianca
  ('00000000-0000-4000-a000-000000000003', 'lider_direto', '00000000-0000-4000-a000-000000000002'), -- Igor → Cristian
  ('00000000-0000-4000-a000-000000000004', 'lider_direto', '00000000-0000-4000-a000-000000000002'), -- Bia → Cristian
  ('00000000-0000-4000-a000-000000000005', 'coordenador',  '00000000-0000-4000-a000-000000000003'), -- Thiago → Igor
  ('00000000-0000-4000-a000-000000000006', 'coordenador',  '00000000-0000-4000-a000-000000000003'), -- Ítalo → Igor
  ('00000000-0000-4000-a000-000000000007', 'coordenador',  '00000000-0000-4000-a000-000000000003'), -- Caio → Igor
  ('00000000-0000-4000-a000-000000000008', 'lider_direto', '00000000-0000-4000-a000-000000000007'), -- Giovana → Caio
  ('00000000-0000-4000-a000-000000000008', 'coordenador',  '00000000-0000-4000-a000-000000000003')  -- Giovana → Igor
on conflict do nothing;

-- Ferramentas montadas: Dados começa com a Planilha Mãe e o importador de CSV.
insert into public.espaco_ferramentas (equipe_id, ferramenta, ordem) values
  ('00000000-0000-4000-b000-000000000002', 'planilha-mae', 0),
  ('00000000-0000-4000-b000-000000000002', 'importador-csv', 1),
  ('00000000-0000-4000-b000-000000000002', 'paineis-looker', 2)
on conflict do nothing;
