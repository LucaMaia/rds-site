-- Inteligência Imobiliária (entrega 1): leitura agregada da carteira por região.
-- Só acrescenta objetos novos; nenhuma tabela, política ou função existente é alterada.
--
--   regioes_bairros              de/para do bairro digitado no cadastro -> bairro padronizado e região administrativa
--   imoveis_inteligencia         view: um registro por imóvel, com região, preços válidos e área adequada à categoria
--   inteligencia_imobiliaria()   todos os números do painel em UMA consulta, respeitando os filtros
--
-- Acesso: só a equipe (is_staff). View e função usam as permissões de quem consulta (RLS de properties continua valendo).
-- Para desfazer:
--   drop function public.inteligencia_imobiliaria(text,text,text,text,text,date,date,text,text);
--   drop view public.imoveis_inteligencia; drop table public.regioes_bairros; drop function public.chave_local(text);

-- Chave de comparação: sem acentos, maiúsculas ou pontuação ("Setor Hab. (Tororó)" -> "setor hab tororo").
create or replace function public.chave_local(p_texto text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p_texto, '')), 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

create table if not exists public.regioes_bairros (
  chave text primary key check (chave = public.chave_local(chave) and chave <> ''),
  bairro text not null,
  regiao text not null
);
comment on table public.regioes_bairros is 'De/para do bairro digitado (chave_local) para bairro padronizado e região administrativa do DF. Bairro novo fora da lista aparece no painel como "Região não identificada".';

alter table public.regioes_bairros enable row level security;
drop policy if exists "equipe lê" on public.regioes_bairros;
create policy "equipe lê" on public.regioes_bairros for select to authenticated using (public.is_staff());
drop policy if exists "admin gerencia" on public.regioes_bairros;
create policy "admin gerencia" on public.regioes_bairros for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.regioes_bairros from anon;
grant select, insert, update, delete on public.regioes_bairros to authenticated;

