-- SaaS, etapa 2: isolamento completo entre organizações + gestão de membros + dados do proprietário fora do site.
--
-- Pré-requisito: 20261227120000_saas_organizacoes.sql (etapa 1).
-- Migração ADITIVA e segura para os dados atuais (todos são da RDS, a organização padrão):
--   * nenhum registro é apagado nem alterado com UPDATE (as colunas novas usam valor padrão constante: o Postgres grava
--     sem disparar gatilhos e sem mudar datas de atualização);
--   * as políticas antigas (is_admin / is_staff) continuam, restritas aos dados da RDS; is_admin/is_staff passam a exigir
--     também ser membro da RDS (hoje os 2 usuários já são), então a equipe atual não percebe diferença;
--   * fotos, vídeos, links, histórico, interações, propostas, visitas, links e histórico do acompanhamento, integrações
--     com portais e arquivos de fotos passam a ser separados por organização;
--   * o site público, os feeds, a inteligência de mercado e o histórico de preços mostram só imóveis da RDS;
--   * o site público deixa de expor nome e telefone do proprietário (LGPD); o painel continua mostrando;
--   * o código do imóvel passa a ser único por organização (era único no sistema todo).
-- Pode rodar mais de uma vez. Como desfazer: ver o fim do arquivo.

begin;

-- 1. Funções auxiliares ----------------------------------------------------------------------------------------
/** Imóveis das organizações do usuário (com algum dos papéis, ou todos). Nas políticas é avaliada uma vez por consulta. */
create or replace function public.imoveis_das_organizacoes(p_papeis text[] default null) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.properties p
  where p.organizacao_id in (select public.minhas_organizacoes(p_papeis))
$$;

/** Imóveis da organização padrão (RDS): usado pelas políticas antigas, que continuam valendo só para a RDS. */
create or replace function public.imoveis_da_padrao() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.properties p where p.organizacao_id = public.organizacao_padrao()
$$;

revoke all on function public.imoveis_das_organizacoes(text[]), public.imoveis_da_padrao() from public, anon;
grant execute on function public.imoveis_das_organizacoes(text[]), public.imoveis_da_padrao() to authenticated, service_role;

-- 2. is_admin / is_staff: o papel antigo (profiles.role) vale só para quem é membro da RDS -----------------------
-- Garante que "admin" e "consultor" sejam sempre equipe da RDS, nunca de outra empresa.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.organizacao_membros m on m.user_id = p.id and m.organizacao_id = public.organizacao_padrao()
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.organizacao_membros m on m.user_id = p.id and m.organizacao_id = public.organizacao_padrao()
    where p.id = (select auth.uid()) and p.role in ('admin', 'consultor')
  );
$$;

-- Quem ganhar perfil admin/consultor do jeito antigo (direto no banco) vira membro da RDS automaticamente,
-- e o papel acompanha a troca de perfil.
create or replace function public.perfil_vira_membro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.organizacao_membros (organizacao_id, user_id, papel)
  values (public.organizacao_padrao(), new.id, case new.role when 'admin' then 'administrador' else 'leitura' end)
  on conflict (organizacao_id, user_id) do update set papel = case
    when new.role = 'admin' and public.organizacao_membros.papel in ('proprietario', 'administrador') then public.organizacao_membros.papel
    when new.role = 'admin' then 'administrador'
    when public.organizacao_membros.papel in ('gerente', 'corretor', 'leitura') then public.organizacao_membros.papel
    else 'leitura' end;
  return null;
end $$;
revoke all on function public.perfil_vira_membro() from public, anon, authenticated;
drop trigger if exists profiles_vira_membro on public.profiles;
create trigger profiles_vira_membro after insert or update of role on public.profiles
  for each row execute function public.perfil_vira_membro();

-- 3. Interações (contatos, cliques, visitas): guardam o imóvel mesmo depois de excluído, então ganham organização ---
do $$
declare padrao uuid := public.organizacao_padrao();
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'property_interactions' and column_name = 'organizacao_id') then
    execute format('alter table public.property_interactions add column organizacao_id uuid not null default %L references public.organizacoes(id)', padrao);
  end if;
end $$;
alter table public.property_interactions alter column organizacao_id set default public.organizacao_padrao();
create index if not exists property_interactions_organizacao_idx on public.property_interactions (organizacao_id, occurred_at desc);

