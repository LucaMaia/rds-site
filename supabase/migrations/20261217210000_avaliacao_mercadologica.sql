-- Avaliação Mercadológica (etapa 2 da Inteligência Imobiliária).
-- Só acrescenta objetos novos; nada existente é alterado. Depende de 20261217180000_inteligencia_imobiliaria.sql.
--
--   regioes_vizinhas              quais regiões administrativas fazem divisa (calculado da malha do IBGE, Censo 2022)
--   avaliacoes_mercadologicas     avaliações salvas: registro imutável, com os dados, o resultado e os comparáveis do momento
--   opcoes_avaliacao()            tipos, regiões e bairros para o formulário
--   buscar_imoveis_avaliacao()    busca do imóvel cadastrado por código, endereço, bairro ou região
--   avaliar_imovel()              motor de comparação e cálculo (não grava nada)
--   salvar_avaliacao()            refaz o cálculo no banco e grava (só administrador)
--
-- Acesso: equipe (is_staff) consulta e calcula; só administrador (is_admin) salva. Ninguém altera ou apaga pela API.
-- Para desfazer:
--   drop function public.salvar_avaliacao(jsonb), public.avaliar_imovel(jsonb), public.buscar_imoveis_avaliacao(text), public.opcoes_avaliacao(), public.categoria_avaliacao(text,text);
--   drop table public.avaliacoes_mercadologicas, public.regioes_vizinhas;

create table if not exists public.regioes_vizinhas (
  regiao text not null,
  vizinha text not null,
  primary key (regiao, vizinha),
  check (regiao <> vizinha)
);
comment on table public.regioes_vizinhas is 'Regiões administrativas que fazem divisa, nos dois sentidos. Calculado dos limites do IBGE (subdistritos do DF, Censo 2022).';
alter table public.regioes_vizinhas enable row level security;
drop policy if exists "equipe lê" on public.regioes_vizinhas;
create policy "equipe lê" on public.regioes_vizinhas for select to authenticated using (public.is_staff());
revoke all on public.regioes_vizinhas from anon, authenticated;
grant select on public.regioes_vizinhas to authenticated;

