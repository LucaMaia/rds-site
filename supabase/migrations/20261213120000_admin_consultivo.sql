-- Dois níveis de administrador: 'admin' (geral, tudo como antes) e 'consultor' (somente leitura).
-- Regra: todas as políticas de ALTERAÇÃO continuam com public.is_admin() (só o geral).
-- O consultor ganha apenas políticas de LEITURA (SELECT) via public.is_staff(), nas áreas autorizadas.
-- Nenhuma política existente é apagada. As Edge Functions continuam exigindo is_admin().
-- Para desfazer: ver "REVERTER" no fim.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'consultor'));

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role in ('admin', 'consultor')
  );
$$;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- Cada usuário lê só o próprio perfil (o painel descobre o tipo). Alterar o papel continua só com admin.
drop policy if exists "lê o próprio perfil" on public.profiles;
create policy "lê o próprio perfil" on public.profiles for select to authenticated using (id = (select auth.uid()));

-- Leitura para a equipe (admin + consultor)
do $$
declare t text;
begin
  foreach t in array array[
    'properties', 'property_images', 'property_videos', 'property_links', 'captors', 'brokers',
    'imovel_integracoes', 'portal_configurations', 'property_interactions', 'property_status_history',
    'publishing_channels', 'social_media_items', 'social_channel_sync', 'social_media_metric_history',
    'youtube_video_metrics', 'site_settings'
  ] loop
    execute format('drop policy if exists "equipe lê" on public.%I', t);
    execute format('create policy "equipe lê" on public.%I for select to authenticated using (public.is_staff())', t);
  end loop;
end $$;

-- REVERTER:
--   (para cada tabela da lista) drop policy "equipe lê" on public.<tabela>;
--   drop policy "lê o próprio perfil" on public.profiles; drop function public.is_staff();
--   update public.profiles set role = 'admin' where false; -- (apagar antes os perfis 'consultor')
--   alter table public.profiles drop constraint profiles_role_check;
--   alter table public.profiles add constraint profiles_role_check check (role = 'admin');