create or replace function public.interacao_da_organizacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.property_id is not null then
    select p.organizacao_id into new.organizacao_id from public.properties p where p.id = new.property_id;
  end if;
  if new.organizacao_id is null then new.organizacao_id := public.organizacao_padrao(); end if;
  return new;
end $$;
revoke all on function public.interacao_da_organizacao() from public, anon, authenticated;
drop trigger if exists property_interactions_organizacao on public.property_interactions;
create trigger property_interactions_organizacao before insert on public.property_interactions
  for each row execute function public.interacao_da_organizacao();

-- 4. Políticas das tabelas ligadas ao imóvel ---------------------------------------------------------------------
-- 4a. As antigas continuam, restritas aos imóveis da RDS.
drop policy if exists "Admins manage property images" on public.property_images;
create policy "Admins manage property images" on public.property_images for all to authenticated
  using ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()))
  with check ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()));
drop policy if exists "Admins manage property videos" on public.property_videos;
create policy "Admins manage property videos" on public.property_videos for all to authenticated
  using ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()))
  with check ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()));
drop policy if exists "Admins manage property links" on public.property_links;
create policy "Admins manage property links" on public.property_links for all to authenticated
  using ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()))
  with check ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()));
drop policy if exists "Admins view status history" on public.property_status_history;
create policy "Admins view status history" on public.property_status_history for select to authenticated
  using ((select public.is_admin()) and property_id in (select public.imoveis_da_padrao()));
drop policy if exists "Admins manage property integrations" on public.imovel_integracoes;
create policy "Admins manage property integrations" on public.imovel_integracoes for all to authenticated
  using ((select public.is_admin()) and imovel_id in (select public.imoveis_da_padrao()))
  with check ((select public.is_admin()) and imovel_id in (select public.imoveis_da_padrao()));

do $$
declare
  t text[];
begin
  -- tabela, coluna do imóvel, nome da política de leitura da equipe
  foreach t slice 1 in array array[
    ['property_images', 'property_id', 'equipe lê'],
    ['property_videos', 'property_id', 'equipe lê'],
    ['property_links', 'property_id', 'equipe lê'],
    ['property_status_history', 'property_id', 'equipe lê'],
    ['imovel_integracoes', 'imovel_id', 'equipe lê'],
    ['imovel_propostas', 'imovel_id', 'equipe lê propostas'],
    ['imovel_visitas', 'imovel_id', 'equipe lê visitas'],
    ['imovel_links_proprietario', 'imovel_id', 'equipe lê links do proprietário'],
    ['imovel_acompanhamento_historico', 'imovel_id', 'equipe lê histórico do acompanhamento']
  ] loop
    execute format('drop policy if exists %I on public.%I', t[3], t[1]);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.is_staff()) and %I in (select public.imoveis_da_padrao()))', t[3], t[1], t[2]);
    -- 4b. Nova: membros leem os dados dos imóveis da própria organização.
    execute format('drop policy if exists "membros leem dados dos imóveis da organização" on public.%I', t[1]);
    execute format('create policy "membros leem dados dos imóveis da organização" on public.%I for select to authenticated using (%I in (select public.imoveis_das_organizacoes()))', t[1], t[2]);
  end loop;

  -- Fotos, vídeos, links e portais marcados: os papéis de edição cuidam dos imóveis da própria organização.
  foreach t slice 1 in array array[['property_images', 'property_id'], ['property_videos', 'property_id'], ['property_links', 'property_id'], ['imovel_integracoes', 'imovel_id']] loop
    execute format('drop policy if exists "papéis de edição cuidam dos dados dos imóveis" on public.%I', t[1]);
    execute format('create policy "papéis de edição cuidam dos dados dos imóveis" on public.%I for all to authenticated using (%2$I in (select public.imoveis_das_organizacoes(array[''proprietario'',''administrador'',''gerente'',''corretor'']))) with check (%2$I in (select public.imoveis_das_organizacoes(array[''proprietario'',''administrador'',''gerente'',''corretor''])))', t[1], t[2]);
  end loop;

  -- Propostas e visitas: a equipe da RDS segue como antes; nas outras, papéis de edição cadastram e editam, gestão exclui.
  foreach t slice 1 in array array[['imovel_propostas', 'propostas'], ['imovel_visitas', 'visitas']] loop
    execute format('drop policy if exists %I on public.%I', 'equipe cadastra ' || t[2], t[1]);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.is_staff()) and imovel_id in (select public.imoveis_da_padrao()))', 'equipe cadastra ' || t[2], t[1]);
    execute format('drop policy if exists %I on public.%I', 'equipe edita ' || t[2], t[1]);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.is_staff()) and imovel_id in (select public.imoveis_da_padrao())) with check ((select public.is_staff()) and imovel_id in (select public.imoveis_da_padrao()))', 'equipe edita ' || t[2], t[1]);
    execute format('drop policy if exists %I on public.%I', 'admin exclui ' || t[2], t[1]);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.is_admin()) and imovel_id in (select public.imoveis_da_padrao()))', 'admin exclui ' || t[2], t[1]);
    execute format('drop policy if exists "papéis de edição registram" on public.%I', t[1]);
    execute format('create policy "papéis de edição registram" on public.%I for insert to authenticated with check (imovel_id in (select public.imoveis_das_organizacoes(array[''proprietario'',''administrador'',''gerente'',''corretor''])))', t[1]);
    execute format('drop policy if exists "papéis de edição alteram" on public.%I', t[1]);
    execute format('create policy "papéis de edição alteram" on public.%I for update to authenticated using (imovel_id in (select public.imoveis_das_organizacoes(array[''proprietario'',''administrador'',''gerente'',''corretor'']))) with check (imovel_id in (select public.imoveis_das_organizacoes(array[''proprietario'',''administrador'',''gerente'',''corretor''])))', t[1]);
    execute format('drop policy if exists "gestão exclui" on public.%I', t[1]);
    execute format('create policy "gestão exclui" on public.%I for delete to authenticated using (imovel_id in (select public.imoveis_das_organizacoes(array[''proprietario'',''administrador'',''gerente''])))', t[1]);
  end loop;