with pares(a, b) as (values
  ('Arniqueira', 'Núcleo Bandeirante'),
  ('Arniqueira', 'Park Way'),
  ('Arniqueira', 'Riacho Fundo'),
  ('Arniqueira', 'Taguatinga'),
  ('Arniqueira', 'Águas Claras'),
  ('Brazlândia', 'Ceilândia'),
  ('Brazlândia', 'Plano Piloto'),
  ('Brazlândia', 'Sobradinho II'),
  ('Brazlândia', 'Taguatinga'),
  ('Candangolândia', 'Guará'),
  ('Candangolândia', 'Lago Sul'),
  ('Candangolândia', 'Núcleo Bandeirante'),
  ('Candangolândia', 'Park Way'),
  ('Candangolândia', 'Plano Piloto'),
  ('Ceilândia', 'Samambaia'),
  ('Ceilândia', 'Sol Nascente/Pôr do Sol'),
  ('Ceilândia', 'Taguatinga'),
  ('Cruzeiro', 'Plano Piloto'),
  ('Cruzeiro', 'SIA'),
  ('Cruzeiro', 'Sudoeste/Octogonal'),
  ('Fercal', 'Planaltina'),
  ('Fercal', 'Sobradinho'),
  ('Fercal', 'Sobradinho II'),
  ('Gama', 'Park Way'),
  ('Gama', 'Recanto das Emas'),
  ('Gama', 'Riacho Fundo II'),
  ('Gama', 'Santa Maria'),
  ('Guará', 'Núcleo Bandeirante'),
  ('Guará', 'Park Way'),
  ('Guará', 'Plano Piloto'),
  ('Guará', 'SIA'),
  ('Guará', 'Sudoeste/Octogonal'),
  ('Guará', 'Vicente Pires'),
  ('Guará', 'Águas Claras'),
  ('Itapoã', 'Lago Norte'),
  ('Itapoã', 'Paranoá'),
  ('Itapoã', 'Planaltina'),
  ('Itapoã', 'Sobradinho'),
  ('Jardim Botânico', 'Lago Sul'),
  ('Jardim Botânico', 'Paranoá'),
  ('Jardim Botânico', 'Park Way'),
  ('Jardim Botânico', 'Plano Piloto'),
  ('Jardim Botânico', 'Santa Maria'),
  ('Jardim Botânico', 'São Sebastião'),
  ('Lago Norte', 'Paranoá'),
  ('Lago Norte', 'Plano Piloto'),
  ('Lago Norte', 'Sobradinho'),
  ('Lago Norte', 'Sobradinho II'),
  ('Lago Norte', 'Varjão'),
  ('Lago Sul', 'Park Way'),
  ('Lago Sul', 'Plano Piloto'),
  ('Núcleo Bandeirante', 'Park Way'),
  ('Núcleo Bandeirante', 'Riacho Fundo'),
  ('Paranoá', 'Planaltina'),
  ('Paranoá', 'Plano Piloto'),
  ('Paranoá', 'São Sebastião'),
  ('Park Way', 'Riacho Fundo'),
  ('Park Way', 'Riacho Fundo II'),
  ('Park Way', 'Santa Maria'),
  ('Park Way', 'Águas Claras'),
  ('Planaltina', 'Sobradinho'),
  ('Plano Piloto', 'SCIA'),
  ('Plano Piloto', 'SIA'),
  ('Plano Piloto', 'Sobradinho II'),
  ('Plano Piloto', 'Sudoeste/Octogonal'),
  ('Plano Piloto', 'Taguatinga'),
  ('Plano Piloto', 'Vicente Pires'),
  ('Recanto das Emas', 'Riacho Fundo II'),
  ('Recanto das Emas', 'Samambaia'),
  ('Riacho Fundo', 'Riacho Fundo II'),
  ('Riacho Fundo', 'Taguatinga'),
  ('Riacho Fundo II', 'Samambaia'),
  ('Riacho Fundo II', 'Taguatinga'),
  ('SCIA', 'SIA'),
  ('SCIA', 'Vicente Pires'),
  ('SIA', 'Sudoeste/Octogonal'),
  ('SIA', 'Vicente Pires'),
  ('Samambaia', 'Sol Nascente/Pôr do Sol'),
  ('Samambaia', 'Taguatinga'),
  ('Sobradinho', 'Sobradinho II'),
  ('Taguatinga', 'Vicente Pires'),
  ('Taguatinga', 'Águas Claras'),
  ('Vicente Pires', 'Águas Claras')
)
insert into public.regioes_vizinhas (regiao, vizinha)
select a, b from pares union select b, a from pares
on conflict do nothing;

create table if not exists public.avaliacoes_mercadologicas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  origem text not null check (origem in ('CADASTRADO', 'EXTERNO')),
  -- O código fica guardado mesmo que o imóvel seja excluído depois.
  imovel_id uuid references public.properties(id) on delete set null,
  imovel_codigo text,
  descricao text not null,
  dados jsonb not null,
  resultado jsonb not null,
  valor_conservador numeric(14, 2) not null,
  valor_mercado numeric(14, 2) not null,
  valor_superior numeric(14, 2) not null,
  quantidade_comparaveis integer not null,
  qualidade text not null,
  criterios_versao text not null,
  criado_por uuid references auth.users(id) on delete set null,
  criado_por_nome text not null,
  criado_em timestamptz not null default now()
);
comment on table public.avaliacoes_mercadologicas is 'Avaliações mercadológicas salvas. Cada linha é uma fotografia do momento: não muda quando os preços dos comparáveis mudam.';
create index if not exists avaliacoes_mercadologicas_criado_idx on public.avaliacoes_mercadologicas (criado_em desc);
alter table public.avaliacoes_mercadologicas enable row level security;
drop policy if exists "equipe lê" on public.avaliacoes_mercadologicas;
create policy "equipe lê" on public.avaliacoes_mercadologicas for select to authenticated using (public.is_staff());
revoke all on public.avaliacoes_mercadologicas from anon, authenticated;
grant select on public.avaliacoes_mercadologicas to authenticated;

