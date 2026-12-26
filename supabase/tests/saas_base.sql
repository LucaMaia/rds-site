-- Reprodução mínima do banco atual da RDS (o que a migração toca).
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create type public.property_status as enum ('CRIADO','PUBLICADO','PAUSADO','VENDIDO','ALUGADO');
create table public.profiles (id uuid primary key references auth.users(id), role text not null check (role in ('admin','consultor')), full_name text);
create table public.captors (id uuid primary key default gen_random_uuid(), name text not null);
create table public.brokers (id uuid primary key default gen_random_uuid(), name text not null);
create table public.properties (
  id uuid primary key default gen_random_uuid(), code text not null, title text not null,
  status public.property_status not null default 'CRIADO', captor_id uuid references public.captors(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create function public.update_property_timestamp() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger property_updated_at_trigger before update on public.properties for each row execute function public.update_property_timestamp();
create table public.gatilhos_disparados (n int);
create function public.conta_gatilho() returns trigger language plpgsql security definer as $$ begin insert into public.gatilhos_disparados values (1); return null; end $$;
create trigger imovel_precos_historico_trigger after insert or update on public.properties for each row execute function public.conta_gatilho();
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin') $$;
create function public.is_staff() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role in ('admin','consultor')) $$;
alter table public.properties enable row level security; alter table public.captors enable row level security; alter table public.brokers enable row level security; alter table public.profiles enable row level security;
create policy "Admins manage properties" on public.properties for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage captors" on public.captors for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins manage brokers" on public.brokers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "equipe lê" on public.properties for select to authenticated using (public.is_staff());
create policy "equipe lê" on public.captors for select to authenticated using (public.is_staff());
create policy "equipe lê" on public.brokers for select to authenticated using (public.is_staff());
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
-- Dados atuais
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-0000000000b1');
insert into public.profiles values ('00000000-0000-0000-0000-00000000000a', 'admin', 'Admin'), ('00000000-0000-0000-0000-00000000000c', 'consultor', 'Consulta');
insert into public.captors (name) values ('Captador RDS');
insert into public.properties (code, title, status, created_at, updated_at) values
  ('IMV-1', 'Casa 1', 'PUBLICADO', '2026-01-01', '2026-01-02'), ('IMV-2', 'Casa 2', 'PUBLICADO', '2026-01-01', '2026-01-02'), ('IMV-3', 'Casa 3', 'CRIADO', '2026-01-01', '2026-01-02');
delete from public.gatilhos_disparados;
