-- Histórico e Tendências (etapa 3 da Inteligência Imobiliária).
-- Depende de 20261217180000 (view imoveis_inteligencia, regioes_bairros, chave_local).
--
--   imovel_precos_historico      situação de mercado de cada imóvel (preço, publicação, área, local), só quando algo muda
--   eventos_pesquisa             pesquisas do site público, anônimas e sem o texto digitado
--   eventos_visualizacao         páginas de imóvel vistas, anônimas
--   coletas_mercado              data em que cada coleta começou: o painel nunca mostra nada anterior
--   Contatos: reaproveita property_interactions (whatsapp_click e contact_received), que já existia.
--
-- Acesso: ninguém lê nem grava as tabelas pela API. O site só chama registrar_pesquisa/registrar_visualizacao;
-- a equipe (is_staff) só recebe números agregados por historico_tendencias e o histórico de preços por historico_precos_imoveis.
-- Privacidade: sem IP, sem nome, sem texto livre. O código de sessão é aleatório e é apagado após 90 dias.
-- Para desfazer:
--   select cron.unschedule('mercado-diario');
--   drop trigger imovel_precos_historico_trigger on public.properties;
--   drop function public.historico_tendencias(date,date,text,text,text,text,text,text,text,text[]), public.historico_precos_imoveis(uuid[],text),
--     public.registrar_pesquisa(jsonb), public.registrar_visualizacao(uuid,uuid,text,text), public.compactar_eventos_mercado(),
--     public.ao_mudar_imovel_mercado(), public.capturar_precos(uuid,text), public.local_da_pesquisa(text), public.evento_aceito();
--   drop table public.imovel_precos_historico, public.eventos_pesquisa, public.eventos_visualizacao, public.coletas_mercado;

create table if not exists public.coletas_mercado (
  indicador text primary key check (indicador in ('PRECOS', 'PESQUISAS', 'VISUALIZACOES', 'CONTATOS')),
  iniciada_em timestamptz not null default now()
);
comment on table public.coletas_mercado is 'Início real de cada coleta. Não há dado anterior a estas datas e nada foi reconstruído.';

create table if not exists public.imovel_precos_historico (
  id bigint generated always as identity primary key,
  -- Sem chave estrangeira de propósito: o histórico continua válido depois que o imóvel é excluído.
  imovel_id uuid not null,
  codigo text not null,
  finalidade text not null check (finalidade in ('VENDA', 'ALUGUEL')),
  preco_anterior numeric(14, 2),
  preco numeric(14, 2),
  disponivel boolean not null,
  tipo text, regiao text, bairro text, base_area text, area_m2 numeric(12, 2),
  origem text not null check (origem in ('INICIAL', 'PAINEL', 'SISTEMA', 'CAPTURA', 'EXCLUSAO')),
  usuario_id uuid,
  registrado_em timestamptz not null default now()
);
comment on table public.imovel_precos_historico is 'Uma linha por mudança de preço, publicação, área ou local de cada imóvel e finalidade. Vale até a linha seguinte.';
create index if not exists imovel_precos_historico_imovel_idx on public.imovel_precos_historico (imovel_id, finalidade, id desc);

create table if not exists public.eventos_pesquisa (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  sessao uuid,
  regiao text, bairro text, tipo text,
  finalidade text check (finalidade in ('VENDA', 'ALUGUEL')),
  preco_min numeric(14, 2), preco_max numeric(14, 2), quartos smallint,
  local_reconhecido boolean,
  origem text,
  quantidade integer not null default 1 check (quantidade > 0)
);
comment on column public.eventos_pesquisa.local_reconhecido is 'Nulo: sem local na pesquisa. Falso: havia um texto que não corresponde a bairro ou região; o texto não é guardado.';
create index if not exists eventos_pesquisa_criado_idx on public.eventos_pesquisa (criado_em);
create index if not exists eventos_pesquisa_sessao_idx on public.eventos_pesquisa (sessao, id desc) where sessao is not null;

create table if not exists public.eventos_visualizacao (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  sessao uuid,
  imovel_id uuid not null,
  -- Como o imóvel estava no momento da visita.
  regiao text, bairro text, tipo text, finalidade text,
  origem text, dispositivo text,
  quantidade integer not null default 1 check (quantidade > 0)
);
create index if not exists eventos_visualizacao_criado_idx on public.eventos_visualizacao (criado_em);
-- Regra da visualização única, garantida pelo banco: um imóvel conta uma vez por sessão.
create unique index if not exists eventos_visualizacao_unica on public.eventos_visualizacao (sessao, imovel_id) where sessao is not null;

alter table public.coletas_mercado enable row level security;
alter table public.imovel_precos_historico enable row level security;
alter table public.eventos_pesquisa enable row level security;
alter table public.eventos_visualizacao enable row level security;
revoke all on public.coletas_mercado, public.imovel_precos_historico, public.eventos_pesquisa, public.eventos_visualizacao from anon, authenticated;