-- "Comercial" reúne sala, loja, prédio...: usa o tipo do DF Imóveis para não comparar categorias diferentes.
create or replace function public.categoria_avaliacao(p_tipo text, p_subtipo text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case when p_tipo = 'AREA' then 'Área'
    when p_tipo = 'Comercial' and nullif(btrim(p_subtipo), '') is not null then 'Comercial: ' || replace(btrim(p_subtipo), 'Predio', 'Prédio')
    else p_tipo end
$$;

create or replace function public.opcoes_avaliacao() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'categorias', (select jsonb_agg(x order by x) from (
      select public.categoria_avaliacao(type, dfimoveis_type) as x from public.properties
      union select unnest(array['Apartamento', 'Casa', 'Casa em condomínio', 'Cobertura', 'Kitnet', 'Terreno', 'Chácara', 'Comercial: Sala', 'Comercial: Loja'])) t),
    'bairros', (select jsonb_agg(jsonb_build_object('regiao', regiao, 'bairro', bairro) order by regiao, bairro) from (
      select regiao, bairro from public.regioes_bairros
      union select regiao, bairro from public.imoveis_inteligencia where regiao <> 'Região não identificada') t));
end $$;

create or replace function public.buscar_imoveis_avaliacao(p_termo text) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare termo text := public.chave_local(p_termo);
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;
  if length(termo) < 2 then return '[]'; end if;
  return coalesce((select jsonb_agg(to_jsonb(t) - 'ordem' order by t.ordem, t.codigo) from (
    select i.id, i.codigo, p.title as titulo, i.status, i.finalidade, public.categoria_avaliacao(p.type, p.dfimoveis_type) as categoria,
      i.regiao, i.bairro, nullif(concat_ws(', ', nullif(btrim(p.address), ''), nullif(btrim(p.number), '')), '') as endereco,
      i.preco_venda, i.preco_aluguel, nullif(p.private_area, 0) as area_privativa, nullif(p.land_area, 0) as area_terreno,
      nullif(p.bedrooms, 0) as quartos, case when p.bedrooms > 0 then p.suites end as suites, nullif(p.bathrooms, 0) as banheiros, p.parking_spaces as vagas,
      p.construction_year as ano_construcao,
      (select f.url from public.property_images f where f.property_id = p.id order by f.is_cover desc, f.display_order limit 1) as foto,
      case when public.chave_local(i.codigo) = termo then 0 when public.chave_local(i.codigo) like '%' || termo || '%' then 1 else 2 end as ordem
    from public.imoveis_inteligencia i join public.properties p on p.id = i.id
    where public.chave_local(concat_ws(' ', i.codigo, p.title, p.address, p.number, p.complement, p.neighborhood, p.city, i.bairro, i.regiao)) like '%' || termo || '%'
    order by ordem, i.codigo limit 8) t), '[]');
end $$;

