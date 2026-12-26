-- SaaS: preços e limites definidos para os 3 planos (decisão comercial de 30/12/2026).
--   Start    R$  99/mês · até 15 imóveis publicados · 1 usuário · 1 captador
--   Pro      R$ 250/mês · até 30 imóveis publicados · 1 usuário · até 8 captadores
--   Business R$ 500/mês · até 50 imóveis publicados · 1 usuário · captadores sem limite
-- O usuário é único por plano (quem assina); a equipe entra como captadores.
-- A RDS (assinatura cortesia) continua sem limites. Não mexe em imóveis, captadores ou usuários existentes.
-- Pode rodar mais de uma vez.

begin;

alter table public.planos add column if not exists limite_captadores integer
  check (limite_captadores is null or limite_captadores > 0); -- null = sem limite

update public.planos set preco_mensal_centavos = 9900, limite_imoveis_ativos = 15, limite_usuarios = 1, limite_captadores = 1,
  descricao = 'Para o corretor autônomo.',
  recursos = '{"itens": ["Até 15 imóveis publicados", "1 usuário", "1 captador", "Fotos e vídeos (links do YouTube)", "Cliques no WhatsApp, relatórios e métricas dos seus imóveis", "Acompanhamento para o proprietário", "Propostas e visitas"]}'::jsonb
where id = 'start';
update public.planos set preco_mensal_centavos = 25000, limite_imoveis_ativos = 30, limite_usuarios = 1, limite_captadores = 8,
  descricao = 'Para quem trabalha com uma equipe de captação.',
  recursos = '{"itens": ["Até 30 imóveis publicados", "1 usuário", "Até 8 captadores", "Fotos e vídeos (links do YouTube)", "Cliques no WhatsApp, relatórios e métricas dos seus imóveis", "Acompanhamento para o proprietário", "Propostas e visitas"]}'::jsonb
where id = 'pro';
update public.planos set preco_mensal_centavos = 50000, limite_imoveis_ativos = 50, limite_usuarios = 1, limite_captadores = null,
  descricao = 'Para a imobiliária com carteira maior e captação sem limite.',
  recursos = '{"itens": ["Até 50 imóveis publicados", "1 usuário", "Captadores sem limite", "Fotos e vídeos (links do YouTube)", "Cliques no WhatsApp, relatórios e métricas dos seus imóveis", "Acompanhamento para o proprietário", "Propostas e visitas"]}'::jsonb
where id = 'business';

-- Limite de captadores, garantido pelo banco (cortesia e plano sem limite não bloqueiam).
create or replace function public.confere_limite_captadores() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assinatura record;
  total integer;
begin
  select a.status, p.limite_captadores into assinatura
  from public.assinaturas a join public.planos p on p.id = a.plano_id where a.organizacao_id = new.organizacao_id;
  if not found or assinatura.status = 'cortesia' or assinatura.limite_captadores is null then return new; end if;
  select count(*) into total from public.captors where organizacao_id = new.organizacao_id;
  if total >= assinatura.limite_captadores then
    raise exception 'Limite do plano atingido: % %.', assinatura.limite_captadores,
      case when assinatura.limite_captadores = 1 then 'captador' else 'captadores' end using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.confere_limite_captadores() from public, anon, authenticated;
drop trigger if exists captors_limite_plano on public.captors;
create trigger captors_limite_plano before insert on public.captors
  for each row execute function public.confere_limite_captadores();

commit;

-- Para desfazer: drop trigger captors_limite_plano on public.captors; drop function public.confere_limite_captadores();
--   alter table public.planos drop column limite_captadores; (preços e limites: ajustar direto na tabela planos)
