-- =====================================================================
-- Privilégios explícitos para os papéis da API do Supabase.
-- Projetos novos não concedem mais acesso automático às tabelas do schema
-- public. A segurança linha a linha continua toda na RLS; aqui só abrimos
-- a porta para quem está logado (authenticated) e para scripts (service_role).
-- Visitantes anônimos (anon) não recebem acesso a nenhuma tabela.
-- =====================================================================

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Auditoria: só leitura pela API; a escrita acontece por gatilhos/funções.
revoke insert, update, delete on public.audit_log from authenticated;
-- Solicitações: escrita só pelo gatilho de cadastro e pelas RPCs de decisão.
revoke insert, update, delete on public.solicitacoes_acesso from authenticated;
-- Função interna de auditoria não é chamável pela API.
revoke execute on function public.registrar_auditoria(text, text, text, jsonb) from public, anon, authenticated;

-- Tabelas e funções criadas pelas próximas migrações recebem o mesmo tratamento.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
