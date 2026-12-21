-- O link do proprietário acompanha o imóvel do cadastro à exclusão: vale em qualquer situação (criado, publicado,
-- pausado, vendido ou alugado), não pode ser revogado nem trocado, e deixa de existir quando o imóvel é excluído
-- (a tabela já é apagada em cascata com o imóvel).
-- Pode rodar mais de uma vez.

-- 1. Sai a revogação. "Gerar" agora só cria quando falta: se já existe link, devolve o mesmo.
drop function if exists public.revogar_link_acompanhamento(uuid);

create or replace function public.gerar_link_acompanhamento(p_imovel uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare codigo text;
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem compartilhar o acompanhamento.' using errcode = '42501'; end if;
  -- Trava o imóvel: dois pedidos ao mesmo tempo não criam dois links.
  perform 1 from public.properties where id = p_imovel for update;
  if not found then raise exception 'Imóvel não encontrado.'; end if;
  select token into codigo from public.imovel_links_proprietario where imovel_id = p_imovel and revogado_em is null;
  if codigo is null then
    codigo := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into public.imovel_links_proprietario (imovel_id, token) values (p_imovel, codigo);
  end if;
  return codigo;
end $$;
revoke all on function public.gerar_link_acompanhamento(uuid) from public, anon;
grant execute on function public.gerar_link_acompanhamento(uuid) to authenticated;

-- 2. Garantia no banco: enquanto o imóvel existir, o link dele não é revogado nem apagado.
create or replace function public.acompanhamento_link_permanente() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.revogado_em is null and new.revogado_em is not null then
      raise exception 'O link do proprietário só deixa de valer quando o imóvel é excluído.';
    end if;
    return new;
  end if;
  -- Na exclusão do imóvel (cascata) ele já não existe mais aqui.
  if old.revogado_em is null and exists (select 1 from public.properties where id = old.imovel_id) then
    raise exception 'O link do proprietário só deixa de valer quando o imóvel é excluído.';
  end if;
  return old;
end $$;
revoke all on function public.acompanhamento_link_permanente() from public, anon, authenticated;
drop trigger if exists imovel_links_permanente on public.imovel_links_proprietario;
create trigger imovel_links_permanente before update or delete on public.imovel_links_proprietario
  for each row execute function public.acompanhamento_link_permanente();

-- 3. Imóvel que está sem link ativo ganha um novo. Links revogados antes continuam sem funcionar.
insert into public.imovel_links_proprietario (imovel_id, token)
select p.id, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
from public.properties p
where not exists (select 1 from public.imovel_links_proprietario l where l.imovel_id = p.id and l.revogado_em is null);

-- Para desfazer: drop trigger imovel_links_permanente on public.imovel_links_proprietario;
--   drop function public.acompanhamento_link_permanente(); e recriar gerar/revogar_link_acompanhamento da migration 20261218150000.