-- Local do site que faltava no de/para.
insert into public.regioes_bairros (chave, bairro, regiao) values ('park sul', 'Park Sul', 'Guará') on conflict do nothing;

-- ---------------------------------------------------------------- Preços

-- Compara a situação atual com a última registrada e grava só o que mudou. Sem p_imovel, confere a carteira toda.
create or replace function public.capturar_precos(p_imovel uuid default null, p_origem text default 'CAPTURA') returns integer
language plpgsql security definer set search_path = '' as $$
declare v_total integer;
begin
  with atual as (
    select i.id, i.codigo, f.finalidade, f.preco, i.disponivel and f.vale as disponivel, i.tipo, i.regiao, i.bairro, i.base_area, i.area_m2
    from public.imoveis_inteligencia i
    cross join lateral (values ('VENDA', i.preco_venda, i.finalidade in ('VENDA', 'AMBOS')), ('ALUGUEL', i.preco_aluguel, i.finalidade in ('ALUGUEL', 'AMBOS'))) f(finalidade, preco, vale)
    where p_imovel is null or i.id = p_imovel
  ), ultimo as (
    select distinct on (h.imovel_id, h.finalidade) h.* from public.imovel_precos_historico h
    where p_imovel is null or h.imovel_id = p_imovel order by h.imovel_id, h.finalidade, h.id desc
  ), mudancas as (
    select a.id, a.codigo, a.finalidade, u.preco as anterior, a.preco, a.disponivel, a.tipo, a.regiao, a.bairro, a.base_area, a.area_m2,
      case when u.id is null then 'INICIAL' else p_origem end as origem
    from atual a left join ultimo u on u.imovel_id = a.id and u.finalidade = a.finalidade
    where case when u.id is null then a.preco is not null
      else (a.preco, a.disponivel, a.tipo, a.regiao, a.bairro, a.base_area, a.area_m2) is distinct from (u.preco, u.disponivel, u.tipo, u.regiao, u.bairro, u.base_area, u.area_m2) end
    union all
    select u.imovel_id, u.codigo, u.finalidade, u.preco, u.preco, false, u.tipo, u.regiao, u.bairro, u.base_area, u.area_m2, 'EXCLUSAO'
    from ultimo u where u.disponivel and not exists (select 1 from public.properties p where p.id = u.imovel_id)
  )
  insert into public.imovel_precos_historico (imovel_id, codigo, finalidade, preco_anterior, preco, disponivel, tipo, regiao, bairro, base_area, area_m2, origem, usuario_id)
  select id, codigo, finalidade, anterior, preco, disponivel, tipo, regiao, bairro, base_area, area_m2, origem, auth.uid() from mudancas;
  get diagnostics v_total = row_count;
  return v_total;
end $$;

create or replace function public.ao_mudar_imovel_mercado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.capturar_precos(case when tg_op = 'DELETE' then old.id else new.id end, case when auth.uid() is null then 'SISTEMA' else 'PAINEL' end);
  return null;
exception when others then
  -- O histórico nunca impede salvar um imóvel: se algo falhar aqui, a captura diária registra depois.
  raise warning 'Histórico de preços não registrado: %', sqlerrm;
  return null;
end $$;
drop trigger if exists imovel_precos_historico_trigger on public.properties;
create trigger imovel_precos_historico_trigger after insert or delete or update of
  code, type, purpose, status, state, city, neighborhood, sale_price, rent_price, total_area, private_area, land_area
on public.properties for each row execute function public.ao_mudar_imovel_mercado();

-- ---------------------------------------------------------------- Eventos do site

-- Ignora a equipe logada, robôs e um volume fora do normal. Responde sempre em silêncio.
create or replace function public.evento_aceito() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_agente text := coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'user-agent', '');
begin
  if public.is_staff() then return false; end if;
  if v_agente = '' or v_agente ~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python|axios|node)' then return false; end if;
  return (select count(*) from public.eventos_visualizacao where criado_em > now() - interval '1 hour' and sessao is not null)
       + (select count(*) from public.eventos_pesquisa where criado_em > now() - interval '1 hour' and sessao is not null) < 5000;
end $$;