insert into public.regioes_bairros (chave, bairro, regiao)
select public.chave_local(v.nome), v.bairro, v.regiao from (values
  -- As 35 regiões administrativas, com os nomes do IBGE usados no mapa
  -- (Arapoanga e Água Quente são posteriores à malha de 2022 e não aparecem nele)
  ('Plano Piloto', 'Plano Piloto', 'Plano Piloto'), ('Gama', 'Gama', 'Gama'), ('Taguatinga', 'Taguatinga', 'Taguatinga'),
  ('Brazlândia', 'Brazlândia', 'Brazlândia'), ('Sobradinho', 'Sobradinho', 'Sobradinho'), ('Planaltina', 'Planaltina', 'Planaltina'),
  ('Paranoá', 'Paranoá', 'Paranoá'), ('Núcleo Bandeirante', 'Núcleo Bandeirante', 'Núcleo Bandeirante'), ('Ceilândia', 'Ceilândia', 'Ceilândia'),
  ('Guará', 'Guará', 'Guará'), ('Cruzeiro', 'Cruzeiro', 'Cruzeiro'), ('Samambaia', 'Samambaia', 'Samambaia'),
  ('Santa Maria', 'Santa Maria', 'Santa Maria'), ('São Sebastião', 'São Sebastião', 'São Sebastião'), ('Recanto das Emas', 'Recanto das Emas', 'Recanto das Emas'),
  ('Lago Sul', 'Lago Sul', 'Lago Sul'), ('Riacho Fundo', 'Riacho Fundo', 'Riacho Fundo'), ('Lago Norte', 'Lago Norte', 'Lago Norte'),
  ('Candangolândia', 'Candangolândia', 'Candangolândia'), ('Águas Claras', 'Águas Claras', 'Águas Claras'), ('Riacho Fundo II', 'Riacho Fundo II', 'Riacho Fundo II'),
  ('Sudoeste/Octogonal', 'Sudoeste/Octogonal', 'Sudoeste/Octogonal'), ('Varjão', 'Varjão', 'Varjão'), ('Park Way', 'Park Way', 'Park Way'),
  ('SCIA', 'SCIA', 'SCIA'), ('Sobradinho II', 'Sobradinho II', 'Sobradinho II'), ('Jardim Botânico', 'Jardim Botânico', 'Jardim Botânico'),
  ('Itapoã', 'Itapoã', 'Itapoã'), ('SIA', 'SIA', 'SIA'), ('Vicente Pires', 'Vicente Pires', 'Vicente Pires'), ('Fercal', 'Fercal', 'Fercal'),
  ('Sol Nascente/Pôr do Sol', 'Sol Nascente/Pôr do Sol', 'Sol Nascente/Pôr do Sol'), ('Arniqueira', 'Arniqueira', 'Arniqueira'),
  ('Arapoanga', 'Arapoanga', 'Arapoanga'), ('Água Quente', 'Água Quente', 'Água Quente'),
  -- Bairros e grafias
  ('Asa Norte', 'Asa Norte', 'Plano Piloto'), ('Asa Sul', 'Asa Sul', 'Plano Piloto'), ('Noroeste', 'Noroeste', 'Plano Piloto'), ('Setor Noroeste', 'Noroeste', 'Plano Piloto'),
  ('Sudoeste', 'Sudoeste', 'Sudoeste/Octogonal'), ('Setor Sudoeste', 'Sudoeste', 'Sudoeste/Octogonal'), ('Octogonal', 'Octogonal', 'Sudoeste/Octogonal'),
  ('Águas Claras Norte', 'Águas Claras Norte', 'Águas Claras'), ('Águas Clara Norte', 'Águas Claras Norte', 'Águas Claras'), ('Águas Claras Sul', 'Águas Claras Sul', 'Águas Claras'),
  ('Areal', 'Areal', 'Arniqueira'), ('Areal (Águas Claras)', 'Areal', 'Arniqueira'), ('Arniqueiras', 'Arniqueira', 'Arniqueira'), ('Setor Habitacional Arniqueiras', 'Arniqueira', 'Arniqueira'),
  ('Área de Desenvolvimento Econômico', 'ADE Águas Claras', 'Arniqueira'),
  ('Ceilândia DF', 'Ceilândia', 'Ceilândia'), ('Ceilândia Norte', 'Ceilândia Norte', 'Ceilândia'), ('Ceilândia Sul', 'Ceilândia Sul', 'Ceilândia'),
  ('Guará I', 'Guará I', 'Guará'), ('Guará II', 'Guará II', 'Guará'), ('Itapoã I', 'Itapoã I', 'Itapoã'), ('Itapoã II', 'Itapoã II', 'Itapoã'),
  ('Setor Habitacional Jardim Botânico', 'Jardim Botânico', 'Jardim Botânico'), ('Setor Habitacional Tororó (Jardim Botânico)', 'Tororó', 'Jardim Botânico'),
  ('Samambaia Norte', 'Samambaia Norte', 'Samambaia'), ('Samambaia Sul', 'Samambaia Sul', 'Samambaia'),
  ('Taguatinga Norte', 'Taguatinga Norte', 'Taguatinga'), ('Taguatinga Sul', 'Taguatinga Sul', 'Taguatinga'), ('Riacho Fundo I', 'Riacho Fundo', 'Riacho Fundo')
) as v(nome, bairro, regiao)
on conflict (chave) do nothing;

create or replace view public.imoveis_inteligencia with (security_invoker = true) as
with locais as (
  select p.*,
    public.chave_local(p.state) in ('df', 'distrito federal') as no_df,
    case when p.type = 'AREA' then 'Área' else p.type end as tipo
  from public.properties p
), areas as (
  select l.*,
    -- Terreno, chácara e área: preço do m² do TERRENO. Demais: m² PRIVATIVO (construído). As bases nunca se misturam.
    case when l.tipo in ('Terreno', 'Chácara', 'Área') then 'TERRENO' else 'CONSTRUIDA' end as base_area,
    case when l.tipo in ('Terreno', 'Chácara', 'Área') then coalesce(nullif(l.land_area, 0), nullif(l.total_area, 0)) else nullif(l.private_area, 0) end as area_informada
  from locais l
)
select
  a.id, a.code as codigo, a.tipo, a.purpose::text as finalidade, a.status::text as status, a.created_at as cadastrado_em,
  a.status::text = 'PUBLICADO' as disponivel,
  a.no_df,
  -- Fora do DF a "região" é o próprio município. No DF: pelo bairro; sem correspondência, pela cidade (exceto "Brasília").
  case when not a.no_df then btrim(a.city) || case when public.chave_local(a.state) in ('go', 'goias') then ' (GO)' else ' (' || btrim(a.state) || ')' end
       else coalesce(b.regiao, c.regiao, 'Região não identificada') end as regiao,
  coalesce(case when a.no_df then b.bairro end, nullif(btrim(a.neighborhood), ''), 'Não informado') as bairro,
  -- Valores simbólicos ("R$ 1") contam como sem preço.
  case when a.purpose::text in ('VENDA', 'AMBOS') and a.sale_price >= 1000 then a.sale_price end as preco_venda,
  case when a.purpose::text in ('ALUGUEL', 'AMBOS') and a.rent_price >= 50 then a.rent_price end as preco_aluguel,
  a.base_area, a.area_informada,
  -- Área menor que o plausível para a categoria (ex.: chácara digitada em hectares) não entra no preço por m².
  case when a.area_informada >= case when a.tipo in ('Chácara', 'Área') then 1000 when a.tipo = 'Terreno' then 50 else 10 end then a.area_informada end as area_m2,
  a.bedrooms as quartos
