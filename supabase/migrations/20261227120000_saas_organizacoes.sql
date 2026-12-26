-- SaaS, etapa 1: organizações (imobiliárias e corretores autônomos), membros com papéis, planos e assinaturas.
--
-- Migração ADITIVA e segura para os dados atuais:
--   * cria a organização "RDS Imóveis" (padrão) e coloca nela todos os imóveis, captadores e corretores que já existem;
--   * os usuários atuais viram membros da RDS (admin → proprietário, consultor → somente leitura);
--   * as políticas antigas (is_admin / is_staff) continuam valendo, agora restritas às linhas da organização padrão,
--     então o painel da RDS funciona exatamente como antes;
--   * usuários de outras organizações (futuras) só enxergam a própria organização, pelas novas políticas por papel;
--   * nada de cobrança real: planos, assinaturas e pagamentos ficam só estruturados.
-- Pode rodar mais de uma vez. Como desfazer: ver o fim do arquivo.

begin;

-- 1. Organizações -------------------------------------------------------------------------------------------
create table if not exists public.organizacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  tipo text not null default 'imobiliaria' check (tipo in ('imobiliaria', 'autonomo')),
  creci text,
  documento text,                       -- CNPJ ou CPF, opcional
  -- Só uma organização é a padrão: a RDS. Registros gravados sem organização (funções internas) vão para ela.
  padrao boolean not null default false,
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists organizacoes_uma_padrao on public.organizacoes (padrao) where padrao;

-- 2. Membros e papéis ---------------------------------------------------------------------------------------
create table if not exists public.organizacao_membros (
  organizacao_id uuid not null references public.organizacoes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null check (papel in ('proprietario', 'administrador', 'gerente', 'corretor', 'leitura')),
  criado_em timestamptz not null default now(),
  primary key (organizacao_id, user_id)
);
create index if not exists organizacao_membros_user_idx on public.organizacao_membros (user_id);

-- 3. Planos, assinaturas e pagamentos (estrutura; sem cobrança real) -----------------------------------------
create table if not exists public.planos (
  id text primary key check (id ~ '^[a-z]+$'),
  nome text not null,
  preco_mensal_centavos integer check (preco_mensal_centavos is null or preco_mensal_centavos >= 0),
  limite_imoveis_ativos integer check (limite_imoveis_ativos is null or limite_imoveis_ativos > 0), -- null = sem limite
  limite_usuarios integer check (limite_usuarios is null or limite_usuarios > 0),
  recursos jsonb not null default '{}'::jsonb,
  ordem smallint not null default 0,
  ativo boolean not null default true
);

-- Limites propostos para começar; preços em aberto (null) até a definição comercial. Editáveis sem mudar código.
insert into public.planos (id, nome, preco_mensal_centavos, limite_imoveis_ativos, limite_usuarios, recursos, ordem) values
  ('start', 'Start', null, 30, 2, '{"portais": true, "youtube": false, "acompanhamento_proprietario": true}', 1),
  ('pro', 'Pro', null, 200, 8, '{"portais": true, "youtube": true, "acompanhamento_proprietario": true}', 2),
  ('business', 'Business', null, null, null, '{"portais": true, "youtube": true, "acompanhamento_proprietario": true, "inteligencia": true}', 3)
on conflict (id) do nothing;

create table if not exists public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  organizacao_id uuid not null unique references public.organizacoes(id) on delete cascade,
  plano_id text not null references public.planos(id),
  -- teste: período grátis · ativa: em dia · inadimplente: pagamento atrasado (ainda funciona, com aviso)
  -- suspensa: bloqueia novas publicações · cancelada: encerrada · cortesia: sem cobrança (a própria RDS)
  status text not null default 'teste' check (status in ('teste', 'ativa', 'inadimplente', 'suspensa', 'cancelada', 'cortesia')),
  teste_ate date,
  periodo_inicio date,
  periodo_fim date,
  inadimplente_desde date,
  cancelada_em timestamptz,
  -- Preenchidos quando houver um gateway (Asaas, Mercado Pago, Stripe...). Nenhum segredo fica aqui.
  gateway text,
  gateway_cliente_id text,
  gateway_assinatura_id text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  assinatura_id uuid not null references public.assinaturas(id) on delete cascade,
  valor_centavos integer not null check (valor_centavos >= 0),
  vencimento date not null,
  pago_em timestamptz,
  status text not null default 'pendente' check (status in ('pendente', 'pago', 'atrasado', 'estornado', 'cancelado')),
  metodo text,
  gateway_pagamento_id text unique,
  criado_em timestamptz not null default now()
);
create index if not exists pagamentos_assinatura_idx on public.pagamentos (assinatura_id, vencimento desc);

