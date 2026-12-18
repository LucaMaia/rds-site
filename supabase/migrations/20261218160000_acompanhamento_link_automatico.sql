-- Link do proprietário criado automaticamente: todo imóvel já nasce com o seu link de acompanhamento.
-- Imóveis que já existem e nunca tiveram link recebem um agora. Quem teve o link revogado de propósito fica sem link
-- (a equipe gera um novo na central quando quiser).
-- Pode rodar mais de uma vez.

create or replace function public.acompanhamento_link_novo_imovel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.imovel_links_proprietario where imovel_id = new.id) then
    insert into public.imovel_links_proprietario (imovel_id, token)
    values (new.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
  end if;
  return null;
end $$;
revoke all on function public.acompanhamento_link_novo_imovel() from public, anon, authenticated;

drop trigger if exists acompanhamento_link_novo_imovel on public.properties;
create trigger acompanhamento_link_novo_imovel after insert on public.properties
  for each row execute function public.acompanhamento_link_novo_imovel();

insert into public.imovel_links_proprietario (imovel_id, token)
select p.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
from public.properties p
where not exists (select 1 from public.imovel_links_proprietario l where l.imovel_id = p.id);

-- Para desfazer: drop trigger acompanhamento_link_novo_imovel on public.properties; drop function public.acompanhamento_link_novo_imovel();
