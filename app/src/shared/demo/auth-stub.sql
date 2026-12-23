-- Équivalent minimal du schéma auth de Supabase, pour le mode démo
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  phone text,
  raw_user_meta_data jsonb default '{}'
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
-- Rôle de l'appel (comme Supabase) : sans utilisateur, la base locale agit comme le serveur
create function auth.role() returns text language sql stable as
  $$ select case when nullif(current_setting('request.jwt.claim.sub', true), '') is null then 'service_role' else 'authenticated' end $$;
grant execute on function auth.role() to anon, authenticated;
