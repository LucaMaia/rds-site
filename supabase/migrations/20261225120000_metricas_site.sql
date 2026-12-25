-- MÉTRICAS DO SITE: cada página aberta no site público vira um acesso.
-- Conta todo mundo que navega (visitantes, corretores e a equipe logada, marcada à parte), menos robôs.
-- Não guarda IP, nome nem endereço completo: só um código aleatório do navegador (visitante),
-- um código da visita (sessão, troca após 30 min parado), a página, a origem e o tipo de aparelho.
-- Gravação: registrar_acesso (anon). Leitura: metricas_site (só administradores e consultores).

create table if not exists public.eventos_site (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  visitante uuid not null,
  sessao uuid not null,
  pagina text not null check (pagina in ('inicio', 'resultados', 'imovel', 'privacidade', 'acompanhamento', 'outra')),
  caminho text not null,
  imovel_id uuid,
  origem text,
  dispositivo text check (dispositivo in ('celular', 'tablet', 'computador')),
  equipe boolean not null default false
);
comment on table public.eventos_site is 'Um acesso por página aberta no site público. Sem dados pessoais; apagado após 400 dias.';
create index if not exists eventos_site_criado_idx on public.eventos_site (criado_em);
create index if not exists eventos_site_sessao_idx on public.eventos_site (sessao, criado_em);
create index if not exists eventos_site_visitante_idx on public.eventos_site (visitante, criado_em);
create index if not exists eventos_site_imovel_idx on public.eventos_site (imovel_id, criado_em) where imovel_id is not null;

alter table public.eventos_site enable row level security;
revoke all on public.eventos_site from public, anon, authenticated;

-- Entrada: {visitante, sessao, caminho, origem, dispositivo}. Responde sempre em silêncio.
create or replace function public.registrar_acesso(p_dados jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_agente text := coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'user-agent', '');
  v_visitante uuid; v_sessao uuid; v_caminho text; v_pagina text; v_imovel uuid; v_origem text; v_dispositivo text;
begin
  if pg_column_size(p_dados) > 2000 then return; end if;
  if v_agente = '' or v_agente ~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python|axios|node)' then return; end if;
  v_visitante := (p_dados->>'visitante')::uuid;
  v_sessao := (p_dados->>'sessao')::uuid;
  if v_visitante is null or v_sessao is null then return; end if;
  -- Volume fora do normal (ataque ou erro): para de gravar até a hora seguinte.
  if (select count(*) from public.eventos_site where criado_em > now() - interval '1 hour') >= 20000 then return; end if;

  v_caminho := left(coalesce(split_part(split_part(p_dados->>'caminho', '?', 1), '#', 1), '/'), 200);
  if v_caminho !~ '^/' then v_caminho := '/'; end if;
  v_caminho := regexp_replace(v_caminho, '/+$', '');
  if v_caminho = '' then v_caminho := '/'; end if;
  if v_caminho ~ '^/admin' then return; end if;

  if v_caminho = '/' then v_pagina := 'inicio';
  elsif v_caminho = '/imoveis' then v_pagina := 'resultados';
  elsif v_caminho ~ '^/imoveis/[0-9a-fA-F-]{36}$' then
    v_pagina := 'imovel';
    v_imovel := substring(v_caminho from '[0-9a-fA-F-]{36}$')::uuid;
    if not exists (select 1 from public.properties p where p.id = v_imovel) then v_imovel := null; end if;
  elsif v_caminho = '/privacidade' then v_pagina := 'privacidade';
  -- O link do proprietário é secreto: só a página fica registrada, nunca o código.
  elsif v_caminho ~ '^/acompanhamento' then v_pagina := 'acompanhamento'; v_caminho := '/acompanhamento';
  else v_pagina := 'outra';
  end if;

  v_origem := case when p_dados->>'origem' ~ '^[a-z0-9_-]{1,40}$' then p_dados->>'origem' end;
  v_dispositivo := case when p_dados->>'dispositivo' in ('celular', 'tablet', 'computador') then p_dados->>'dispositivo' end;

  -- A mesma página aberta de novo em até 10 segundos (recarregar, voltar) conta uma vez.
  if exists (select 1 from public.eventos_site e where e.sessao = v_sessao and e.caminho = v_caminho and e.criado_em > now() - interval '10 seconds') then return; end if;

  insert into public.eventos_site (visitante, sessao, pagina, caminho, imovel_id, origem, dispositivo, equipe)
  values (v_visitante, v_sessao, v_pagina, v_caminho, v_imovel, v_origem, v_dispositivo, public.is_staff());
exception when data_exception then return;
end $$;

revoke all on function public.registrar_acesso(jsonb) from public;
grant execute on function public.registrar_acesso(jsonb) to anon, authenticated;