end $$;

-- Interações: pela organização gravada na própria interação.
drop policy if exists "Admins can view property interactions" on public.property_interactions;
create policy "Admins can view property interactions" on public.property_interactions for select to authenticated
  using ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao()));
drop policy if exists "equipe lê" on public.property_interactions;
create policy "equipe lê" on public.property_interactions for select to authenticated
  using ((select public.is_staff()) and organizacao_id = (select public.organizacao_padrao()));
drop policy if exists "Admins can register property visits" on public.property_interactions;
create policy "Admins can register property visits" on public.property_interactions for insert to authenticated
  with check ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao())
    and interaction_type = any (array['visit_requested', 'visit_completed']));
drop policy if exists "Admins can delete interactions of deleted properties" on public.property_interactions;
create policy "Admins can delete interactions of deleted properties" on public.property_interactions for delete to authenticated
  using ((select public.is_admin()) and organizacao_id = (select public.organizacao_padrao())
    and (property_id is null or not exists (select 1 from public.properties p where p.id = property_interactions.property_id)));
drop policy if exists "membros leem interações da organização" on public.property_interactions;
create policy "membros leem interações da organização" on public.property_interactions for select to authenticated
  using (organizacao_id in (select public.minhas_organizacoes()));
drop policy if exists "gestão apaga interações de imóveis excluídos" on public.property_interactions;
create policy "gestão apaga interações de imóveis excluídos" on public.property_interactions for delete to authenticated
  using (organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente']))
    and (property_id is null or not exists (select 1 from public.properties p where p.id = property_interactions.property_id)));

-- Perfis: o administrador da RDS cuida só dos perfis de quem não é de outra empresa.
drop policy if exists "Admins can manage profiles" on public.profiles;
create policy "Admins can manage profiles" on public.profiles for all to authenticated
  using ((select public.is_admin()) and not exists (select 1 from public.organizacao_membros m where m.user_id = profiles.id and m.organizacao_id <> (select public.organizacao_padrao())))
  with check ((select public.is_admin()) and not exists (select 1 from public.organizacao_membros m where m.user_id = profiles.id and m.organizacao_id <> (select public.organizacao_padrao())));
