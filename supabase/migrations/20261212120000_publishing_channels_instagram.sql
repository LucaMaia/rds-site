-- Distribuição de imóveis em canais externos (primeiro: Instagram Reels).
-- Só cria estruturas NOVAS: nenhuma tabela existente é alterada (youtube_channels ganha apenas um gatilho
-- que espelha os canais em publishing_channels, sem mudar o funcionamento do YouTube).
-- Para desfazer: ver o bloco "REVERTER" no fim do arquivo.

-- 1. Canais de publicação (genérico; identificados pelo id, nada fixo no código)
create table if not exists public.publishing_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  platform text not null check (platform in ('youtube', 'instagram')),
  external_account_id text,
  account_name text,
  status text not null default 'desconectado'
    check (status in ('conectado', 'desconectado', 'expirado', 'erro')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_account_id)
);
alter table public.publishing_channels enable row level security;
drop policy if exists "admin lê canais" on public.publishing_channels;
create policy "admin lê canais" on public.publishing_channels
  for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.publishing_channels from anon, authenticated;

-- 2. Credenciais: só o servidor (service_role) lê e grava
create table if not exists public.publishing_channel_credentials (
  channel_id uuid primary key references public.publishing_channels(id) on delete cascade,
  access_token text not null,
  token_expires_at timestamptz not null,
  refreshed_at timestamptz not null default now()
);
alter table public.publishing_channel_credentials enable row level security;
revoke all on public.publishing_channel_credentials from anon, authenticated;

-- 3. Publicações por imóvel e por canal (histórico)
create table if not exists public.property_publications (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  channel_id uuid not null references public.publishing_channels(id),
  status text not null check (status in ('aguardando', 'processando', 'publicada', 'falha')),
  media_path text, media_name text, media_size bigint, media_duration numeric,
  caption text,
  container_id text, external_media_id text, permalink text,
  error_message text, attempts int not null default 0,
  next_check_at timestamptz,
  requested_at timestamptz not null default now(),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
-- Anti-duplicata: no máximo 1 publicação ativa/publicada por imóvel + canal
create unique index if not exists property_publications_um_ativo
  on public.property_publications (property_id, channel_id)
  where status in ('aguardando', 'processando', 'publicada');
create index if not exists property_publications_pendentes
  on public.property_publications (next_check_at) where status in ('aguardando', 'processando');
alter table public.property_publications enable row level security;
drop policy if exists "admin lê publicações" on public.property_publications;
create policy "admin lê publicações" on public.property_publications
  for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.property_publications from anon, authenticated;

-- 4. Espelho dos canais do YouTube (o código do YouTube continua usando youtube_channels)
create or replace function public.mirror_youtube_channel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update public.publishing_channels set status = 'desconectado', updated_at = now()
     where platform = 'youtube' and external_account_id = old.channel_id;
    return old;
  end if;
  insert into public.publishing_channels (name, platform, external_account_id, account_name, status, settings)
  values (new.channel_title, 'youtube', new.channel_id, new.channel_title, 'conectado',
          jsonb_build_object('slot', case when new.is_default then 'principal' else 'segundo' end))
  on conflict (platform, external_account_id) do update
     set name = excluded.name, account_name = excluded.account_name, status = 'conectado',
         settings = excluded.settings, updated_at = now();
  return new;
end $$;
revoke execute on function public.mirror_youtube_channel() from public, anon, authenticated;
drop trigger if exists youtube_channels_mirror on public.youtube_channels;
create trigger youtube_channels_mirror after insert or update or delete on public.youtube_channels
  for each row execute function public.mirror_youtube_channel();
insert into public.publishing_channels (name, platform, external_account_id, account_name, status, settings)
select channel_title, 'youtube', channel_id, channel_title, 'conectado',
       jsonb_build_object('slot', case when is_default then 'principal' else 'segundo' end)
  from public.youtube_channels
on conflict (platform, external_account_id) do nothing;

-- 5. Storage: vídeos do Instagram (privado, até 50 MB — limite do plano grátis; apagados após publicar)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('instagram-videos', 'instagram-videos', false, 52428800, array['video/mp4', 'video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Admins upload instagram videos" on storage.objects;
create policy "Admins upload instagram videos" on storage.objects for insert to authenticated
  with check (bucket_id = 'instagram-videos' and public.is_admin());
drop policy if exists "Admins read instagram videos" on storage.objects;
create policy "Admins read instagram videos" on storage.objects for select to authenticated
  using (bucket_id = 'instagram-videos' and public.is_admin());
drop policy if exists "Admins delete instagram videos" on storage.objects;
create policy "Admins delete instagram videos" on storage.objects for delete to authenticated
  using (bucket_id = 'instagram-videos' and public.is_admin());

-- 6. Agendador: acompanha o processamento na Meta mesmo com a página fechada
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Segredo interno (no Vault) que só o agendador e a função conhecem.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'publishing_worker_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'publishing_worker_secret');
  end if;
end $$;

create or replace function public.publishing_worker_secret_matches(candidate text) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'publishing_worker_secret' and decrypted_secret = candidate)
$$;
revoke execute on function public.publishing_worker_secret_matches(text) from public, anon, authenticated;
grant execute on function public.publishing_worker_secret_matches(text) to service_role;

create or replace function public.publishing_worker_call(worker_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://hfkfmtibaezhocidxmdw.supabase.co/functions/v1/property-publications',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'publishing_worker_secret')),
    body := jsonb_build_object('action', worker_action)
  );
end $$;
revoke execute on function public.publishing_worker_call(text) from public, anon, authenticated;

-- A cada minuto, só chama a função se houver publicação esperando.
select cron.schedule('publicacoes-pendentes', '* * * * *', $$
  select public.publishing_worker_call('processar_pendentes')
   where exists (select 1 from public.property_publications
                  where status in ('aguardando', 'processando') and (next_check_at is null or next_check_at <= now()))
$$);
-- Uma vez por dia: renova o acesso do Instagram e apaga vídeos esquecidos no Storage.
select cron.schedule('publicacoes-manutencao', '17 9 * * *', $$ select public.publishing_worker_call('manutencao') $$);

-- REVERTER (manual):
--   select cron.unschedule('publicacoes-pendentes'); select cron.unschedule('publicacoes-manutencao');
--   drop trigger youtube_channels_mirror on public.youtube_channels; drop function public.mirror_youtube_channel();
--   drop table public.property_publications, public.publishing_channel_credentials, public.publishing_channels;
--   drop function public.publishing_worker_call(text), public.publishing_worker_secret_matches(text);
--   (esvaziar e apagar o bucket instagram-videos pelo painel do Supabase)
