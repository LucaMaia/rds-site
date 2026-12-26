-- SaaS: ajuste comercial dos limites (31/12/2026).
--   Start    → até 10 imóveis publicados (antes 15)
--   Business → até 30 captadores (antes sem limite)
-- Preços, usuários e o Pro não mudam. A RDS (cortesia) continua sem limites.
-- Os limites só barram novos cadastros: nada existente é apagado. Pode rodar mais de uma vez.

begin;

update public.planos set limite_imoveis_ativos = 10,
  recursos = jsonb_set(recursos, '{itens}', (
    select jsonb_agg(case when item = 'Até 15 imóveis publicados' then to_jsonb('Até 10 imóveis publicados'::text) else to_jsonb(item) end)
    from jsonb_array_elements_text(recursos->'itens') item))
where id = 'start';

update public.planos set limite_captadores = 30,
  recursos = jsonb_set(recursos, '{itens}', (
    select jsonb_agg(case when item = 'Captadores sem limite' then to_jsonb('Até 30 captadores'::text) else to_jsonb(item) end)
    from jsonb_array_elements_text(recursos->'itens') item)),
  descricao = 'Para a imobiliária com carteira maior e uma equipe de captação grande.'
where id = 'business';

commit;

-- Para desfazer: update public.planos set limite_imoveis_ativos = 15 where id = 'start';
--   update public.planos set limite_captadores = null where id = 'business'; (e os textos em recursos)