drop policy if exists "Admins can view profiles" on public.profiles;
create policy "Admins can view profiles" on public.profiles for select to authenticated
  using ((select public.is_admin()) and not exists (select 1 from public.organizacao_membros m where m.user_id = profiles.id and m.organizacao_id <> (select public.organizacao_padrao())));

-- 5. Código do imóvel único por organização (era único no sistema todo) --------------------------------------------
create unique index if not exists properties_organizacao_code_key on public.properties (organizacao_id, code);
alter table public.properties drop constraint if exists properties_code_key;

-- 6. Site público, feeds e inteligência de mercado: só a RDS -------------------------------------------------------
-- O site público é o da RDS. Nome e telefone do proprietário deixam de sair no site (continuam no painel).
-- As colunas ficam na view (vazias) para não quebrar quem lê; a view não é recriada do zero, para manter as políticas
-- de fotos, vídeos e links que dependem dela.
create or replace view public.public_properties with (security_invoker = false) as
 SELECT id, code, title, type, purpose, status, captor_id, broker_id, state, city, neighborhood, sale_price, rent_price,
    condo_fee, property_tax, tax_frequency, total_area, private_area, bedrooms, suites, bathrooms, parking_spaces, floor,
    construction_year, furnished, financing, trade, features, description, featured, created_at,
    NULL::text AS owner_name,
    NULL::text AS owner_phone,
    living_rooms, social_balcony, infrastructure, service_areas, leisure_areas, intimate_features, closets, floor_types,
    show_watermark, watermark_position, watermark_transparency, exclusive
   FROM public.properties
  WHERE status = 'PUBLICADO'::public.property_status
    AND organizacao_id = (SELECT o.id FROM public.organizacoes o WHERE o.padrao);

create or replace view public.public_captors with (security_invoker = false) as
 SELECT id, name, photo_url, phone, whatsapp, active FROM public.captors
  WHERE active = true AND organizacao_id = (SELECT o.id FROM public.organizacoes o WHERE o.padrao);
create or replace view public.public_brokers with (security_invoker = false) as
 SELECT id, name, photo_url, phone, whatsapp, active FROM public.brokers
  WHERE active = true AND organizacao_id = (SELECT o.id FROM public.organizacoes o WHERE o.padrao);

