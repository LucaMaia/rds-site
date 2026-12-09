-- Logo do site configurável pelo painel (Configurações).
alter table public.site_settings add column if not exists logo_url text;

create or replace view public.public_site_settings with (security_invoker = false) as
select id, company_name, whatsapp, contact_email, instagram_url, logo_url from public.site_settings;

grant select on public.public_site_settings to anon, authenticated;