-- Texto digitado -> bairro/região conhecidos. Vale o nome mais completo contido no texto ("casa no lago sul" -> Lago Sul).
create or replace function public.local_da_pesquisa(p_texto text) returns table (regiao text, bairro text)
language sql stable security definer set search_path = '' as $$
  with texto as (select public.chave_local(left(p_texto, 80)) as t),
  locais as (
    select b.chave, b.regiao, b.bairro from public.regioes_bairros b
    union all
    select public.chave_local(i.bairro), i.regiao, i.bairro from public.imoveis_inteligencia i where i.bairro <> 'Não informado' and i.regiao <> 'Região não identificada'
    union all
    select public.chave_local(regexp_replace(i.regiao, ' \([^)]*\)$', '')), i.regiao, null from public.imoveis_inteligencia i where not i.no_df
    union all
    select * from (values ('valparaiso', 'Valparaíso de Goiás (GO)', null), ('cidade ocidental', 'Cidade Ocidental (GO)', null), ('planaltina de goias', 'Planaltina (GO)', null)) v
  )
  select l.regiao, l.bairro from locais l, texto where t <> '' and l.chave <> '' and ' ' || t || ' ' like '% ' || l.chave || ' %'
  order by length(l.chave) desc, l.bairro nulls last limit 1
$$;