-- Inteligência de mercado, histórico de preços e visualizações do site: base de dados da RDS.
create or replace view public.imoveis_inteligencia with (security_invoker = true) as
 WITH locais AS (
         SELECT p.id,
            p.code,
            p.title,
            p.type,
            p.purpose,
            p.status,
            p.captor_id,
            p.broker_id,
            p.zip_code,
            p.state,
            p.city,
            p.neighborhood,
            p.address,
            p.number,
            p.complement,
            p.sale_price,
            p.rent_price,
            p.condo_fee,
            p.property_tax,
            p.tax_frequency,
            p.total_area,
            p.private_area,
            p.bedrooms,
            p.suites,
            p.bathrooms,
            p.parking_spaces,
            p.floor,
            p.construction_year,
            p.furnished,
            p.financing,
            p.trade,
            p.features,
            p.description,
            p.featured,
            p.created_at,
            p.updated_at,
            p.owner_name,
            p.owner_phone,
            p.living_rooms,
            p.social_balcony,
            p.infrastructure,
            p.service_areas,
            p.leisure_areas,
            p.intimate_features,
            p.closets,
            p.floor_types,
            p.dfimoveis_type,
            p.dfimoveis_subtype,
            p.land_area,
            p.show_watermark,
            p.watermark_position,
            p.watermark_transparency,
            p.exclusive,
            p.olx_property_type,
            (chave_local(p.state) = ANY (ARRAY['df'::text, 'distrito federal'::text])) AS no_df,
                CASE
                    WHEN (p.type = 'AREA'::text) THEN 'Área'::text
                    ELSE p.type
                END AS tipo
           FROM properties p
          WHERE p.organizacao_id = (SELECT o.id FROM organizacoes o WHERE o.padrao)
        ), areas AS (
         SELECT l.id,
            l.code,
            l.title,
            l.type,
            l.purpose,
            l.status,
            l.captor_id,
            l.broker_id,
            l.zip_code,
            l.state,
            l.city,
            l.neighborhood,
            l.address,
            l.number,
            l.complement,
            l.sale_price,
            l.rent_price,
            l.condo_fee,
            l.property_tax,
            l.tax_frequency,
            l.total_area,
            l.private_area,
            l.bedrooms,
            l.suites,
            l.bathrooms,
            l.parking_spaces,
            l.floor,
            l.construction_year,
            l.furnished,
            l.financing,
            l.trade,
            l.features,
            l.description,
            l.featured,
            l.created_at,
            l.updated_at,
            l.owner_name,
            l.owner_phone,
            l.living_rooms,
            l.social_balcony,
            l.infrastructure,
            l.service_areas,
            l.leisure_areas,
            l.intimate_features,
            l.closets,
            l.floor_types,
            l.dfimoveis_type,
            l.dfimoveis_subtype,
            l.land_area,
            l.show_watermark,
            l.watermark_position,
            l.watermark_transparency,
            l.exclusive,
            l.olx_property_type,
            l.no_df,
            l.tipo,
                CASE
                    WHEN (l.tipo = ANY (ARRAY['Terreno'::text, 'Chácara'::text, 'Área'::text])) THEN 'TERRENO'::text
                    ELSE 'CONSTRUIDA'::text
                END AS base_area,
                CASE
                    WHEN (l.tipo = ANY (ARRAY['Terreno'::text, 'Chácara'::text, 'Área'::text])) THEN COALESCE(NULLIF(l.land_area, (0)::numeric), NULLIF(l.total_area, (0)::numeric))
                    ELSE NULLIF(l.private_area, (0)::numeric)
                END AS area_informada
           FROM locais l
        )
 SELECT a.id,
    a.code AS codigo,
    a.tipo,
    (a.purpose)::text AS finalidade,
    (a.status)::text AS status,
    a.created_at AS cadastrado_em,
    ((a.status)::text = 'PUBLICADO'::text) AS disponivel,
    a.no_df,
        CASE
            WHEN (NOT a.no_df) THEN (btrim(a.city) ||
            CASE
                WHEN (chave_local(a.state) = ANY (ARRAY['go'::text, 'goias'::text])) THEN ' (GO)'::text
                ELSE ((' ('::text || btrim(a.state)) || ')'::text)
            END)
            ELSE COALESCE(b.regiao, c.regiao, 'Região não identificada'::text)
        END AS regiao,
    COALESCE(
        CASE
            WHEN a.no_df THEN b.bairro
            ELSE NULL::text
        END, NULLIF(btrim(a.neighborhood), ''::text), 'Não informado'::text) AS bairro,
        CASE
            WHEN (((a.purpose)::text = ANY (ARRAY['VENDA'::text, 'AMBOS'::text])) AND (a.sale_price >= (1000)::numeric)) THEN a.sale_price
            ELSE NULL::numeric
        END AS preco_venda,
        CASE
            WHEN (((a.purpose)::text = ANY (ARRAY['ALUGUEL'::text, 'AMBOS'::text])) AND (a.rent_price >= (50)::numeric)) THEN a.rent_price
            ELSE NULL::numeric
        END AS preco_aluguel,
    a.base_area,
    a.area_informada,
        CASE
            WHEN (a.area_informada >= (
            CASE
                WHEN (a.tipo = ANY (ARRAY['Chácara'::text, 'Área'::text])) THEN 1000
                WHEN (a.tipo = 'Terreno'::text) THEN 50
                ELSE 10
            END)::numeric) THEN a.area_informada
            ELSE NULL::numeric
        END AS area_m2,
    a.bedrooms AS quartos
   FROM ((areas a
     LEFT JOIN regioes_bairros b ON ((b.chave = chave_local(a.neighborhood))))
     LEFT JOIN regioes_bairros c ON ((c.chave = chave_local(a.city))));

