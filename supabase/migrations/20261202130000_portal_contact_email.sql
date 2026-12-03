-- E-mail exibido nos anúncios dos portais, separado do e-mail de contato do site
-- (que recebe os interesses enviados pelo formulário do site).
alter table public.portal_configurations
  add column if not exists contact_email text not null default '';

insert into public.portal_configurations (portal)
values ('olx')
on conflict (portal) do nothing;

notify pgrst, 'reload schema';
