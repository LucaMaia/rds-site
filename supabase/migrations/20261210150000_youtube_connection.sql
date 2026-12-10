-- ⚠️ Integração com o YouTube DESATIVADA em 10/12/2026. Esta migration já foi aplicada: a tabela existe, vazia e sem uso.
-- Conexão do canal oficial da imobiliária no YouTube (uma única linha).
-- Guarda o token de longo prazo (refresh token) usado pelas Edge Functions youtube-auth e youtube-upload.
-- Os vídeos NÃO ficam no Supabase: vão direto do navegador para o YouTube; só o link é salvo em property_videos.
create table if not exists public.youtube_connection (
  id boolean primary key default true check (id),
  channel_id text not null,
  channel_title text not null,
  refresh_token text not null,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now()
);

alter table public.youtube_connection enable row level security;
-- Sem políticas: nem o navegador nem os administradores leem esta tabela; só as Edge Functions (service_role).
revoke all on public.youtube_connection from anon, authenticated;
grant select, insert, update, delete on public.youtube_connection to service_role;

-- Para o painel mostrar "Conectado ao canal X" sem nunca expor o token.
create or replace function public.youtube_connection_status()
returns table (channel_title text, connected_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.channel_title, c.connected_at
  from public.youtube_connection c
  where public.is_admin();
$$;

revoke all on function public.youtube_connection_status() from public, anon;
grant execute on function public.youtube_connection_status() to authenticated;