-- Entrada: {sessao, texto, bairro, tipo, finalidade, preco_min, preco_max, quartos, origem}. Só valores de listas conhecidas são guardados.
create or replace function public.registrar_pesquisa(p_dados jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sessao uuid; v_regiao text; v_bairro text; v_reconhecido boolean; v_tipo text; v_finalidade text; v_origem text;
  v_min numeric; v_max numeric; v_quartos smallint; v_texto text; u public.eventos_pesquisa;
begin
  if pg_column_size(p_dados) > 2000 or not public.evento_aceito() then return; end if;
  v_sessao := (p_dados->>'sessao')::uuid;
  if v_sessao is null then return; end if;
  v_texto := coalesce(nullif(btrim(p_dados->>'bairro'), ''), nullif(btrim(p_dados->>'texto'), ''));
  if v_texto is not null then
    select l.regiao, l.bairro into v_regiao, v_bairro from public.local_da_pesquisa(v_texto) l;
    v_reconhecido := v_regiao is not null;
    -- "Brasília" e "Distrito Federal" são a área inteira: contam como pesquisa sem região.
    if not v_reconhecido and public.chave_local(v_texto) in ('brasilia', 'distrito federal', 'df', 'brasilia df') then v_reconhecido := null; end if;
  end if;
  select case when x = 'AREA' then 'Área' else x end into v_tipo from unnest(array['Apartamento', 'Casa', 'Casa em condomínio', 'Cobertura', 'Kitnet', 'Terreno', 'Comercial', 'Chácara', 'AREA']) x where x = p_dados->>'tipo';
  v_finalidade := case when p_dados->>'finalidade' in ('VENDA', 'ALUGUEL') then p_dados->>'finalidade' end;
  v_min := case when (p_dados->>'preco_min')::numeric between 1 and 999999999 then (p_dados->>'preco_min')::numeric end;
  v_max := case when (p_dados->>'preco_max')::numeric between 1 and 999999999 then (p_dados->>'preco_max')::numeric end;
  v_quartos := case when (p_dados->>'quartos')::numeric between 1 and 20 then (p_dados->>'quartos')::numeric::smallint end;
  v_origem := case when p_dados->>'origem' ~ '^[a-z0-9_-]{1,40}$' then p_dados->>'origem' end;
  if v_texto is null and v_tipo is null and v_finalidade is null and v_min is null and v_max is null and v_quartos is null then return; end if;

  -- A mesma pesquisa conta uma vez por sessão.
  if exists (select 1 from public.eventos_pesquisa e where e.sessao = v_sessao
    and (e.regiao, e.bairro, e.tipo, e.finalidade, e.preco_min, e.preco_max, e.quartos, e.local_reconhecido) is not distinct from (v_regiao, v_bairro, v_tipo, v_finalidade, v_min, v_max, v_quartos, v_reconhecido)) then return; end if;
  -- Refinar (escolher o tipo, depois a finalidade...) em até 2 minutos, sem trocar de local, é a mesma pesquisa.
  select * into u from public.eventos_pesquisa e where e.sessao = v_sessao order by e.id desc limit 1;
  if u.id is not null and u.criado_em > now() - interval '2 minutes' and (u.regiao is null or (u.regiao = v_regiao and (u.bairro is null or u.bairro is not distinct from v_bairro))) then
    update public.eventos_pesquisa set regiao = v_regiao, bairro = v_bairro, tipo = v_tipo, finalidade = v_finalidade, preco_min = v_min, preco_max = v_max, quartos = v_quartos, local_reconhecido = v_reconhecido where id = u.id;
    return;
  end if;
  insert into public.eventos_pesquisa (sessao, regiao, bairro, tipo, finalidade, preco_min, preco_max, quartos, local_reconhecido, origem)
  values (v_sessao, v_regiao, v_bairro, v_tipo, v_finalidade, v_min, v_max, v_quartos, v_reconhecido, v_origem);
exception when data_exception then return;
end $$;

create or replace function public.registrar_visualizacao(p_imovel uuid, p_sessao uuid, p_origem text default null, p_dispositivo text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_sessao is null or not public.evento_aceito() then return; end if;
  insert into public.eventos_visualizacao (sessao, imovel_id, regiao, bairro, tipo, finalidade, origem, dispositivo)
  select p_sessao, i.id, i.regiao, i.bairro, i.tipo, i.finalidade,
    case when p_origem ~ '^[a-z0-9_-]{1,40}$' then p_origem end,
    case when p_dispositivo in ('celular', 'tablet', 'computador') then p_dispositivo end
  from public.imoveis_inteligencia i where i.id = p_imovel and i.disponivel
  on conflict do nothing;
end $$;

-- Eventos com mais de 90 dias viram totais por dia, sem código de sessão: os números ficam, as linhas e as sessões somem.
create or replace function public.compactar_eventos_mercado() returns void
language sql security definer set search_path = '' as $$
  with antigos as (
    delete from public.eventos_visualizacao where sessao is not null and criado_em < date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '90 days' returning *
  )
  insert into public.eventos_visualizacao (criado_em, imovel_id, regiao, bairro, tipo, finalidade, origem, dispositivo, quantidade)
  select date_trunc('day', criado_em at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo', imovel_id, regiao, bairro, tipo, finalidade, origem, dispositivo, sum(quantidade)
  from antigos group by 1, 2, 3, 4, 5, 6, 7, 8;
  with antigos as (
    delete from public.eventos_pesquisa where sessao is not null and criado_em < date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '90 days' returning *
  )
  insert into public.eventos_pesquisa (criado_em, regiao, bairro, tipo, finalidade, preco_min, preco_max, quartos, local_reconhecido, origem, quantidade)
  select date_trunc('day', criado_em at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo', regiao, bairro, tipo, finalidade, preco_min, preco_max, quartos, local_reconhecido, origem, sum(quantidade)
  from antigos group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10;
$$;

-- ---------------------------------------------------------------- Consultas do painel

-- Preços anunciados (só enquanto publicado) de até 50 imóveis: cada linha é um preço diferente do anterior.
create or replace function public.historico_precos_imoveis(p_ids uuid[], p_finalidade text default 'VENDA') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;
  return coalesce((
    with linhas as (
      select h.*, lag(h.preco) over (partition by h.imovel_id order by h.id) as anunciado_antes
      from public.imovel_precos_historico h
      where h.imovel_id = any (p_ids[1:50]) and h.finalidade = p_finalidade and h.disponivel and h.preco is not null
    )
    select jsonb_agg(jsonb_build_object('imovel_id', imovel_id, 'codigo', codigo, 'registros', registros) order by codigo) from (
      select l.imovel_id, max(l.codigo) as codigo, jsonb_agg(jsonb_build_object('preco', l.preco, 'anterior', l.anunciado_antes, 'em', l.registrado_em, 'origem', l.origem, 'usuario', p.full_name) order by l.id) as registros
      from linhas l left join public.profiles p on p.id = l.usuario_id
      where l.anunciado_antes is null or l.anunciado_antes <> l.preco
      group by l.imovel_id) t), '[]');
end $$;

-- Tudo da página em uma consulta. p_valores/p_base_area escolhem os preços (venda ou aluguel; construídos ou terrenos, nunca juntos).
-- Regiões em p_comparar ganham cada uma a sua linha no gráfico. p_status vale para o ranking de imóveis (situação atual).
create or replace function public.historico_tendencias(
  p_de date, p_ate date, p_regiao text default null, p_bairro text default null, p_tipo text default null, p_finalidade text default null,
  p_status text default null, p_valores text default 'VENDA', p_base_area text default 'CONSTRUIDA', p_comparar text[] default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  fuso constant text := 'America/Sao_Paulo';
  hoje date := (now() at time zone fuso)::date;
  v_ate date := least(p_ate, hoje);
  v_dias int; v_passo text; v_ant_de date; v_ant_ate date;
  i_precos date; i_pesq date; i_vis date; i_cont date;
  d_precos date; d_pesq date; d_vis date; d_cont date; d_taxa date;
  r_precos jsonb; r_pesq jsonb; r_vis jsonb; r_oferta jsonb;
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;
  if p_de is null or p_ate is null or p_de > p_ate or p_valores not in ('VENDA', 'ALUGUEL') or p_base_area not in ('CONSTRUIDA', 'TERRENO')
    or p_de < hoje - 3700 or cardinality(p_comparar) > 4 then raise exception 'Período ou filtro inválido.' using errcode = '22023'; end if;
  if p_de > hoje then raise exception 'O período começa no futuro.' using errcode = '22023'; end if;

  select max((iniciada_em at time zone fuso)::date) filter (where indicador = 'PRECOS'), max((iniciada_em at time zone fuso)::date) filter (where indicador = 'PESQUISAS'),
    max((iniciada_em at time zone fuso)::date) filter (where indicador = 'VISUALIZACOES'), max((iniciada_em at time zone fuso)::date) filter (where indicador = 'CONTATOS')
  into i_precos, i_pesq, i_vis, i_cont from public.coletas_mercado;
  -- Cada indicador começa no início do período ou no início da sua coleta, o que vier depois.
  d_precos := greatest(p_de, i_precos); d_pesq := greatest(p_de, i_pesq); d_vis := greatest(p_de, i_vis); d_cont := greatest(p_de, i_cont);
  -- Na taxa de contato, contatos e visualizações são contados exatamente nos mesmos dias.
  d_taxa := greatest(d_vis, d_cont);
  v_dias := v_ate - p_de + 1;
  v_passo := case when v_dias <= 31 then 'day' when v_dias <= 186 then 'week' else 'month' end;
  v_ant_ate := p_de - 1; v_ant_de := p_de - v_dias;

  -- ---- Preços e oferta: situação em vigor no fim de cada intervalo
  with dias as (
    select distinct least((date_trunc(v_passo, d) + ('1 ' || v_passo)::interval)::date - 1, v_ate) as dia
    from generate_series(d_precos::timestamp, v_ate::timestamp, interval '1 day') d
    union select d_precos where d_precos <= v_ate
  ), vigencias as (
    select h.*, (h.registrado_em at time zone fuso)::date as desde,
      (lead(h.registrado_em) over (partition by h.imovel_id, h.finalidade order by h.id) at time zone fuso)::date as ate
    from public.imovel_precos_historico h
  ), em_vigor as (
    -- Vale a última situação do dia.
    select d.dia, v.* from dias d join vigencias v on v.desde <= d.dia and (v.ate is null or v.ate > d.dia) where v.disponivel and (p_tipo is null or v.tipo = p_tipo)
  ), precos as (
    select dia, imovel_id, regiao, preco, preco / area_m2 as m2, (p_regiao is null or regiao = p_regiao) and (p_bairro is null or bairro = p_bairro) as no_recorte
    from em_vigor where finalidade = p_valores and base_area = p_base_area and preco is not null
  ), series as (
    select dia, null::text as regiao, count(*) as n, avg(preco) as medio, percentile_cont(0.5) within group (order by preco)::numeric as mediano, count(m2) as n_m2, avg(m2) as m2 from precos where no_recorte group by dia
    union all
    select dia, regiao, count(*), avg(preco), percentile_cont(0.5) within group (order by preco)::numeric, count(m2), avg(m2) from precos where regiao = any (p_comparar) group by dia, regiao
  ), anunciados as (
    select h.*, lag(h.preco) over (partition by h.imovel_id order by h.id) as antes
    from public.imovel_precos_historico h where h.finalidade = p_valores and h.disponivel and h.preco is not null
  ), mudancas as (
    select a.* from anunciados a where a.antes <> a.preco and (a.registrado_em at time zone fuso)::date between d_precos and v_ate
      and a.base_area = p_base_area and (p_tipo is null or a.tipo = p_tipo) and (p_regiao is null or a.regiao = p_regiao) and (p_bairro is null or a.bairro = p_bairro)
  ), por_imovel as (
    select imovel_id, (array_agg(antes order by id))[1] as inicio, (array_agg(preco order by id desc))[1] as fim from mudancas group by imovel_id
  ), acompanhados as (
    select count(distinct v.imovel_id) as n from vigencias v where v.finalidade = p_valores and v.disponivel and v.preco is not null and v.base_area = p_base_area and (p_tipo is null or v.tipo = p_tipo)
      and (p_regiao is null or v.regiao = p_regiao) and (p_bairro is null or v.bairro = p_bairro) and v.desde <= v_ate and (v.ate is null or v.ate >= d_precos)
  )
  select jsonb_build_object(
    'series', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'regiao', regiao, 'n', n, 'n_m2', n_m2,
        'medio', case when n >= 3 then round(medio) end, 'mediano', case when n >= 3 then round(mediano) end, 'm2', case when n_m2 >= 3 then round(m2, 2) end) order by dia, regiao nulls first) from series), '[]'),
    'acompanhados', (select n from acompanhados), 'alterados', (select count(*) from por_imovel),
    'aumentaram', (select count(*) from por_imovel where fim > inicio), 'reduziram', (select count(*) from por_imovel where fim < inicio),
    'mudancas', coalesce((select jsonb_agg(to_jsonb(t)) from (select imovel_id, codigo, bairro, antes, preco, registrado_em as em from mudancas order by id desc limit 10) t), '[]'),
    'oferta', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'n', n) order by dia) from (
      select d.dia, count(distinct e.imovel_id) as n from dias d left join em_vigor e on e.dia = d.dia and (p_regiao is null or e.regiao = p_regiao) and (p_bairro is null or e.bairro = p_bairro) and (p_finalidade is null or e.finalidade = p_finalidade) group by d.dia) t), '[]')
  ) into r_precos;

  -- ---- Pesquisas
  with base as (
    select e.*, (e.criado_em at time zone fuso)::date as dia from public.eventos_pesquisa e
    where e.criado_em >= d_pesq::timestamp at time zone fuso and e.criado_em < (v_ate + 1)::timestamp at time zone fuso
      and (p_regiao is null or e.regiao = p_regiao) and (p_bairro is null or e.bairro = p_bairro) and (p_tipo is null or e.tipo = p_tipo) and (p_finalidade is null or e.finalidade = p_finalidade)
  ), baldes as (select distinct date_trunc(v_passo, d)::date as dia from generate_series(d_pesq::timestamp, v_ate::timestamp, interval '1 day') d)
  select jsonb_build_object(
    'total', coalesce((select sum(quantidade) from base), 0), 'sem_local', coalesce((select sum(quantidade) from base where local_reconhecido is null), 0), 'nao_reconhecidas', coalesce((select sum(quantidade) from base where local_reconhecido = false), 0),
    'regioes', coalesce((select jsonb_agg(to_jsonb(t)) from (select regiao as nome, sum(quantidade) as total from base where regiao is not null group by 1 order by 2 desc, 1) t), '[]'),
    'bairros', coalesce((select jsonb_agg(to_jsonb(t)) from (select bairro as nome, regiao, sum(quantidade) as total from base where bairro is not null group by 1, 2 order by 3 desc, 1 limit 30) t), '[]'),
    'tipos', coalesce((select jsonb_agg(to_jsonb(t)) from (select tipo as nome, sum(quantidade) as total from base where tipo is not null group by 1 order by 2 desc, 1) t), '[]'),
    'finalidades', coalesce((select jsonb_agg(to_jsonb(t)) from (select finalidade as nome, sum(quantidade) as total from base where finalidade is not null group by 1 order by 2 desc, 1) t), '[]'),
    'faixas', coalesce((select jsonb_agg(to_jsonb(t)) from (select preco_min as minimo, preco_max as maximo, finalidade, sum(quantidade) as total from base where preco_min is not null or preco_max is not null group by 1, 2, 3 order by 4 desc limit 10) t), '[]'),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('dia', greatest(b.dia, d_pesq), 'n', coalesce((select sum(quantidade) from base where date_trunc(v_passo, base.dia::timestamp)::date = b.dia), 0)) order by b.dia) from baldes b), '[]')
  ) into r_pesq;

  -- ---- Visualizações e contatos
  with carteira as materialized (select * from public.imoveis_inteligencia),
  vistas as (
    select e.*, (e.criado_em at time zone fuso)::date as dia from public.eventos_visualizacao e left join carteira c on c.id = e.imovel_id
    where e.criado_em >= least(d_vis, v_ant_de)::timestamp at time zone fuso and e.criado_em < (v_ate + 1)::timestamp at time zone fuso
      and (p_regiao is null or e.regiao = p_regiao) and (p_bairro is null or e.bairro = p_bairro) and (p_tipo is null or e.tipo = p_tipo)
      and (p_finalidade is null or e.finalidade in (p_finalidade, 'AMBOS')) and (p_status is null or c.status = p_status)
  ), contatos_base as (
    select x.property_id as imovel_id, x.property_code as codigo, x.interaction_type as canal, (x.occurred_at at time zone fuso)::date as dia,
      coalesce(c.regiao, b.regiao, 'Região não identificada') as regiao, coalesce(c.bairro, b.bairro, x.property_neighborhood) as bairro,
      case when x.property_type = 'AREA' then 'Área' else x.property_type end as tipo, x.property_purpose::text as finalidade, c.status
    from public.property_interactions x left join carteira c on c.id = x.property_id left join public.regioes_bairros b on b.chave = public.chave_local(x.property_neighborhood)
    where x.interaction_type in ('whatsapp_click', 'contact_received')
      and x.occurred_at >= d_cont::timestamp at time zone fuso and x.occurred_at < (v_ate + 1)::timestamp at time zone fuso
  ), contatos as (
    select * from contatos_base where (p_regiao is null or regiao = p_regiao) and (p_bairro is null or bairro = p_bairro) and (p_tipo is null or tipo = p_tipo)
      and (p_finalidade is null or finalidade in (p_finalidade, 'AMBOS')) and (p_status is null or status = p_status)
  ), vistos as (
    select imovel_id, coalesce(sum(quantidade) filter (where dia >= d_vis), 0) as n, coalesce(sum(quantidade) filter (where dia between v_ant_de and v_ant_ate), 0) as antes from vistas group by 1
  ), chamados as (
    select imovel_id, count(*) filter (where canal = 'whatsapp_click') as whatsapp, count(*) filter (where canal = 'contact_received') as solicitacoes, count(*) filter (where dia >= d_taxa) as na_taxa from contatos where imovel_id is not null group by 1
  ), ranking as (
    select c.id, c.codigo, c.tipo, c.bairro, c.regiao, c.status, c.finalidade, c.preco_venda, c.preco_aluguel, coalesce(v.n, 0) as visualizacoes,
      case when i_vis <= v_ant_de then v.antes end as antes, coalesce(h.whatsapp, 0) as whatsapp, coalesce(h.solicitacoes, 0) as solicitacoes,
      (select f.url from public.property_images f where f.property_id = c.id order by f.is_cover desc, f.display_order limit 1) as foto
    from carteira c left join vistos v on v.imovel_id = c.id left join chamados h on h.imovel_id = c.id
    where coalesce(v.n, 0) + coalesce(h.whatsapp, 0) + coalesce(h.solicitacoes, 0) > 0
    order by 10 desc, c.codigo limit 200
  ), eventos as (
    select regiao, tipo, finalidade, quantidade as vistas, 0 as whatsapp, 0 as solicitacoes, case when dia >= d_taxa then quantidade else 0 end as vistas_taxa, 0 as contatos_taxa from vistas where dia >= d_vis
    union all
    select regiao, tipo, finalidade, 0, (canal = 'whatsapp_click')::int, (canal = 'contact_received')::int, 0, (dia >= d_taxa)::int from contatos
  ), desempenho as (
    select case when grouping(regiao) = 0 then 'regiao' when grouping(tipo) = 0 then 'tipo' when grouping(finalidade) = 0 then 'finalidade' else 'geral' end as por,
      coalesce(regiao, tipo, finalidade, 'Geral') as nome, coalesce(sum(vistas), 0) as vistas, coalesce(sum(whatsapp), 0) as whatsapp, coalesce(sum(solicitacoes), 0) as solicitacoes, coalesce(sum(vistas_taxa), 0) as vistas_taxa, coalesce(sum(contatos_taxa), 0) as contatos_taxa
    from eventos group by grouping sets ((regiao), (tipo), (finalidade), ())
  ), baldes as (select distinct date_trunc(v_passo, d)::date as dia from generate_series(d_vis::timestamp, v_ate::timestamp, interval '1 day') d)
  select jsonb_build_object(
    'total', coalesce((select sum(n) from vistos), 0), 'imoveis', (select count(*) from vistos where n > 0),
    'antes', case when i_vis <= v_ant_de then coalesce((select sum(antes) from vistos), 0) end,
    'ranking', coalesce((select jsonb_agg(to_jsonb(r) order by r.visualizacoes desc, r.codigo) from ranking r), '[]'),
    'desempenho', coalesce((select jsonb_agg(jsonb_build_object('por', por, 'nome', nome, 'visualizacoes', vistas, 'whatsapp', whatsapp, 'solicitacoes', solicitacoes,
        -- Com menos de 30 visualizações a taxa oscila demais para dizer alguma coisa.
        'taxa', case when vistas_taxa >= 30 then round(contatos_taxa * 100.0 / vistas_taxa, 1) end) order by vistas desc, whatsapp + solicitacoes desc, nome) from desempenho), '[]'),
    'origens', coalesce((select jsonb_agg(to_jsonb(t)) from (select coalesce(origem, 'direto') as nome, sum(quantidade) as total from vistas where dia >= d_vis group by 1 order by 2 desc, 1 limit 8) t), '[]'),
    'dispositivos', coalesce((select jsonb_agg(to_jsonb(t)) from (select dispositivo as nome, sum(quantidade) as total from vistas where dia >= d_vis and dispositivo is not null group by 1 order by 2 desc, 1) t), '[]'),
    'serie', coalesce((select jsonb_agg(jsonb_build_object('dia', greatest(b.dia, d_vis), 'n', coalesce((select sum(quantidade) from vistas where vistas.dia >= d_vis and date_trunc(v_passo, vistas.dia::timestamp)::date = b.dia), 0)) order by b.dia) from baldes b), '[]')
  ) into r_vis;

  -- ---- Oferta atual x interesse no período, por região. Só compara quando há 30 pesquisas com região ou mais.
  with oferta as (
    select regiao, count(*) as n, count(x.preco) as n_preco, avg(x.preco) as preco, count(x.preco / i.area_m2) as n_m2, avg(x.preco / i.area_m2) as m2
    from public.imoveis_inteligencia i cross join lateral (select case when i.base_area <> p_base_area then null when p_valores = 'VENDA' then i.preco_venda else i.preco_aluguel end as preco) x
    where i.disponivel and i.regiao <> 'Região não identificada' and (p_regiao is null or i.regiao = p_regiao) and (p_bairro is null or i.bairro = p_bairro) and (p_tipo is null or i.tipo = p_tipo) and (p_finalidade is null or i.finalidade in (p_finalidade, 'AMBOS'))
    group by regiao
  ), procura as (select x.nome as regiao, x.total from jsonb_to_recordset(r_pesq->'regioes') x(nome text, total numeric)),
  vistas as (select x.nome as regiao, x.visualizacoes as total from jsonb_to_recordset(r_vis->'desempenho') x(por text, nome text, visualizacoes numeric) where x.por = 'regiao'),
  juntos as (
    select regiao, coalesce(o.n, 0) as oferta, coalesce(p.total, 0) as pesquisas, coalesce(v.total, 0) as visualizacoes,
      case when o.n_preco >= 3 then round(o.preco) end as preco_medio, case when o.n_m2 >= 3 then round(o.m2, 2) end as m2_medio,
      sum(coalesce(o.n, 0)) over () as t_oferta, sum(coalesce(p.total, 0)) over () as t_pesquisas, max(coalesce(o.n, 0)) over () as maior_oferta
    from oferta o full join procura p using (regiao) full join vistas v using (regiao) where regiao <> 'Região não identificada'
  )
  select coalesce(jsonb_agg(jsonb_build_object('regiao', regiao, 'oferta', oferta, 'pesquisas', pesquisas, 'visualizacoes', visualizacoes, 'preco_medio', preco_medio, 'm2_medio', m2_medio,
    'relacao', case when oferta > 0 then round(pesquisas / oferta, 1) end, 'maior_oferta', oferta > 0 and oferta = maior_oferta,
    'classe', case when t_pesquisas < 30 or t_oferta = 0 then null when oferta = 0 then case when pesquisas > 0 then 'SEM_OFERTA' end
      when (pesquisas / t_pesquisas) / (oferta / t_oferta) >= 1.5 and pesquisas >= 5 then 'MAIOR' when (pesquisas / t_pesquisas) / (oferta / t_oferta) <= 0.5 then 'MENOR' else 'EQUILIBRADO' end
  ) order by pesquisas desc, oferta desc, regiao), '[]') into r_oferta from juntos;

  return jsonb_build_object('de', p_de, 'ate', v_ate, 'passo', v_passo, 'gerado_em', now(),
    'coleta', jsonb_build_object('precos', i_precos, 'pesquisas', i_pesq, 'visualizacoes', i_vis, 'contatos', i_cont),
    'opcoes', jsonb_build_object(
      'bairros', (select jsonb_agg(to_jsonb(t) order by regiao, bairro) from (select regiao, bairro from public.imoveis_inteligencia union select regiao, bairro from public.eventos_pesquisa where bairro is not null union select regiao, null from public.eventos_pesquisa where regiao is not null) t),
      'tipos', (select jsonb_agg(x order by x) from (select tipo as x from public.imoveis_inteligencia union select tipo from public.eventos_pesquisa where tipo is not null) t)),
    'precos', r_precos, 'pesquisas', r_pesq, 'visualizacoes', r_vis, 'oferta', r_oferta);