-- 7. Arquivos de fotos (bucket property-images) ---------------------------------------------------------------------
-- Os arquivos não mudam de lugar. A pasta já diz de quem é: "<id do imóvel>/...", "kenlo/<id do imóvel>/..." ou,
-- a partir de agora, "org/<id da organização>/..." (fotos da equipe de outras empresas). "team/" e "site/" são da RDS.
create or replace function public.arquivo_da_padrao(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  pasta text[] := string_to_array(p_nome, '/');
  imovel text;
begin
  if pasta[1] = 'org' then return pasta[2] = public.organizacao_padrao()::text; end if;
  imovel := case when pasta[1] = 'kenlo' then pasta[2] else pasta[1] end;
  if imovel ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    -- Imóvel de outra organização: não é da RDS. Imóvel já excluído: segue a regra antiga.
    return not exists (select 1 from public.properties p where p.id = imovel::uuid and p.organizacao_id <> public.organizacao_padrao());
  end if;
  return true;
end $$;

create or replace function public.pode_gravar_arquivo(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare pasta text[] := string_to_array(p_nome, '/');
begin
  if pasta[1] = 'org' then
    return pasta[2] in (select x::text from public.minhas_organizacoes(array['proprietario','administrador','gerente']) x);
  end if;
  if pasta[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return exists (select 1 from public.properties p where p.id = pasta[1]::uuid
      and p.organizacao_id in (select public.minhas_organizacoes(array['proprietario','administrador','gerente','corretor'])));
  end if;
  return false;
end $$;
revoke all on function public.arquivo_da_padrao(text), public.pode_gravar_arquivo(text) from public, anon;
grant execute on function public.arquivo_da_padrao(text), public.pode_gravar_arquivo(text) to authenticated, service_role;

drop policy if exists "Admins upload property images" on storage.objects;
create policy "Admins upload property images" on storage.objects for insert to authenticated
  with check (bucket_id = 'property-images' and (select public.is_admin()) and public.arquivo_da_padrao(name));
drop policy if exists "Admins update property images" on storage.objects;
create policy "Admins update property images" on storage.objects for update to authenticated
  using (bucket_id = 'property-images' and (select public.is_admin()) and public.arquivo_da_padrao(name))
  with check (bucket_id = 'property-images' and (select public.is_admin()) and public.arquivo_da_padrao(name));
drop policy if exists "Admins delete property images" on storage.objects;
create policy "Admins delete property images" on storage.objects for delete to authenticated
  using (bucket_id = 'property-images' and (select public.is_admin()) and public.arquivo_da_padrao(name));
drop policy if exists "organização envia fotos" on storage.objects;
create policy "organização envia fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'property-images' and public.pode_gravar_arquivo(name));
drop policy if exists "organização altera fotos" on storage.objects;
create policy "organização altera fotos" on storage.objects for update to authenticated
  using (bucket_id = 'property-images' and public.pode_gravar_arquivo(name))
  with check (bucket_id = 'property-images' and public.pode_gravar_arquivo(name));
drop policy if exists "organização apaga fotos" on storage.objects;
create policy "organização apaga fotos" on storage.objects for delete to authenticated
  using (bucket_id = 'property-images' and public.pode_gravar_arquivo(name));

-- 8. Acompanhamento: pela organização do imóvel ----------------------------------------------------------------------
create or replace function public.acompanhamento_admin(p_imovel uuid, p_de date default null, p_ate date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  imovel jsonb;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  de date; ate date := least(coalesce(p_ate, hoje), hoje);
begin
  if not exists (select 1 from public.organizacao_membros where user_id = (select auth.uid())) then
    raise exception 'Apenas a equipe acessa o acompanhamento.' using errcode = '42501';
  end if;
  if not public.membro_da_organizacao((select p.organizacao_id from public.properties p where p.id = p_imovel)) then
    raise exception 'Imóvel não encontrado.';
  end if;
  imovel := public.acompanhamento_imovel(p_imovel);
  if imovel is null then raise exception 'Imóvel não encontrado.'; end if;
  de := coalesce(p_de, (coalesce((imovel->>'anunciado_desde')::timestamptz, (imovel->>'created_at')::timestamptz) at time zone 'America/Sao_Paulo')::date);
  if de > ate then de := ate; end if;
  if ate - de > 730 then de := ate - 730; end if;
  return jsonb_build_object('imovel', imovel, 'numeros', public.acompanhamento_numeros(p_imovel, de, ate),
    'interacoes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.interaction_type, 'quando', x.occurred_at, 'nome', x.interested_name,
        'email', x.interested_email, 'telefone', x.interested_phone, 'origem', x.visit_origin) order by x.occurred_at desc), '[]'::jsonb)
      from public.property_interactions x where x.property_id = p_imovel and x.interaction_type in ('whatsapp_click', 'contact_received', 'email_sent')
        and (x.occurred_at at time zone 'America/Sao_Paulo')::date between de and ate));