-- 4. Organização padrão (RDS), membros atuais e assinatura cortesia ------------------------------------------
insert into public.organizacoes (nome, slug, tipo, padrao)
select 'RDS Imóveis', 'rds', 'imobiliaria', true
where not exists (select 1 from public.organizacoes where padrao);

create or replace function public.organizacao_padrao() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.organizacoes where padrao limit 1
$$;

insert into public.organizacao_membros (organizacao_id, user_id, papel)
select public.organizacao_padrao(), p.id, case p.role when 'admin' then 'proprietario' else 'leitura' end
from public.profiles p
on conflict (organizacao_id, user_id) do nothing;

insert into public.assinaturas (organizacao_id, plano_id, status)
select public.organizacao_padrao(), 'business', 'cortesia'
on conflict (organizacao_id) do nothing;

-- 5. Funções de permissão (usadas pelas políticas e pelo app) -----------------------------------------------
create or replace function public.papel_na_organizacao(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select papel from public.organizacao_membros where organizacao_id = p_org and user_id = (select auth.uid())
$$;

create or replace function public.membro_da_organizacao(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizacao_membros where organizacao_id = p_org and user_id = (select auth.uid()))
$$;

/** Papéis que podem cadastrar e editar imóveis. */
create or replace function public.edita_imoveis(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_na_organizacao(p_org) in ('proprietario', 'administrador', 'gerente', 'corretor'), false)
$$;

/** Papéis que podem excluir imóveis e cuidar da equipe e das configurações. */
create or replace function public.gerencia_organizacao(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_na_organizacao(p_org) in ('proprietario', 'administrador', 'gerente'), false)
$$;

/** Organizações do usuário com algum dos papéis (todas, se p_papeis for null). Nas políticas é avaliada uma vez por consulta. */
create or replace function public.minhas_organizacoes(p_papeis text[] default null) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select organizacao_id from public.organizacao_membros
  where user_id = (select auth.uid()) and (p_papeis is null or papel = any (p_papeis))
$$;

/** Organização usada quando um registro é gravado sem informar: a do usuário (se tiver só uma) ou a padrão. */
create or replace function public.organizacao_atual() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select organizacao_id from public.organizacao_membros where user_id = (select auth.uid()) order by criado_em limit 1),
    public.organizacao_padrao()
  )
$$;

revoke all on function public.organizacao_padrao(), public.papel_na_organizacao(uuid), public.membro_da_organizacao(uuid),
  public.edita_imoveis(uuid), public.gerencia_organizacao(uuid), public.organizacao_atual(), public.minhas_organizacoes(text[]) from public, anon;
grant execute on function public.organizacao_padrao(), public.papel_na_organizacao(uuid), public.membro_da_organizacao(uuid),
  public.edita_imoveis(uuid), public.gerencia_organizacao(uuid), public.organizacao_atual(), public.minhas_organizacoes(text[]) to authenticated, service_role;

-- 6. Imóveis, captadores e corretores pertencem a uma organização -------------------------------------------
-- Preenche os registros atuais com um valor padrão constante: o Postgres grava sem UPDATE, então nenhum gatilho
-- dispara (a data de atualização dos imóveis, que os feeds dos portais usam, não muda). Depois o padrão passa a ser
-- organizacao_atual(): o painel e as funções atuais continuam gravando sem mudar nada.
do $$
declare
  t text;
  padrao uuid := public.organizacao_padrao();
begin
  foreach t in array array['properties', 'captors', 'brokers'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t and column_name = 'organizacao_id') then
      execute format('alter table public.%I add column organizacao_id uuid not null default %L references public.organizacoes(id)', t, padrao);
    end if;
    execute format('alter table public.%I alter column organizacao_id set default public.organizacao_atual()', t);
    execute format('create index if not exists %I on public.%I (organizacao_id)', t || '_organizacao_idx', t);
  end loop;
end $$;
-- Consultas por organização + status + data (lista do painel, contagem de ativos), pensando em até 50 mil imóveis.
create index if not exists properties_org_status_idx on public.properties (organizacao_id, status, created_at desc);

-- 7. Políticas ------------------------------------------------------------------------------------------------
-- 7a. As antigas continuam, restritas à organização padrão (a equipe da RDS não enxerga dados de outras empresas).
do $$
declare t text;
begin
  foreach t in array array['properties', 'captors', 'brokers'] loop
    execute format('drop policy if exists "equipe lê" on public.%I', t);
    execute format('create policy "equipe lê" on public.%I for select to authenticated using ((select public.is_staff()) and organizacao_id = (select public.organizacao_padrao()))', t);
  end loop;
