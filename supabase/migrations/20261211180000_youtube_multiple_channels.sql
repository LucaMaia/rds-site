-- Vários canais do YouTube conectados ao mesmo tempo (antes era um só, em youtube_connection).
-- Cada canal guarda o próprio token de longo prazo (refresh token), lido só pelas Edge Functions.
-- A tabela antiga youtube_connection NÃO é apagada (fica como cópia para voltar atrás, se preciso).
create table if not exists public.youtube_channels (
  channel_id text primary key,
  channel_title text not null,
  refresh_token text not null,
  is_default boolean not null default false,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now()
);

-- No máximo um canal padrão.
create unique index if not exists youtube_channels_one_default on public.youtube_channels (is_default) where is_default;

alter table public.youtube_channels enable row level security;
-- Sem políticas: nem o navegador nem os administradores leem esta tabela; só as Edge Functions (service_role).
revoke all on public.youtube_channels from anon, authenticated;
grant select, insert, update, delete on public.youtube_channels to service_role;

-- Traz o canal que já está conectado hoje, como padrão.
insert into public.youtube_channels (channel_id, channel_title, refresh_token, is_default, connected_by, connected_at)
select channel_id, channel_title, refresh_token, true, connected_by, connected_at
from public.youtube_connection
on conflict (channel_id) do nothing;

-- Para o painel listar os canais sem nunca expor os tokens.
create or replace function public.youtube_channels_status()
returns table (channel_id text, channel_title text, is_default boolean, connected_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.channel_id, c.channel_title, c.is_default, c.connected_at
  from public.youtube_channels c
  where public.is_admin()
  order by c.is_default desc, c.connected_at;
$$;

revoke all on function public.youtube_channels_status() from public, anon;
grant execute on function public.youtube_channels_status() to authenticated;
