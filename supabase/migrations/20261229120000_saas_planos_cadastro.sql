-- SaaS, etapa 3a: planos à venda no site e cadastro de imobiliárias/corretores aguardando pagamento.
--
-- Pré-requisito: etapas 1 e 2 (20261227120000, 20261228120000).
-- Não mexe em nenhum dado de imóvel, usuário ou organização existente:
--   * os 3 planos (criados na etapa 1, ainda sem preço) ganham preço inicial, descrição e lista de recursos;
--     são valores de partida, editáveis direto na tabela sem mudar código;
--   * o site (visitante sem login) passa a ler os planos ativos;
--   * nova tabela cadastros_pendentes: o pedido de quem escolheu um plano e preencheu os dados. A conta, a organização
--     e a assinatura só são criadas DEPOIS do pagamento confirmado (pela função do gateway, numa próxima etapa).
--     A senha fica só como hash bcrypt (nunca em texto) e o pedido expira em 7 dias.
-- Pode rodar mais de uma vez. Como desfazer: ver o fim do arquivo.

begin;

-- 1. Planos: descrição, destaque e recursos exibidos no site --------------------------------------------------------
alter table public.planos add column if not exists descricao text;
alter table public.planos add column if not exists destaque boolean not null default false;

-- Preço só é preenchido se ainda estiver vazio: quem já tiver ajustado o valor na tabela não é sobrescrito.
update public.planos set
  preco_mensal_centavos = coalesce(preco_mensal_centavos, 9900),
  descricao = coalesce(descricao, 'Para o corretor autônomo que está começando a divulgar a carteira.'),
  recursos = '{"itens": ["Até 30 imóveis publicados", "2 usuários", "Fotos e vídeos (links do YouTube)", "Cliques no WhatsApp, relatórios e métricas dos seus imóveis", "Acompanhamento para o proprietário", "Propostas e visitas"]}'::jsonb
where id = 'start' and descricao is null;
update public.planos set
  preco_mensal_centavos = coalesce(preco_mensal_centavos, 24900),
  descricao = coalesce(descricao, 'Para a imobiliária com equipe e carteira em crescimento.'),
  destaque = true,
  recursos = '{"itens": ["Até 200 imóveis publicados", "8 usuários", "Fotos e vídeos (links do YouTube)", "Cliques no WhatsApp, relatórios e métricas dos seus imóveis", "Acompanhamento para o proprietário", "Propostas e visitas"]}'::jsonb
where id = 'pro' and descricao is null;
update public.planos set
  preco_mensal_centavos = coalesce(preco_mensal_centavos, 49900),
  descricao = coalesce(descricao, 'Para a imobiliária de grande porte, sem limites.'),
  recursos = '{"itens": ["Imóveis publicados sem limite", "Usuários sem limite", "Fotos e vídeos (links do YouTube)", "Cliques no WhatsApp, relatórios e métricas dos seus imóveis", "Acompanhamento para o proprietário", "Propostas e visitas"]}'::jsonb
where id = 'business' and descricao is null;

-- O site lê os planos ativos sem login.
grant select on public.planos to anon;
drop policy if exists "planos ativos são públicos" on public.planos;
create policy "planos ativos são públicos" on public.planos for select to anon using (ativo);

-- 2. Pedidos de cadastro (antes do pagamento) -----------------------------------------------------------------------
create table if not exists public.cadastros_pendentes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  plano_id text not null references public.planos(id),
  tipo text not null check (tipo in ('imobiliaria', 'autonomo')),
  nome_organizacao text not null check (length(nome_organizacao) between 2 and 80),
  nome_responsavel text not null check (length(nome_responsavel) between 2 and 80),
  -- Login no formato do painel: "usuario@rds.local" ou um e-mail.
  login text not null check (login = lower(login) and length(login) between 3 and 120),
  senha_hash text not null check (senha_hash ~ '^\$2[aby]\$'),
  valor_centavos integer not null check (valor_centavos >= 0),
  status text not null default 'aguardando_pagamento' check (status in ('aguardando_pagamento', 'pago', 'cancelado', 'expirado')),
  -- Preenchidos pelo gateway (ids externos, nunca segredos).
  gateway text,
  gateway_pedido_id text unique,
  organizacao_id uuid references public.organizacoes(id),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '7 days',
  pago_em timestamptz
);
-- O mesmo login não pode ter dois pedidos abertos.
create unique index if not exists cadastros_pendentes_login_aberto on public.cadastros_pendentes (login) where status = 'aguardando_pagamento';

-- Só as funções do servidor (chave de serviço) leem e gravam: tem hash de senha.
alter table public.cadastros_pendentes enable row level security;
revoke all on public.cadastros_pendentes from anon, authenticated;
grant all on public.cadastros_pendentes to service_role;

/** Login livre: sem conta e sem pedido aberto (pedidos vencidos liberam o login). */
create or replace function public.login_disponivel(p_login text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.cadastros_pendentes set status = 'expirado'
  where status = 'aguardando_pagamento' and expira_em < now();
  return not exists (select 1 from auth.users u where lower(u.email) = lower(p_login))
    and not exists (select 1 from public.cadastros_pendentes c where c.login = lower(p_login) and c.status = 'aguardando_pagamento');
end $$;
revoke all on function public.login_disponivel(text) from public, anon, authenticated;
grant execute on function public.login_disponivel(text) to service_role;

commit;

-- Para desfazer (não apaga imóveis, usuários nem organizações):
--   drop function public.login_disponivel(text); drop table public.cadastros_pendentes;
--   drop policy "planos ativos são públicos" on public.planos; revoke select on public.planos from anon;
--   alter table public.planos drop column destaque, drop column descricao;
--   update public.planos set preco_mensal_centavos = null;