end $$;
drop policy if exists "Admins manage properties" on public.properties;
create policy "Admins manage properties" on public.properties for all to authenticated
  using ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()))
  with check ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()));
drop policy if exists "Admins manage captors" on public.captors;
create policy "Admins manage captors" on public.captors for all to authenticated
  using ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()))
  with check ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()));
drop policy if exists "Admins manage brokers" on public.brokers;
create policy "Admins manage brokers" on public.brokers for all to authenticated
  using ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()))
  with check ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()));

-- 7b. Novas, por papel na organização.
drop policy if exists "membros leem imóveis da organização" on public.properties;
drop policy if exists "papéis de edição cadastram imóveis" on public.properties;
drop policy if exists "papéis de edição alteram imóveis" on public.properties;
drop policy if exists "gestão exclui imóveis" on public.properties;
create policy "membros leem imóveis da organização" on public.properties for select to authenticated using (organizacao_id in (select public.minhas_organizacoes()));
create policy "papéis de edição cadastram imóveis" on public.properties for insert to authenticated with check (organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente','corretor'])));
create policy "papéis de edição alteram imóveis" on public.properties for update to authenticated using (organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente','corretor']))) with check (organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente','corretor'])));
create policy "gestão exclui imóveis" on public.properties for delete to authenticated using (organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente'])));

do $$
declare t text;
begin
  foreach t in array array['captors', 'brokers'] loop
    execute format('drop policy if exists "membros leem equipe da organização" on public.%I', t);
    execute format('drop policy if exists "gestão cuida da equipe da organização" on public.%I', t);
    execute format('create policy "membros leem equipe da organização" on public.%I for select to authenticated using (organizacao_id in (select public.minhas_organizacoes()))', t);
    execute format('create policy "gestão cuida da equipe da organização" on public.%I for all to authenticated using (organizacao_id in (select public.minhas_organizacoes(array[''proprietario'',''administrador'',''gerente'']))) with check (organizacao_id in (select public.minhas_organizacoes(array[''proprietario'',''administrador'',''gerente''])))', t);
  end loop;
end $$;

-- Organizações, membros, planos, assinaturas e pagamentos: leitura pelos membros; alterações só por funções/serviço.
alter table public.organizacoes enable row level security;
alter table public.organizacao_membros enable row level security;
alter table public.planos enable row level security;
alter table public.assinaturas enable row level security;
alter table public.pagamentos enable row level security;
revoke all on public.organizacoes, public.organizacao_membros, public.planos, public.assinaturas, public.pagamentos from anon;
revoke insert, update, delete on public.organizacoes, public.organizacao_membros, public.planos, public.assinaturas, public.pagamentos from authenticated;
grant select on public.organizacoes, public.organizacao_membros, public.planos, public.assinaturas, public.pagamentos to authenticated;
grant all on public.organizacoes, public.organizacao_membros, public.planos, public.assinaturas, public.pagamentos to service_role;

drop policy if exists "membros veem a organização" on public.organizacoes;
create policy "membros veem a organização" on public.organizacoes for select to authenticated using (id in (select public.minhas_organizacoes()));
drop policy if exists "membros veem os colegas" on public.organizacao_membros;
create policy "membros veem os colegas" on public.organizacao_membros for select to authenticated using (organizacao_id in (select public.minhas_organizacoes()));
drop policy if exists "planos são públicos para usuários" on public.planos;
create policy "planos são públicos para usuários" on public.planos for select to authenticated using (ativo);
drop policy if exists "gestão vê a assinatura" on public.assinaturas;
create policy "gestão vê a assinatura" on public.assinaturas for select to authenticated using (organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente'])));
drop policy if exists "gestão vê os pagamentos" on public.pagamentos;
create policy "gestão vê os pagamentos" on public.pagamentos for select to authenticated
  using (assinatura_id in (select a.id from public.assinaturas a where a.organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente']))));

-- 8. Limites do plano, garantidos pelo banco ------------------------------------------------------------------
-- Imóvel ativo = PUBLICADO. Sem limite (null) ou assinatura cortesia: não bloqueia.
create or replace function public.confere_limite_imoveis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assinatura record;
  ativos integer;
begin
  if new.status <> 'PUBLICADO' or (tg_op = 'UPDATE' and old.status = 'PUBLICADO' and old.organizacao_id = new.organizacao_id) then
    return new;
  end if;
  select a.status, p.limite_imoveis_ativos into assinatura
  from public.assinaturas a join public.planos p on p.id = a.plano_id where a.organizacao_id = new.organizacao_id;
  if not found or assinatura.status = 'cortesia' then return new; end if;
  if assinatura.status in ('suspensa', 'cancelada') then
    raise exception 'A assinatura desta organização está %: não é possível publicar imóveis.', assinatura.status using errcode = 'P0001';
  end if;
  if assinatura.limite_imoveis_ativos is null then return new; end if;
  select count(*) into ativos from public.properties where organizacao_id = new.organizacao_id and status = 'PUBLICADO' and id <> new.id;
  if ativos >= assinatura.limite_imoveis_ativos then
    raise exception 'Limite do plano atingido: % imóveis publicados. Pause um imóvel ou mude de plano.', assinatura.limite_imoveis_ativos using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists properties_limite_plano on public.properties;
create trigger properties_limite_plano before insert or update of status, organizacao_id on public.properties
  for each row execute function public.confere_limite_imoveis();

create or replace function public.confere_limite_usuarios() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  assinatura record;
  total integer;
begin
  select a.status, p.limite_usuarios into assinatura
  from public.assinaturas a join public.planos p on p.id = a.plano_id where a.organizacao_id = new.organizacao_id;
  if not found or assinatura.status = 'cortesia' or assinatura.limite_usuarios is null then return new; end if;
  select count(*) into total from public.organizacao_membros where organizacao_id = new.organizacao_id;
  if total >= assinatura.limite_usuarios then
    raise exception 'Limite do plano atingido: % usuários.', assinatura.limite_usuarios using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists organizacao_membros_limite_plano on public.organizacao_membros;
create trigger organizacao_membros_limite_plano before insert on public.organizacao_membros
  for each row execute function public.confere_limite_usuarios();

revoke all on function public.confere_limite_imoveis(), public.confere_limite_usuarios() from public, anon, authenticated;

-- 9. Resumo para o painel: organização, papel, plano e uso (números reais, contados no banco) ----------------
create or replace function public.minha_organizacao() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  org uuid;
  resultado jsonb;
begin
  select organizacao_id into org from public.organizacao_membros where user_id = (select auth.uid()) order by criado_em limit 1;
  if org is null then return null; end if;
  select jsonb_build_object(
    'id', o.id, 'nome', o.nome, 'slug', o.slug, 'tipo', o.tipo,
    'papel', public.papel_na_organizacao(o.id),
    'plano', jsonb_build_object('id', p.id, 'nome', p.nome, 'limite_imoveis_ativos', p.limite_imoveis_ativos, 'limite_usuarios', p.limite_usuarios),
    'assinatura', jsonb_build_object('status', a.status, 'teste_ate', a.teste_ate, 'periodo_fim', a.periodo_fim),
    'uso', jsonb_build_object(
      'imoveis_ativos', (select count(*) from public.properties x where x.organizacao_id = o.id and x.status = 'PUBLICADO'),
      'imoveis_total', (select count(*) from public.properties x where x.organizacao_id = o.id),
      'usuarios', (select count(*) from public.organizacao_membros m where m.organizacao_id = o.id)
    )
  ) into resultado
  from public.organizacoes o
  left join public.assinaturas a on a.organizacao_id = o.id
  left join public.planos p on p.id = a.plano_id
  where o.id = org;
  return resultado;
end $$;
revoke all on function public.minha_organizacao() from public, anon;
grant execute on function public.minha_organizacao() to authenticated;

commit;

-- Para desfazer (não apaga imóveis):
--   drop trigger properties_limite_plano on public.properties; drop trigger organizacao_membros_limite_plano on public.organizacao_membros;
--   drop function public.minha_organizacao(), public.confere_limite_imoveis(), public.confere_limite_usuarios();
--   drop policy "membros leem imóveis da organização", "papéis de edição cadastram imóveis", "papéis de edição alteram imóveis", "gestão exclui imóveis" on public.properties;
--   drop policy "membros leem equipe da organização", "gestão cuida da equipe da organização" on public.captors; (idem brokers)
--   recriar "Admins manage ..." e "equipe lê" sem a condição de organização (migrations 202611020001 e 20261213120000);
--   alter table public.properties/captors/brokers drop column organizacao_id;
--   drop table public.pagamentos, public.assinaturas, public.planos, public.organizacao_membros, public.organizacoes;
--   drop function public.organizacao_atual(), public.gerencia_organizacao(uuid), public.edita_imoveis(uuid),
--     public.membro_da_organizacao(uuid), public.papel_na_organizacao(uuid), public.minhas_organizacoes(text[]), public.organizacao_padrao();