-- Critérios 1.0 (mudou a regra? Mude também a versão abaixo):
--   comparável  = publicado, mesma finalidade, mesma categoria, preço e área válidos, área entre metade e o dobro
--   busca       = mesmo bairro; se houver menos de 5, inclui a mesma região; se ainda faltar, as regiões que fazem divisa
--   atípico     = preço por m² além de 1,5 vez o intervalo entre quartis (Tukey), com 5 ou mais comparáveis
--   valores     = quartil inferior, mediana e quartil superior do preço por m² x área do imóvel; exige 3 comparáveis
create or replace function public.avaliar_imovel(p_dados jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_finalidade text := p_dados->>'finalidade';
  v_categoria text := nullif(btrim(p_dados->>'categoria'), '');
  v_regiao text := nullif(btrim(p_dados->>'regiao'), '');
  v_bairro text := nullif(btrim(p_dados->>'bairro'), '');
  v_terreno boolean;
  v_area numeric;
  v_minima numeric;
  v_id uuid;
  v_codigo text;
  v_preco_cadastro numeric;
  v_quartos int; v_suites int; v_banheiros int; v_vagas int;
  v_resultado jsonb;
begin
  if not public.is_staff() then raise exception 'Acesso restrito à equipe.' using errcode = '42501'; end if;
  if v_finalidade is null or v_finalidade not in ('VENDA', 'ALUGUEL') then raise exception 'Escolha venda ou aluguel.' using errcode = '22023'; end if;
  if v_categoria is null then raise exception 'Informe o tipo do imóvel.' using errcode = '22023'; end if;
  if v_regiao is null then raise exception 'Informe a região do imóvel.' using errcode = '22023'; end if;

  v_terreno := v_categoria in ('Terreno', 'Chácara', 'Área');
  v_area := nullif(p_dados->>(case when v_terreno then 'area_terreno' else 'area_privativa' end), '')::numeric;
  v_minima := case when v_categoria in ('Chácara', 'Área') then 1000 when v_terreno then 50 else 10 end;
  if v_area is null or v_area <= 0 then
    raise exception '%', case when v_terreno then 'Informe a área do terreno: é a medida comparável para este tipo.' else 'Informe a área privativa: é a medida comparável para este tipo.' end using errcode = '22023';
  end if;
  if v_area < v_minima then
    raise exception 'A área informada (% m²) é pequena demais para este tipo. Confira se não está em hectares (1 hectare = 10.000 m²).', trim_scale(v_area) using errcode = '22023';
  end if;
  v_quartos := nullif(p_dados->>'quartos', '')::int; v_suites := nullif(p_dados->>'suites', '')::int;
  v_banheiros := nullif(p_dados->>'banheiros', '')::int; v_vagas := nullif(p_dados->>'vagas', '')::int;

  v_id := nullif(p_dados->>'imovel_id', '')::uuid;
  if v_id is not null then
    select i.codigo, case when v_finalidade = 'VENDA' then i.preco_venda else i.preco_aluguel end into v_codigo, v_preco_cadastro
    from public.imoveis_inteligencia i where i.id = v_id;
    if v_codigo is null then raise exception 'Imóvel não encontrado.' using errcode = '22023'; end if;
  end if;
  v_bairro := coalesce((select b.bairro from public.regioes_bairros b where b.chave = public.chave_local(v_bairro)), v_bairro);

  with candidatos as (
    select i.id, i.codigo, i.regiao, i.bairro, i.area_m2 as area, i.area_informada, p.title as titulo,
      p.bedrooms as quartos, p.suites, p.bathrooms as banheiros, p.parking_spaces as vagas,
      case when v_finalidade = 'VENDA' then i.preco_venda else i.preco_aluguel end as preco,
      case when v_bairro is not null and public.chave_local(i.bairro) = public.chave_local(v_bairro) and i.regiao = v_regiao then 1
           when i.regiao = v_regiao and v_regiao <> 'Região não identificada' then 2
           when exists (select 1 from public.regioes_vizinhas z where z.regiao = v_regiao and z.vizinha = i.regiao) then 3 end as nivel
    from public.imoveis_inteligencia i join public.properties p on p.id = i.id
    where i.disponivel and public.categoria_avaliacao(p.type, p.dfimoveis_type) = v_categoria and i.id is distinct from v_id
      and i.finalidade in (v_finalidade, 'AMBOS')
  ), analisados as (
    select c.*, c.preco / c.area as preco_m2,
      case when c.preco is null then 'Sem preço válido para esta finalidade'
        when c.area is null then 'Sem área válida para a categoria' || coalesce(' (' || trim_scale(c.area_informada) || ' m²)', '')
        when c.area < v_area / 2 or c.area > v_area * 2 then 'Área muito diferente (' || trim_scale(c.area) || ' m²)'
        when c.preco = v_preco_cadastro and c.area = v_area and c.nivel = 1 and c.quartos is not distinct from coalesce(v_quartos, 0) then 'Possível cadastro repetido do imóvel avaliado'
        when row_number() over gemeos > 1 then 'Possível cadastro repetido de ' || first_value(c.codigo) over gemeos
      end as motivo
    from candidatos c where c.nivel is not null
    window gemeos as (partition by c.regiao, c.bairro, c.preco, c.area, c.quartos order by c.codigo)
  ), alcance as (
    -- Amplia a busca só enquanto houver menos de 5 comparáveis no nível anterior.
    select case when count(*) filter (where nivel = 1) >= 5 then 1 when count(*) filter (where nivel <= 2) >= 5 then 2 else 3 end as ate
    from analisados where motivo is null
  ), limites as (
    select count(*) as n, percentile_cont(0.25) within group (order by preco_m2)::numeric as q1, percentile_cont(0.75) within group (order by preco_m2)::numeric as q3
    from analisados, alcance where motivo is null and nivel <= ate
  ), avaliados as (
    select a.*,
      coalesce(a.motivo, case when l.n >= 5 and (a.preco_m2 < l.q1 - 1.5 * (l.q3 - l.q1) or a.preco_m2 > l.q3 + 1.5 * (l.q3 - l.q1))
        then 'Preço por m² muito fora do padrão da amostra (R$ ' || round(a.preco_m2) || '/m²)' end) as exclusao,
      (select avg(x) from (values
        (case when a.area > 0 then greatest(0, 1 - abs(ln(a.area / v_area)) / ln(2.0)) end),
        (case when v_quartos > 0 and a.quartos > 0 then 1 - least(abs(a.quartos - v_quartos) / 3.0, 1) end),
        (case when v_suites is not null and a.quartos > 0 then 1 - least(abs(a.suites - v_suites) / 3.0, 1) end),
        (case when v_banheiros > 0 and a.banheiros > 0 then 1 - least(abs(a.banheiros - v_banheiros) / 3.0, 1) end),
        (case when v_vagas is not null and v_categoria not in ('Terreno', 'Área') then 1 - least(abs(a.vagas - v_vagas) / 3.0, 1) end)) s(x)) as semelhanca
    from analisados a cross join alcance cross join limites l
    where a.nivel <= alcance.ate
  ), usados as materialized (
    select * from avaliados where exclusao is null
  ), medidas as (
    select count(*) as n, avg(preco) as preco_medio, percentile_cont(0.5) within group (order by preco)::numeric as preco_mediano, min(preco) as preco_min, max(preco) as preco_max,
      avg(preco_m2) as m2_medio, percentile_cont(0.25) within group (order by preco_m2)::numeric as m2_q1,
      percentile_cont(0.5) within group (order by preco_m2)::numeric as m2_mediano, percentile_cont(0.75) within group (order by preco_m2)::numeric as m2_q3,
      percentile_cont(0.5) within group (order by area)::numeric as area_mediana,
      avg((nivel = 1)::int) as mesmo_bairro, coalesce(max(nivel), 0) as nivel, avg(semelhanca) as semelhanca
    from usados
  ), notas as (
    select m.*,
      case when n >= 10 then 2 when n >= 5 then 1 else 0 end as nota_quantidade,
      case when n = 0 or nivel = 3 then 0 when mesmo_bairro >= 0.6 then 2 else 1 end as nota_proximidade,
      case when semelhanca >= 0.75 then 2 when semelhanca >= 0.5 then 1 else 0 end as nota_semelhanca,
      case when n < 3 then 0 when (m2_q3 - m2_q1) / m2_mediano <= 0.25 then 2 when (m2_q3 - m2_q1) / m2_mediano <= 0.5 then 1 else 0 end as nota_consistencia
    from medidas m
  )
  select jsonb_build_object(
    'criterios_versao', '1.0', 'avaliado_em', now(),
    'finalidade', v_finalidade, 'categoria', v_categoria, 'regiao', v_regiao, 'bairro', v_bairro,
    'imovel_codigo', v_codigo, 'base_area', case when v_terreno then 'TERRENO' else 'PRIVATIVA' end, 'area', v_area,
    'nivel', nivel, 'quantidade', n,
    -- Valores arredondados ao milhar (venda) ou à dezena (aluguel): mais casas sugeririam uma exatidão que não existe.
    'valor_conservador', case when n >= 3 then round(m2_q1 * v_area, case when v_finalidade = 'VENDA' then -3 else -1 end) end,
    'valor_mercado', case when n >= 3 then round(m2_mediano * v_area, case when v_finalidade = 'VENDA' then -3 else -1 end) end,
    'valor_superior', case when n >= 3 then round(m2_q3 * v_area, case when v_finalidade = 'VENDA' then -3 else -1 end) end,
    'preco_medio', round(preco_medio), 'preco_mediano', round(preco_mediano), 'preco_min', preco_min, 'preco_max', preco_max,
    'm2_medio', round(m2_medio, 2), 'm2_mediano', round(m2_mediano, 2), 'm2_q1', round(m2_q1, 2), 'm2_q3', round(m2_q3, 2), 'area_mediana', round(area_mediana, 2),
    'qualidade', jsonb_build_object(
      'classe', case when n < 5 or nota_quantidade + nota_proximidade + nota_semelhanca + nota_consistencia < 4 then 'LIMITADA'
        when nota_quantidade + nota_proximidade + nota_semelhanca + nota_consistencia >= 6 and least(nota_quantidade, nota_proximidade, nota_semelhanca, nota_consistencia) > 0 then 'CONSISTENTE'
        else 'RAZOAVEL' end,
      'quantidade', nota_quantidade, 'proximidade', nota_proximidade, 'semelhanca', nota_semelhanca, 'consistencia', nota_consistencia,
      'mesmo_bairro', round(mesmo_bairro * 100), 'semelhanca_media', round(semelhanca * 100), 'dispersao', case when n >= 3 then round((m2_q3 - m2_q1) / m2_mediano * 100) end),
    'comparaveis', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'codigo', u.codigo, 'titulo', u.titulo, 'categoria', v_categoria, 'regiao', u.regiao, 'bairro', u.bairro, 'nivel', u.nivel,
        'area', u.area, 'quartos', u.quartos, 'suites', u.suites, 'banheiros', u.banheiros, 'vagas', u.vagas,
        'preco', u.preco, 'preco_m2', round(u.preco_m2, 2), 'semelhanca', round(u.semelhanca * 100),
        'foto', (select f.url from public.property_images f where f.property_id = u.id order by f.is_cover desc, f.display_order limit 1)
      ) order by u.nivel, u.semelhanca desc, u.codigo) from usados u), '[]'),
    'desconsiderados', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'codigo', d.codigo, 'bairro', d.bairro, 'motivo', d.exclusao) order by d.codigo) from avaliados d where d.exclusao is not null), '[]'),
    'por_bairro', coalesce((select jsonb_agg(to_jsonb(t) order by t.quantidade desc, t.bairro) from (
      select regiao, bairro, count(*) as quantidade, round(percentile_cont(0.5) within group (order by preco_m2)::numeric, 2) as m2_mediano from usados group by regiao, bairro) t), '[]')
  ) into v_resultado from notas;
  return v_resultado;
