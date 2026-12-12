-- Métricas por perfil (Instagram e YouTube): vídeos de cada conta conectada, indicadores e histórico diário.
-- Só cria estruturas NOVAS. Nenhuma tabela existente é alterada (youtube_video_metrics continua igual).
-- O "perfil" é a linha de public.publishing_channels (YouTube espelhado de youtube_channels; Instagram da conexão Meta).
-- Para desfazer: ver o bloco "REVERTER" no fim do arquivo.

-- 1. Um registro por vídeo, ligado ao perfil (sem duplicar)
create table if not exists public.social_media_items (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('youtube', 'instagram')),
  channel_id uuid not null references public.publishing_channels(id) on delete cascade,
  external_id text not null,                 -- id do vídeo na plataforma
  media_type text,
  title text,                                -- título (YouTube) ou legenda (Instagram)
  thumbnail_url text,
  permalink text,
  published_at timestamptz,
  metrics jsonb not null default '{}'::jsonb, -- só os indicadores que a API devolveu
  error_message text,                        -- ex.: indicadores indisponíveis para este vídeo
  synced_at timestamptz not null default now(),
  unique (platform, external_id)
);
create index if not exists social_media_items_channel_idx on public.social_media_items (channel_id, published_at desc);

-- 2. Histórico: uma foto dos indicadores por vídeo por dia
create table if not exists public.social_media_metric_history (
  item_id uuid not null references public.social_media_items(id) on delete cascade,
  captured_on date not null default current_date,
  metrics jsonb not null,
  primary key (item_id, captured_on)
);

-- 3. Última atualização e números gerais de cada perfil
create table if not exists public.social_channel_sync (
  channel_id uuid primary key references public.publishing_channels(id) on delete cascade,
  synced_at timestamptz,
  status text not null default 'ok' check (status in ('ok', 'parcial', 'erro')),
  error_message text,
  account_metrics jsonb not null default '{}'::jsonb
);

-- Segurança: administradores só leem; só o servidor (service_role) grava.
alter table public.social_media_items enable row level security;
alter table public.social_media_metric_history enable row level security;
alter table public.social_channel_sync enable row level security;
drop policy if exists "admin lê vídeos das redes" on public.social_media_items;
create policy "admin lê vídeos das redes" on public.social_media_items for select to authenticated using (public.is_admin());
drop policy if exists "admin lê histórico das redes" on public.social_media_metric_history;
create policy "admin lê histórico das redes" on public.social_media_metric_history for select to authenticated using (public.is_admin());
drop policy if exists "admin lê sincronização das redes" on public.social_channel_sync;
create policy "admin lê sincronização das redes" on public.social_channel_sync for select to authenticated using (public.is_admin());
revoke all on public.social_media_items, public.social_media_metric_history, public.social_channel_sync from anon;
revoke insert, update, delete on public.social_media_items, public.social_media_metric_history, public.social_channel_sync from authenticated;
grant select on public.social_media_items, public.social_media_metric_history, public.social_channel_sync to authenticated;
grant all on public.social_media_items, public.social_media_metric_history, public.social_channel_sync to service_role;

-- 4. Atualização automática a cada 6 horas (minuto 40, fora do horário do 'youtube-metricas')
select cron.unschedule('metricas-redes') where exists (select 1 from cron.job where jobname = 'metricas-redes');
select cron.schedule('metricas-redes', '40 */6 * * *', $$ select public.worker_call('social-metrics', 'sincronizar') $$);

-- REVERTER:
--   select cron.unschedule('metricas-redes');
--   drop table public.social_media_metric_history, public.social_media_items, public.social_channel_sync;
