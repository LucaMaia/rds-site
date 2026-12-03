-- Feed VRSync para o Grupo OLX (ZAP Imóveis, Viva Real e OLX via Canal Pro).
-- O tipo do imóvel no padrão VRSync é deduzido do tipo do site; esta coluna guarda
-- uma escolha manual quando a dedução não for a ideal (ex.: imóveis comerciais).
alter table public.properties
  add column if not exists olx_property_type text;

-- A Edge Function olx-feed lê os dados de contato da empresa (exigidos pelo portal).
grant select on public.site_settings to service_role;

notify pgrst, 'reload schema';