end $function$;

create or replace function public.gerar_link_acompanhamento(p_imovel uuid)
returns text language plpgsql security definer set search_path = '' as $function$
declare codigo text; org uuid;
begin
  -- Trava o imóvel: dois pedidos ao mesmo tempo não criam dois links.
  select organizacao_id into org from public.properties where id = p_imovel for update;
  if not found or not public.membro_da_organizacao(org) then raise exception 'Imóvel não encontrado.'; end if;
  if not public.edita_imoveis(org) then raise exception 'Apenas administradores podem compartilhar o acompanhamento.' using errcode = '42501'; end if;
  select token into codigo from public.imovel_links_proprietario where imovel_id = p_imovel and revogado_em is null;
  if codigo is null then
    codigo := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into public.imovel_links_proprietario (imovel_id, token) values (p_imovel, codigo);
  end if;
  return codigo;
end $function$;

-- 9. Membros: listar, trocar papel, remover (cadastrar conta nova é pela função organizacao-membros) ----------------
/** Papel mais alto que quem gerencia pode dar ou mexer: só o proprietário mexe em proprietário/administrador. */
create or replace function public.pode_mexer_no_papel(p_meu text, p_papel text) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_meu = 'proprietario' then true
    when p_meu = 'administrador' then p_papel in ('administrador', 'gerente', 'corretor', 'leitura')
    when p_meu = 'gerente' then p_papel in ('gerente', 'corretor', 'leitura')
    else false end
$$;

/** Na RDS o perfil antigo acompanha o papel: proprietário/administrador = admin, os demais = consultor. */
create or replace function public.sincroniza_perfil_rds(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare papel_rds text;
begin
  select papel into papel_rds from public.organizacao_membros where organizacao_id = public.organizacao_padrao() and user_id = p_user;
  if papel_rds is null then
    delete from public.profiles where id = p_user;
  else
    insert into public.profiles (id, role, full_name)
    values (p_user, case when papel_rds in ('proprietario', 'administrador') then 'admin' else 'consultor' end,
      (select coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)) from auth.users u where u.id = p_user))
    on conflict (id) do update set role = excluded.role;
  end if;
end $$;

create or replace function public.membros_da_organizacao() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := public.organizacao_atual();
begin
  if not public.membro_da_organizacao(org) then raise exception 'Apenas membros veem a equipe.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', m.user_id, 'papel', m.papel, 'desde', m.criado_em, 'eu', m.user_id = (select auth.uid()),
      'nome', coalesce(nullif(p.full_name, ''), u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
      'login', case when u.email like '%@rds.local' then split_part(u.email, '@', 1) else u.email end,
      'ultimo_acesso', u.last_sign_in_at)
    order by array_position(array['proprietario','administrador','gerente','corretor','leitura'], m.papel), coalesce(p.full_name, u.email)), '[]'::jsonb)
    from public.organizacao_membros m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.organizacao_id = org);
end $$;