end $$;

-- SECURITY DEFINER só para gravar: a tabela não aceita INSERT direto, então o resultado salvo é sempre o calculado aqui.
create or replace function public.salvar_avaliacao(p_dados jsonb) returns public.avaliacoes_mercadologicas
language plpgsql security definer set search_path = '' as $$
declare r jsonb; linha public.avaliacoes_mercadologicas; v_id uuid;
begin
  if not public.is_admin() then raise exception 'Só o administrador pode salvar avaliações.' using errcode = '42501'; end if;
  if pg_column_size(p_dados) > 20000 then raise exception 'Dados grandes demais.' using errcode = '22023'; end if;
  r := public.avaliar_imovel(p_dados);
  if r->>'valor_mercado' is null then raise exception 'Não há comparáveis suficientes para salvar uma estimativa.' using errcode = '22023'; end if;
  v_id := nullif(p_dados->>'imovel_id', '')::uuid;
  insert into public.avaliacoes_mercadologicas (origem, imovel_id, imovel_codigo, descricao, dados, resultado, valor_conservador, valor_mercado, valor_superior, quantidade_comparaveis, qualidade, criterios_versao, criado_por, criado_por_nome)
  values (case when v_id is null then 'EXTERNO' else 'CADASTRADO' end, v_id, r->>'imovel_codigo',
    concat_ws(' · ', r->>'imovel_codigo', r->>'categoria', r->>'bairro', case when r->>'bairro' is distinct from r->>'regiao' then r->>'regiao' end, nullif(btrim(p_dados->>'endereco'), '')),
    p_dados, r, (r->>'valor_conservador')::numeric, (r->>'valor_mercado')::numeric, (r->>'valor_superior')::numeric,
    (r->>'quantidade')::int, r->'qualidade'->>'classe', r->>'criterios_versao', auth.uid(),
    coalesce((select nullif(btrim(full_name), '') from public.profiles where id = auth.uid()), 'Administrador'))
  returning * into linha;
  return linha;
end $$;

revoke execute on function public.opcoes_avaliacao(), public.buscar_imoveis_avaliacao(text), public.avaliar_imovel(jsonb), public.salvar_avaliacao(jsonb) from public, anon;
grant execute on function public.opcoes_avaliacao(), public.buscar_imoveis_avaliacao(text), public.avaliar_imovel(jsonb), public.salvar_avaliacao(jsonb) to authenticated;
notify pgrst, 'reload schema';
