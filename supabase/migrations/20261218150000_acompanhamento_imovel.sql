-- Acompanhamento do imóvel: propostas, visitas, histórico das alterações e link do proprietário.
-- Métricas não ganham tabela nova: vêm de eventos_visualizacao, property_interactions, property_videos,
-- property_publications e youtube_video_metrics, que já existem.
-- Segurança: só administradores (is_admin) leem e gravam. O proprietário não tem conta: lê por um link com
-- código aleatório, e só pela função acompanhamento_proprietario, que devolve números e datas, nunca dados de interessados.

-- 1. Propostas
create table if not exists public.imovel_propostas (
  id uuid primary key default gen_random_uuid(),
  imovel_id uuid not null references public.properties(id) on delete cascade,
  recebida_em date not null,
  interessado text not null check (length(btrim(interessado)) between 1 and 200),
  valor numeric(14,2) not null check (valor > 0),
  -- A imobiliária escolhe, em cada proposta, se o proprietário vê o valor.
  mostrar_valor boolean not null default false,
  observacoes text check (observacoes is null or length(observacoes) <= 4000),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists imovel_propostas_imovel_idx on public.imovel_propostas (imovel_id, recebida_em);

-- 2. Visitas
create table if not exists public.imovel_visitas (
  id uuid primary key default gen_random_uuid(),
  imovel_id uuid not null references public.properties(id) on delete cascade,
  visitada_em date not null,
  interessado text not null check (length(btrim(interessado)) between 1 and 200),
  observacoes text check (observacoes is null or length(observacoes) <= 4000),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists imovel_visitas_imovel_idx on public.imovel_visitas (imovel_id, visitada_em);

-- 3. Link do proprietário: um ativo por imóvel; renovar revoga o anterior.
create table if not exists public.imovel_links_proprietario (
  id uuid primary key default gen_random_uuid(),
  imovel_id uuid not null references public.properties(id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid(),
  revogado_em timestamptz,
  ultimo_acesso_em timestamptz,
  acessos integer not null default 0
);
create unique index if not exists imovel_links_proprietario_ativo on public.imovel_links_proprietario (imovel_id) where revogado_em is null;

-- 4. Histórico de cada registro (quem criou, alterou ou excluiu, e o que mudou)
create table if not exists public.imovel_acompanhamento_historico (
  id bigint generated always as identity primary key,
  -- Sem chave estrangeira: excluir o imóvel não pode falhar por causa do histórico (ele é apagado junto, abaixo).
  imovel_id uuid not null,
  registro text not null check (registro in ('proposta', 'visita', 'link')),
  registro_id uuid not null,
  acao text not null check (acao in ('criado', 'alterado', 'excluido', 'revogado')),
  antes jsonb,
  depois jsonb,
  usuario_id uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists imovel_acompanhamento_historico_imovel_idx on public.imovel_acompanhamento_historico (imovel_id, criado_em desc);

-- Um registro nunca muda de imóvel; carimbo de alteração; histórico automático.
create or replace function public.acompanhamento_registro() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tipo text := case tg_table_name when 'imovel_propostas' then 'proposta' when 'imovel_visitas' then 'visita' else 'link' end;
begin
  if tg_op = 'UPDATE' then
    if new.imovel_id is distinct from old.imovel_id then raise exception 'Um registro do acompanhamento não pode mudar de imóvel.'; end if;
    if tipo <> 'link' then new.atualizado_em := now(); new.atualizado_por := auth.uid(); new.criado_em := old.criado_em; new.criado_por := old.criado_por; end if;
    if tipo = 'link' then
      if to_jsonb(new)->>'token' is distinct from to_jsonb(old)->>'token' then raise exception 'O código do link não pode ser alterado.'; end if;
    end if;
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.acompanhamento_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tipo text := case tg_table_name when 'imovel_propostas' then 'proposta' when 'imovel_visitas' then 'visita' else 'link' end;
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'token' end;
  depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'token' end;
  acao text := case tg_op when 'INSERT' then 'criado' when 'DELETE' then 'excluido' else 'alterado' end;
begin
  -- Exclusão do próprio imóvel (cascata): não registra; o histórico dele é apagado junto.
  if tg_op = 'DELETE' and not exists (select 1 from public.properties where id = old.imovel_id) then return null; end if;
  if tipo = 'link' and tg_op = 'UPDATE' then
    -- Acesso do proprietário (contador) não é alteração administrativa.
    if old.revogado_em is null and new.revogado_em is not null then acao := 'revogado'; else return null; end if;
  end if;
  insert into public.imovel_acompanhamento_historico (imovel_id, registro, registro_id, acao, antes, depois)
  values (coalesce(new.imovel_id, old.imovel_id), tipo, coalesce(new.id, old.id), acao, antes, depois);
  return null;
end $$;

drop trigger if exists imovel_propostas_registro on public.imovel_propostas;
create trigger imovel_propostas_registro before update on public.imovel_propostas for each row execute function public.acompanhamento_registro();
drop trigger if exists imovel_visitas_registro on public.imovel_visitas;
create trigger imovel_visitas_registro before update on public.imovel_visitas for each row execute function public.acompanhamento_registro();
drop trigger if exists imovel_links_registro on public.imovel_links_proprietario;
create trigger imovel_links_registro before update on public.imovel_links_proprietario for each row execute function public.acompanhamento_registro();
drop trigger if exists imovel_propostas_historico on public.imovel_propostas;
create trigger imovel_propostas_historico after insert or update or delete on public.imovel_propostas for each row execute function public.acompanhamento_historico();
drop trigger if exists imovel_visitas_historico on public.imovel_visitas;
create trigger imovel_visitas_historico after insert or update or delete on public.imovel_visitas for each row execute function public.acompanhamento_historico();
drop trigger if exists imovel_links_historico on public.imovel_links_proprietario;
create trigger imovel_links_historico after insert or update on public.imovel_links_proprietario for each row execute function public.acompanhamento_historico();
revoke all on function public.acompanhamento_registro() from public, anon, authenticated;
-- Excluir o imóvel apaga também o histórico do acompanhamento dele.
create or replace function public.acompanhamento_limpa_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.imovel_acompanhamento_historico where imovel_id = old.id;
  return null;
end $$;
drop trigger if exists properties_limpa_acompanhamento on public.properties;
create trigger properties_limpa_acompanhamento after delete on public.properties for each row execute function public.acompanhamento_limpa_historico();
revoke all on function public.acompanhamento_limpa_historico() from public, anon, authenticated;
revoke all on function public.acompanhamento_historico() from public, anon, authenticated;

-- 5. Permissões: só administradores. Consultor (somente leitura), visitantes e o proprietário não acessam as tabelas.
alter table public.imovel_propostas enable row level security;
alter table public.imovel_visitas enable row level security;
alter table public.imovel_links_proprietario enable row level security;
alter table public.imovel_acompanhamento_historico enable row level security;
revoke all on public.imovel_propostas, public.imovel_visitas, public.imovel_links_proprietario, public.imovel_acompanhamento_historico from public, anon, authenticated;
grant select, insert, update, delete on public.imovel_propostas, public.imovel_visitas to authenticated;
grant select on public.imovel_links_proprietario, public.imovel_acompanhamento_historico to authenticated;
grant all on public.imovel_propostas, public.imovel_visitas, public.imovel_links_proprietario, public.imovel_acompanhamento_historico to service_role;

drop policy if exists "admin gerencia propostas" on public.imovel_propostas;
create policy "admin gerencia propostas" on public.imovel_propostas for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin gerencia visitas" on public.imovel_visitas;
create policy "admin gerencia visitas" on public.imovel_visitas for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin lê links do proprietário" on public.imovel_links_proprietario;
create policy "admin lê links do proprietário" on public.imovel_links_proprietario for select to authenticated using (public.is_admin());
drop policy if exists "admin lê histórico do acompanhamento" on public.imovel_acompanhamento_historico;
create policy "admin lê histórico do acompanhamento" on public.imovel_acompanhamento_historico for select to authenticated using (public.is_admin());

-- 6. Link do proprietário: gerar (ou renovar) e revogar. Só administradores.
create or replace function public.gerar_link_acompanhamento(p_imovel uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare novo text;
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem compartilhar o acompanhamento.' using errcode = '42501'; end if;
  if not exists (select 1 from public.properties where id = p_imovel) then raise exception 'Imóvel não encontrado.'; end if;
  update public.imovel_links_proprietario set revogado_em = now() where imovel_id = p_imovel and revogado_em is null;
  -- 64 caracteres de dois UUID aleatórios (gerador criptográfico do Postgres): impossível de adivinhar.
  novo := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.imovel_links_proprietario (imovel_id, token) values (p_imovel, novo);
  return novo;
end $$;

create or replace function public.revogar_link_acompanhamento(p_imovel uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas administradores podem revogar o acompanhamento.' using errcode = '42501'; end if;
  update public.imovel_links_proprietario set revogado_em = now() where imovel_id = p_imovel and revogado_em is null;
end $$;

-- 7. Números do imóvel (mesma conta nas duas visões). Interna: não é chamada direto por ninguém.
create or replace function public.acompanhamento_numeros(p_imovel uuid, p_de date, p_ate date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with fuso as (select 'America/Sao_Paulo'::text as z),
  vistas as (
    select (e.criado_em at time zone (select z from fuso))::date as dia, e.quantidade, e.origem, e.dispositivo
    from public.eventos_visualizacao e where e.imovel_id = p_imovel
  ), contatos as (
    select (x.occurred_at at time zone (select z from fuso))::date as dia, x.interaction_type as tipo
    from public.property_interactions x where x.property_id = p_imovel and x.interaction_type in ('whatsapp_click', 'contact_received', 'email_sent')
  ), dias as (
    select generate_series(p_de, p_ate, interval '1 day')::date as dia
  ), videos as (
    -- Vídeos do imóvel: links cadastrados no imóvel e vídeos publicados pelo painel no YouTube.
    select distinct substring(v.url from '(?:youtu\.be/|[?&]v=|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})') as video_id
    from public.property_videos v where v.property_id = p_imovel
    union
    select distinct p.external_media_id from public.property_publications p join public.publishing_channels c on c.id = p.channel_id
    where c.platform = 'youtube' and coalesce(p.property_id, p.reserved_property_id) = p_imovel and p.status = 'publicada' and p.external_media_id is not null
  )
  select jsonb_build_object(
    'periodo', jsonb_build_object('de', p_de, 'ate', p_ate),
    'visualizacoes', (select coalesce(sum(quantidade), 0) from vistas where dia between p_de and p_ate),
    'visualizacoes_total', (select coalesce(sum(quantidade), 0) from vistas),
    'visualizacoes_desde', (select c.iniciada_em from public.coletas_mercado c where c.indicador = 'VISUALIZACOES'),
    'whatsapp', (select count(*) from contatos where tipo = 'whatsapp_click' and dia between p_de and p_ate),
    'formulario', (select count(*) from contatos where tipo = 'contact_received' and dia between p_de and p_ate),
    'emails_entregues', (select count(*) from contatos where tipo = 'email_sent' and dia between p_de and p_ate),
    'serie', (select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia,
        'visualizacoes', (select coalesce(sum(quantidade), 0) from vistas v where v.dia = d.dia),
        'interacoes', (select count(*) from contatos c where c.dia = d.dia and c.tipo in ('whatsapp_click', 'contact_received'))) order by d.dia), '[]'::jsonb) from dias d),
    'youtube', (select coalesce(jsonb_agg(jsonb_build_object('video_id', v.video_id, 'titulo', m.title, 'miniatura', m.thumbnail_url, 'publicado_em', m.published_at,
        'disponivel', coalesce(m.available, false), 'visualizacoes', m.view_count, 'curtidas', m.like_count, 'comentarios', m.comment_count,
        'atualizado_em', m.synced_at) order by m.view_count desc nulls last), '[]'::jsonb)
      from videos v left join public.youtube_video_metrics m on m.video_id = v.video_id where v.video_id is not null)
  )
$$;
revoke all on function public.acompanhamento_numeros(uuid, date, date) from public, anon, authenticated;

-- Dados do imóvel usados nas duas visões (identificação, fotos, portais e campos que os portais exigem).
create or replace function public.acompanhamento_imovel(p_imovel uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'code', p.code, 'title', p.title, 'type', p.type, 'purpose', p.purpose, 'status', p.status,
    'state', p.state, 'city', p.city, 'neighborhood', p.neighborhood, 'zip_code', p.zip_code, 'description', p.description,
    'sale_price', p.sale_price, 'rent_price', p.rent_price, 'private_area', p.private_area, 'total_area', p.total_area, 'land_area', p.land_area,
    'bedrooms', p.bedrooms, 'bathrooms', p.bathrooms, 'dfimoveis_type', p.dfimoveis_type, 'dfimoveis_subtype', p.dfimoveis_subtype,
    'olx_property_type', p.olx_property_type, 'created_at', p.created_at,
    'anunciado_desde', (select min(h.changed_at) from public.property_status_history h where h.property_id = p.id and h.to_status = 'PUBLICADO'),
    'fotos', (select coalesce(jsonb_agg(i.url order by i.display_order), '[]'::jsonb) from public.property_images i where i.property_id = p.id),
    'portais', (select coalesce(jsonb_agg(jsonb_build_object('portal', g.portal, 'ativo', g.ativo, 'desde', g.criado_em)), '[]'::jsonb) from public.imovel_integracoes g where g.imovel_id = p.id)
  ) from public.properties p where p.id = p_imovel
$$;
revoke all on function public.acompanhamento_imovel(uuid) from public, anon, authenticated;

-- 8. Visão administrativa (só administradores): tudo, inclusive o detalhe das interações.
create or replace function public.acompanhamento_admin(p_imovel uuid, p_de date default null, p_ate date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  imovel jsonb := public.acompanhamento_imovel(p_imovel);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  de date; ate date := least(coalesce(p_ate, hoje), hoje);
begin
  if not public.is_admin() then raise exception 'Apenas administradores acessam o acompanhamento.' using errcode = '42501'; end if;
  if imovel is null then raise exception 'Imóvel não encontrado.'; end if;
  de := coalesce(p_de, (coalesce((imovel->>'anunciado_desde')::timestamptz, (imovel->>'created_at')::timestamptz) at time zone 'America/Sao_Paulo')::date);
  if de > ate then de := ate; end if;
  if ate - de > 730 then de := ate - 730; end if;
  return jsonb_build_object('imovel', imovel, 'numeros', public.acompanhamento_numeros(p_imovel, de, ate),
    'interacoes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.interaction_type, 'quando', x.occurred_at, 'nome', x.interested_name,
        'email', x.interested_email, 'telefone', x.interested_phone, 'origem', x.visit_origin) order by x.occurred_at desc), '[]'::jsonb)
      from public.property_interactions x where x.property_id = p_imovel and x.interaction_type in ('whatsapp_click', 'contact_received', 'email_sent')
        and (x.occurred_at at time zone 'America/Sao_Paulo')::date between de and ate));
end $$;
revoke all on function public.acompanhamento_admin(uuid, date, date) from public, anon;
grant execute on function public.acompanhamento_admin(uuid, date, date) to authenticated;
revoke all on function public.gerar_link_acompanhamento(uuid) from public, anon;
grant execute on function public.gerar_link_acompanhamento(uuid) to authenticated;
revoke all on function public.revogar_link_acompanhamento(uuid) from public, anon;
grant execute on function public.revogar_link_acompanhamento(uuid) to authenticated;

-- 9. Visão do proprietário: pelo código do link, sem conta. Só números e datas: nada de nomes, contatos ou observações.
create or replace function public.acompanhamento_proprietario(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  link public.imovel_links_proprietario;
  imovel jsonb;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  de date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into link from public.imovel_links_proprietario where token = p_token and revogado_em is null;
  if not found then return null; end if;
  update public.imovel_links_proprietario set ultimo_acesso_em = now(), acessos = acessos + 1 where id = link.id;
  imovel := public.acompanhamento_imovel(link.imovel_id);
  if imovel is null then return null; end if;
  de := (coalesce((imovel->>'anunciado_desde')::timestamptz, (imovel->>'created_at')::timestamptz) at time zone 'America/Sao_Paulo')::date;
  if de > hoje then de := hoje; end if;
  if hoje - de > 730 then de := hoje - 730; end if;
  return jsonb_build_object(
    'imovel', imovel,
    'numeros', public.acompanhamento_numeros(link.imovel_id, de, hoje),
    'propostas', (select coalesce(jsonb_agg(jsonb_build_object('data', r.recebida_em, 'valor', case when r.mostrar_valor then r.valor end) order by r.recebida_em, r.criado_em), '[]'::jsonb)
      from public.imovel_propostas r where r.imovel_id = link.imovel_id),
    'visitas', (select coalesce(jsonb_agg(jsonb_build_object('data', v.visitada_em) order by v.visitada_em, v.criado_em), '[]'::jsonb)
      from public.imovel_visitas v where v.imovel_id = link.imovel_id),
    'gerado_em', now()
  );
end $$;
revoke all on function public.acompanhamento_proprietario(text) from public;
grant execute on function public.acompanhamento_proprietario(text) to anon, authenticated;

-- Para desfazer:
--   drop function public.acompanhamento_proprietario(text), public.acompanhamento_admin(uuid, date, date), public.acompanhamento_imovel(uuid),
--     public.acompanhamento_numeros(uuid, date, date), public.gerar_link_acompanhamento(uuid), public.revogar_link_acompanhamento(uuid);
--   drop table public.imovel_acompanhamento_historico, public.imovel_links_proprietario, public.imovel_visitas, public.imovel_propostas;
--   drop trigger properties_limpa_acompanhamento on public.properties;
--   drop function public.acompanhamento_historico(), public.acompanhamento_registro(), public.acompanhamento_limpa_historico();