create or replace function public.alterar_papel_membro(p_user uuid, p_papel text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := public.organizacao_atual();
  meu text := public.papel_na_organizacao(org);
  atual text;
begin
  if p_papel not in ('proprietario', 'administrador', 'gerente', 'corretor', 'leitura') then raise exception 'Papel inválido.'; end if;
  if not public.gerencia_organizacao(org) then raise exception 'Apenas a gestão altera a equipe.' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'Você não pode alterar o seu próprio papel.'; end if;
  select papel into atual from public.organizacao_membros where organizacao_id = org and user_id = p_user for update;
  if atual is null then raise exception 'Usuário não encontrado na equipe.'; end if;
  if not public.pode_mexer_no_papel(meu, atual) or not public.pode_mexer_no_papel(meu, p_papel) then
    raise exception 'Seu papel não permite essa alteração.' using errcode = '42501';
  end if;
  update public.organizacao_membros set papel = p_papel where organizacao_id = org and user_id = p_user;
  if org = public.organizacao_padrao() then perform public.sincroniza_perfil_rds(p_user); end if;
end $$;

create or replace function public.remover_membro(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  org uuid := public.organizacao_atual();
  meu text := public.papel_na_organizacao(org);
  atual text;
begin
  if not public.gerencia_organizacao(org) then raise exception 'Apenas a gestão altera a equipe.' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'Você não pode remover a si mesmo.'; end if;
  select papel into atual from public.organizacao_membros where organizacao_id = org and user_id = p_user for update;
  if atual is null then raise exception 'Usuário não encontrado na equipe.'; end if;
  if not public.pode_mexer_no_papel(meu, atual) then raise exception 'Seu papel não permite essa alteração.' using errcode = '42501'; end if;
  delete from public.organizacao_membros where organizacao_id = org and user_id = p_user;
  if org = public.organizacao_padrao() then perform public.sincroniza_perfil_rds(p_user); end if;
end $$;

/** Usado pela função organizacao-membros (com a sessão de quem pediu): confere a permissão e devolve a organização. */
create or replace function public.pode_adicionar_membro(p_papel text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare org uuid := public.organizacao_atual();
begin
  if p_papel not in ('proprietario', 'administrador', 'gerente', 'corretor', 'leitura') then raise exception 'Papel inválido.'; end if;
  if not public.gerencia_organizacao(org) then raise exception 'Apenas a gestão altera a equipe.' using errcode = '42501'; end if;
  if not public.pode_mexer_no_papel(public.papel_na_organizacao(org), p_papel) then raise exception 'Seu papel não permite dar esse acesso.' using errcode = '42501'; end if;
  return org;
end $$;

-- Mesmas regras do trigger, para quando o serviço grava direto.
revoke all on function public.pode_mexer_no_papel(text, text), public.sincroniza_perfil_rds(uuid) from public, anon, authenticated;
grant execute on function public.sincroniza_perfil_rds(uuid) to service_role;
revoke all on function public.membros_da_organizacao(), public.alterar_papel_membro(uuid, text), public.remover_membro(uuid), public.pode_adicionar_membro(text) from public, anon;
grant execute on function public.membros_da_organizacao(), public.alterar_papel_membro(uuid, text), public.remover_membro(uuid), public.pode_adicionar_membro(text) to authenticated;

-- 10. Resumo do painel: diz também se é a organização padrão (módulos do site, portais e YouTube são da RDS) --------
create or replace function public.minha_organizacao() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  org uuid;
  resultado jsonb;
begin
  select organizacao_id into org from public.organizacao_membros where user_id = (select auth.uid()) order by criado_em limit 1;
  if org is null then return null; end if;
  select jsonb_build_object(
    'id', o.id, 'nome', o.nome, 'slug', o.slug, 'tipo', o.tipo, 'padrao', o.padrao,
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

-- Para desfazer (não apaga dados):
--   recriar public_properties com owner_name/owner_phone reais e sem o filtro de organização (idem public_captors,
--     public_brokers e imoveis_inteligencia sem o "WHERE p.organizacao_id = ...");
--   alter table public.properties add constraint properties_code_key unique (code); drop index public.properties_organizacao_code_key;
--   recriar as políticas antigas sem "and ... in (select public.imoveis_da_padrao())" e apagar as novas
--     ("membros leem dados dos imóveis da organização", "papéis de edição cuidam dos dados dos imóveis",
--     "papéis de edição registram", "papéis de edição alteram", "gestão exclui", "membros leem interações da organização",
--     "gestão apaga interações de imóveis excluídos", "organização envia/altera/apaga fotos");
--   recriar is_admin/is_staff só com profiles; drop trigger profiles_vira_membro on public.profiles;
--   drop trigger property_interactions_organizacao on public.property_interactions; alter table public.property_interactions drop column organizacao_id;
--   recriar acompanhamento_admin e gerar_link_acompanhamento com is_staff()/is_admin() (migration 20261221120000);
--   drop function public.membros_da_organizacao(), public.alterar_papel_membro(uuid, text), public.remover_membro(uuid),
--     public.pode_adicionar_membro(text), public.sincroniza_perfil_rds(uuid), public.pode_mexer_no_papel(text, text),
--     public.arquivo_da_padrao(text), public.pode_gravar_arquivo(text), public.imoveis_das_organizacoes(text[]),
--     public.imoveis_da_padrao(), public.perfil_vira_membro(), public.interacao_da_organizacao();