from areas a
left join public.regioes_bairros b on b.chave = public.chave_local(a.neighborhood)
left join public.regioes_bairros c on c.chave = public.chave_local(a.city);

comment on view public.imoveis_inteligencia is 'Um registro por imóvel com região administrativa, preços anunciados válidos e área adequada à categoria. Base do painel Inteligência Imobiliária.';
revoke all on public.imoveis_inteligencia from anon, authenticated;
grant select on public.imoveis_inteligencia to authenticated;

-- p_valores: qual preço entra nas médias (VENDA ou ALUGUEL; nunca os dois). p_base_area: CONSTRUIDA ou TERRENO.
-- Médias usam a oferta atual (PUBLICADO) ou, se houver filtro de status, só o status escolhido.
create or replace function public.inteligencia_imobiliaria(
  p_regiao text default null, p_bairro text default null, p_tipo text default null, p_finalidade text default null,
  p_status text default null, p_de date default null, p_ate date default null,
  p_valores text default 'VENDA', p_base_area text default 'CONSTRUIDA'
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare resultado jsonb;
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;
  if p_valores not in ('VENDA', 'ALUGUEL') or p_base_area not in ('CONSTRUIDA', 'TERRENO') then raise exception 'Parâmetro inválido.' using errcode = '22023'; end if;

  with carteira as materialized (
    select * from public.imoveis_inteligencia
  ), recorte as materialized (
    select c.*,
      c.status = coalesce(p_status, 'PUBLICADO') as na_media,
      case when p_valores = 'VENDA' then c.preco_venda else c.preco_aluguel end as preco
    from carteira c
    where (p_regiao is null or c.regiao = p_regiao) and (p_bairro is null or c.bairro = p_bairro)
      and (p_tipo is null or c.tipo = p_tipo) and (p_status is null or c.status = p_status)
      and (p_finalidade is null or c.finalidade in (p_finalidade, 'AMBOS'))
      and (p_de is null or (c.cadastrado_em at time zone 'America/Sao_Paulo')::date >= p_de)
      and (p_ate is null or (c.cadastrado_em at time zone 'America/Sao_Paulo')::date <= p_ate)
  ), base as (
    select r.*,
      case when na_media then preco end as preco_valido,
      case when na_media and base_area = p_base_area then preco / area_m2 end as preco_m2
    from recorte r
  ), por_tipo as (
    select regiao, bairro, grouping(bairro) = 1 as por_regiao, tipo, count(*) as n
    from base group by grouping sets ((regiao, tipo), (regiao, bairro, tipo))
  ), grupos as (
    select regiao, bairro, grouping(bairro) = 1 as por_regiao, bool_and(no_df) as no_df,
      count(*) as total, count(*) filter (where disponivel) as disponiveis,
      round(avg(preco_valido)) as preco_medio, min(preco_valido) as preco_min, max(preco_valido) as preco_max, count(preco_valido) as n_preco,
      round(avg(preco_m2), 2) as m2_medio, count(preco_m2) as n_m2
    from base group by grouping sets ((regiao), (regiao, bairro))
  ), grupos_json as (
    select g.por_regiao, g.total, g.regiao, jsonb_build_object(
      'regiao', g.regiao, 'bairro', g.bairro, 'no_df', g.no_df, 'total', g.total, 'disponiveis', g.disponiveis,
      'preco_medio', g.preco_medio, 'preco_min', g.preco_min, 'preco_max', g.preco_max, 'n_preco', g.n_preco,
      'm2_medio', g.m2_medio, 'n_m2', g.n_m2,
      'tipos', (select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'total', t.n) order by t.n desc, t.tipo) from por_tipo t
                where t.por_regiao = g.por_regiao and t.regiao = g.regiao and t.bairro is not distinct from g.bairro)
    ) as linha
    from grupos g
  ), repetidos as (
    -- Mesmo tipo, local, preço, área e quartos: só avisa (podem ser unidades iguais); nada é descartado.
    select string_agg(codigo, ' e ' order by codigo) as codigos
    from base where disponivel and coalesce(preco_venda, preco_aluguel) is not null and area_informada is not null
    group by tipo, finalidade, regiao, bairro, preco_venda, preco_aluguel, area_informada, quartos having count(*) > 1
  )
  select jsonb_build_object(
    'opcoes', (select jsonb_build_object(
      'regioes', (select jsonb_agg(x order by x) from (select distinct regiao as x from carteira) o),
      'bairros', (select jsonb_agg(jsonb_build_object('regiao', regiao, 'bairro', bairro) order by bairro, regiao) from (select distinct regiao, bairro from carteira) o),
      'tipos', (select jsonb_agg(x order by x) from (select distinct tipo as x from carteira) o),
      'status', (select jsonb_agg(distinct status) from carteira),
      'venda', (select count(*) from carteira where finalidade in ('VENDA', 'AMBOS')),
      'aluguel', (select count(*) from carteira where finalidade in ('ALUGUEL', 'AMBOS')),
      'primeiro_cadastro', (select min((cadastrado_em at time zone 'America/Sao_Paulo')::date) from carteira))),
    'geral', (select jsonb_build_object(
      'total', count(*), 'disponiveis', count(*) filter (where disponivel), 'na_media', count(*) filter (where na_media),
      'preco_medio', round(avg(preco_valido)), 'preco_mediano', round((percentile_cont(0.5) within group (order by preco_valido))::numeric), 'n_preco', count(preco_valido),
      'm2_medio', round(avg(preco_m2), 2), 'n_m2', count(preco_m2)) from base),
    'regioes', coalesce((select jsonb_agg(linha order by total desc, regiao) from grupos_json where por_regiao), '[]'),
    'bairros', coalesce((select jsonb_agg(linha order by total desc, regiao) from grupos_json where not por_regiao), '[]'),
    'tipos', coalesce((select jsonb_agg(jsonb_build_object('tipo', tipo, 'total', n) order by n desc, tipo) from (select tipo, count(*) as n from base group by tipo) t), '[]'),
    'finalidades', (select jsonb_build_object(
      'venda', count(*) filter (where finalidade in ('VENDA', 'AMBOS')), 'aluguel', count(*) filter (where finalidade in ('ALUGUEL', 'AMBOS')),
      'ambos', count(*) filter (where finalidade = 'AMBOS')) from base where disponivel),
    'qualidade', jsonb_build_object(
      'sem_regiao', coalesce((select jsonb_agg(codigo || ' (' || bairro || ')' order by codigo) from base where regiao = 'Região não identificada'), '[]'),
      'sem_preco', coalesce((select jsonb_agg(codigo order by codigo) from base where na_media and preco is null and finalidade in (p_valores, 'AMBOS')), '[]'),
      'sem_area', coalesce((select jsonb_agg(codigo || coalesce(' (' || trim_scale(area_informada) || ' m²)', '') order by codigo) from base where na_media and area_m2 is null and base_area = p_base_area), '[]'),
      'repetidos', coalesce((select jsonb_agg(codigos order by codigos) from repetidos), '[]'))
  ) into resultado;
  return resultado;
end $$;

comment on function public.inteligencia_imobiliaria is 'Indicadores, gráficos e comparativo do painel Inteligência Imobiliária em uma consulta. Só preços anunciados; venda e aluguel nunca na mesma média.';
revoke execute on function public.inteligencia_imobiliaria(text, text, text, text, text, date, date, text, text) from public, anon;
grant execute on function public.inteligencia_imobiliaria(text, text, text, text, text, date, date, text, text) to authenticated;
notify pgrst, 'reload schema';