-- Painel de Métricas / Site. Período [p_inicio, p_fim). p_equipe = false deixa de fora os acessos da equipe logada.
create or replace function public.metricas_site(p_inicio timestamptz, p_fim timestamptz, p_equipe boolean default true) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_resultado jsonb;
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;

  with ev as (
    select * from public.eventos_site e where e.criado_em >= p_inicio and e.criado_em < p_fim and (p_equipe or not e.equipe)
  ), sessoes as (
    select s.sessao, min(s.criado_em) as inicio, max(s.criado_em) as fim, count(*) as paginas,
      (array_agg(s.origem order by s.criado_em))[1] as origem,
      (array_agg(s.dispositivo order by s.criado_em))[1] as dispositivo,
      (array_agg(s.visitante order by s.criado_em))[1] as visitante,
      bool_or(s.equipe) as equipe
    from ev s group by s.sessao
  ), primeiro as (
    -- Visitante novo: o primeiro acesso dele em todo o histórico caiu dentro do período.
    select v.visitante from (select distinct visitante from ev) v
    where not exists (select 1 from public.eventos_site a where a.visitante = v.visitante and a.criado_em < p_inicio)
  ), contatos as (
    select i.property_id, count(*) filter (where i.interaction_type = 'whatsapp_click') as whatsapp,
      count(*) filter (where i.interaction_type = 'contact_received') as formulario
    from public.property_interactions i
    where i.occurred_at >= p_inicio and i.occurred_at < p_fim and i.interaction_type in ('whatsapp_click', 'contact_received')
    group by i.property_id
  )
  select jsonb_build_object(
    'agora', (select count(distinct e.sessao) from public.eventos_site e where e.criado_em > now() - interval '5 minutes' and (p_equipe or not e.equipe)),
    'totais', jsonb_build_object(
      'acessos', (select count(*) from ev),
      'visitantes', (select count(distinct visitante) from ev),
      'sessoes', (select count(*) from sessoes),
      'novos', (select count(*) from primeiro),
      'equipe', (select count(*) from sessoes where equipe),
      'paginas_por_sessao', (select round(avg(paginas)::numeric, 1) from sessoes),
      -- Tempo entre a primeira e a última página da visita; visita de uma página só não entra na média.
      'duracao_media', (select round(avg(extract(epoch from fim - inicio))) from sessoes where paginas > 1),
      'saida_rapida', (select round(100.0 * count(*) filter (where paginas = 1) / nullif(count(*), 0)) from sessoes)
    ),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', d.dia, 'visitantes', d.visitantes, 'acessos', d.acessos) order by d.dia) from (
      select (e.criado_em at time zone 'America/Sao_Paulo')::date as dia, count(distinct e.visitante) as visitantes, count(*) as acessos
      from ev e group by 1) d), '[]'::jsonb),
    'por_hora', coalesce((select jsonb_agg(jsonb_build_object('hora', h.hora, 'sessoes', h.sessoes) order by h.hora) from (
      select extract(hour from s.inicio at time zone 'America/Sao_Paulo')::int as hora, count(*) as sessoes from sessoes s group by 1) h), '[]'::jsonb),
    'origens', coalesce((select jsonb_agg(jsonb_build_object('origem', o.origem, 'sessoes', o.total) order by o.total desc) from (
      select coalesce(s.origem, 'direto') as origem, count(*) as total from sessoes s group by 1) o), '[]'::jsonb),
    'dispositivos', coalesce((select jsonb_agg(jsonb_build_object('dispositivo', d.dispositivo, 'sessoes', d.total) order by d.total desc) from (
      select coalesce(s.dispositivo, 'desconhecido') as dispositivo, count(*) as total from sessoes s group by 1) d), '[]'::jsonb),
    'paginas', coalesce((select jsonb_agg(jsonb_build_object('pagina', p.pagina, 'acessos', p.total, 'visitantes', p.visitantes) order by p.total desc) from (
      select e.pagina, count(*) as total, count(distinct e.visitante) as visitantes from ev e group by 1) p), '[]'::jsonb),
    'entradas', coalesce((select jsonb_agg(jsonb_build_object('pagina', x.pagina, 'sessoes', x.total) order by x.total desc) from (
      select f.pagina, count(*) as total from (select distinct on (e.sessao) e.sessao, e.pagina from ev e order by e.sessao, e.criado_em) f group by 1) x), '[]'::jsonb),
    'imoveis', coalesce((select jsonb_agg(jsonb_build_object('imovel_id', m.imovel_id, 'acessos', m.acessos, 'visitantes', m.visitantes,
        'whatsapp', coalesce(c.whatsapp, 0), 'formulario', coalesce(c.formulario, 0)) order by m.visitantes desc, m.acessos desc) from (
      select e.imovel_id, count(*) as acessos, count(distinct e.visitante) as visitantes from ev e where e.imovel_id is not null
      group by 1 order by 3 desc, 2 desc limit 10) m left join contatos c on c.property_id = m.imovel_id), '[]'::jsonb),
    'ultimas_visitas', coalesce((select jsonb_agg(jsonb_build_object('sessao', s.sessao, 'inicio', s.inicio, 'fim', s.fim, 'origem', s.origem,
        'dispositivo', s.dispositivo, 'equipe', s.equipe, 'novo', exists (select 1 from primeiro p where p.visitante = s.visitante),
        'paginas', (select jsonb_agg(jsonb_build_object('pagina', e.pagina, 'caminho', e.caminho, 'imovel_id', e.imovel_id, 'em', e.criado_em) order by e.criado_em)
          from (select * from ev x where x.sessao = s.sessao order by x.criado_em limit 20) e)) order by s.fim desc) from (
      select * from sessoes order by fim desc limit 30) s), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;

revoke all on function public.metricas_site(timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.metricas_site(timestamptz, timestamptz, boolean) to authenticated;

-- Limpeza diária: acessos com mais de 400 dias saem do banco.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'site-acessos-limpeza') then perform cron.unschedule('site-acessos-limpeza'); end if;
  perform cron.schedule('site-acessos-limpeza', '35 6 * * *', $job$delete from public.eventos_site where criado_em < now() - interval '400 days'$job$);
end $$;

notify pgrst, 'reload schema';
