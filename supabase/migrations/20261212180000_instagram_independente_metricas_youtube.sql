-- 1. Instagram independente: publicação antes de o imóvel ser salvo (usa o id reservado do imóvel novo).
alter table public.property_publications alter column property_id drop not null;
alter table public.property_publications add column if not exists reserved_property_id uuid;
alter table public.property_publications drop constraint if exists property_publications_tem_imovel;
alter table public.property_publications add constraint property_publications_tem_imovel
  check (property_id is not null or reserved_property_id is not null);
create unique index if not exists property_publications_um_ativo_reservado
  on public.property_publications (reserved_property_id, channel_id)
  where property_id is null and status in ('aguardando', 'processando', 'publicada');

-- 2. Métricas do YouTube (guardadas no banco; atualizadas a cada 6 horas e pelo botão "Atualizar agora").
create table if not exists public.youtube_video_metrics (
  video_id text primary key,
  channel_title text, title text, thumbnail_url text,
  published_at timestamptz, duration_seconds int, privacy_status text,
  view_count bigint, like_count bigint, comment_count bigint,
  comments jsonb not null default '[]'::jsonb,
  comments_note text,
  available boolean not null default true, error_message text,
  synced_at timestamptz not null default now()
);
alter table public.youtube_video_metrics enable row level security;
drop policy if exists "admin lê métricas do youtube" on public.youtube_video_metrics;
create policy "admin lê métricas do youtube" on public.youtube_video_metrics
  for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.youtube_video_metrics from anon, authenticated;

-- Chamada genérica do agendador para uma Edge Function (mesmo segredo interno do Instagram).
create or replace function public.worker_call(function_name text, worker_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://hfkfmtibaezhocidxmdw.supabase.co/functions/v1/' || function_name,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'publishing_worker_secret')),
    body := jsonb_build_object('action', worker_action)
  );
end $$;
revoke execute on function public.worker_call(text, text) from public, anon, authenticated;
select cron.schedule('youtube-metricas', '25 */6 * * *', $$ select public.worker_call('youtube-metrics', 'sincronizar') $$);

-- 3. Origem real da visita (ex.: ?origem=youtube no link do imóvel) gravada junto com o lead/clique.
alter table public.property_interactions add column if not exists visit_origin text;

-- REVERTER (manual):
--   select cron.unschedule('youtube-metricas'); drop function public.worker_call(text, text);
--   drop table public.youtube_video_metrics; alter table public.property_interactions drop column visit_origin;
--   drop index public.property_publications_um_ativo_reservado;
--   alter table public.property_publications drop constraint property_publications_tem_imovel, drop column reserved_property_id;
--   alter table public.property_publications alter column property_id set not null;  (só se não houver linhas sem imóvel)