end $$;

revoke execute on function public.capturar_precos(uuid, text), public.ao_mudar_imovel_mercado(), public.evento_aceito(), public.local_da_pesquisa(text), public.compactar_eventos_mercado(),
  public.registrar_pesquisa(jsonb), public.registrar_visualizacao(uuid, uuid, text, text), public.historico_precos_imoveis(uuid[], text),
  public.historico_tendencias(date, date, text, text, text, text, text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.registrar_pesquisa(jsonb), public.registrar_visualizacao(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.historico_precos_imoveis(uuid[], text), public.historico_tendencias(date, date, text, text, text, text, text, text, text, text[]) to authenticated;

-- Início da coleta: registra o preço atual de todos e as datas. Contatos já eram registrados antes.
insert into public.coletas_mercado (indicador) values ('PRECOS'), ('PESQUISAS'), ('VISUALIZACOES') on conflict do nothing;
insert into public.coletas_mercado (indicador, iniciada_em) select 'CONTATOS', coalesce(min(occurred_at), now()) from public.property_interactions where interaction_type in ('whatsapp_click', 'contact_received') on conflict do nothing;
select public.capturar_precos();

-- Todo dia às 3h10 de Brasília: confere os preços (grava só diferenças) e compacta eventos antigos.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('mercado-diario', '10 6 * * *', 'select public.capturar_precos(); select public.compactar_eventos_mercado();');
  end if;
end $$;
notify pgrst, 'reload schema';
