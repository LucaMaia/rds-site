// Inteligência Imobiliária (entrega 1): filtros, indicadores, gráficos, mapa e comparativo por região.
// Todos os números vêm prontos do banco (src/lib/marketIntelligence.ts); aqui só há apresentação.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Building2, Check, ChevronDown, Info, MapPin, Ruler, Tag, TrendingUp, X } from 'lucide-react'
import dfMap from '../data/dfRegioes.json'
import { MIN_SAMPLE, UNKNOWN_REGION, basisForType, emptyMarketFilters, getMarketReport } from '../lib/marketIntelligence'
import type { AreaBasis, MarketFilters, MarketGroup, MarketReport, PriceKind } from '../lib/marketIntelligence'
import type { PropertyStatus } from '../types'
import { FilterBox } from './FilterBox'
import { ListPagination } from './MetricsShared'
import { useIsMobile } from './Premium'
import '../market-intelligence.css'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const money = (value: number) => brl.format(value)
export const perMeter = (value: number) => `${brl.format(value)}/m²`
export const count = (value: number, one = 'imóvel', many = 'imóveis') => `${value.toLocaleString('pt-BR')} ${value === 1 ? one : many}`
const nameOf = (group: MarketGroup) => group.bairro ?? group.regiao
const enoughPrice = (group: MarketGroup) => group.preco_medio != null && group.n_preco >= MIN_SAMPLE
const enoughArea = (group: MarketGroup) => group.m2_medio != null && group.n_m2 >= MIN_SAMPLE
const basisNames: Record<AreaBasis, string> = { CONSTRUIDA: 'área privativa', TERRENO: 'área do terreno' }
const typeNames: Record<string, string> = { Apartamento: 'Apartamentos', Casa: 'Casas', 'Casa em condomínio': 'Casas em condomínio', Cobertura: 'Coberturas', Kitnet: 'Kitnets', Terreno: 'Terrenos', Comercial: 'Comerciais', Chácara: 'Chácaras', Área: 'Áreas' }

export function Segmented<T extends string>({ label, value, options, locked, onChange }: { label: string; value: T; options: Array<[T, string]>; locked?: string; onChange: (value: T) => void }) {
  return <div className="mi-segmented" role="group" aria-label={label}><span>{label}</span><div>
    {options.map(([key, text]) => <button type="button" key={key} aria-pressed={key === value} disabled={Boolean(locked) && key !== value} title={locked && key !== value ? locked : undefined} onClick={() => onChange(key)}>{text}</button>)}
  </div></div>
}

export function Indicator({ label, icon, value, text, hint }: { label: string; icon: React.ReactNode; value: string | null; text?: boolean; hint: string }) {
  return <div className="metric-card mi-card"><div className="metric-head"><span>{label}</span><span className="metric-icon">{icon}</span></div>
    {value == null ? <strong className="is-empty">Dados insuficientes</strong> : <strong className={text ? 'is-text' : ''}>{value}</strong>}
    <small>{hint}</small></div>
}

interface Bar { key: string; label: string; value: number; display: string; detail: string; active?: boolean; onSelect?: () => void }

/** Barras horizontais (uma medida, uma cor). O valor fica sempre visível; o detalhe aparece ao passar o mouse ou focar. */
export function BarChart({ title, subtitle, bars, empty, note }: { title: string; subtitle: string; bars: Bar[]; empty: string; note?: string }) {
  const [expanded, setExpanded] = useState(false)
  const limit = useIsMobile() ? 5 : 8
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  const visible = expanded ? bars : bars.slice(0, limit)
  return <section className="admin-panel mi-chart"><div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div></div>
    {bars.length ? <ul className="mi-bars" style={{ '--mi-value': `${Math.max(4, ...bars.map((bar) => bar.display.length))}ch` } as React.CSSProperties}>{visible.map((bar) => <li key={bar.key}>
      <button type="button" className={bar.active ? 'is-active' : ''} aria-pressed={bar.active} onClick={bar.onSelect} aria-label={`${bar.label}: ${bar.display}. ${bar.detail}`}>
        <span className="mi-bar-label">{bar.label}</span>
        <span className="bar-track"><span className="bar-fill" style={{ width: `${bar.value / max * 100}%` }} /></span>
        <strong>{bar.display}</strong>
        <span className="mi-tip" aria-hidden="true"><b>{bar.display}</b>{bar.label}<small>{bar.detail}</small></span>
      </button></li>)}</ul> : <p className="mi-empty"><Info size={16} />{empty}</p>}
    {bars.length > limit && <button type="button" className="clear-button mi-more" onClick={() => setExpanded(!expanded)}>{expanded ? 'Mostrar menos' : `Ver todas (${bars.length})`}</button>}
    {note && <p className="mi-note">{note}</p>}
  </section>
}

function DistrictMap({ groups, priceKind, basis, onFilter, onHistory }: { groups: MarketGroup[]; priceKind: PriceKind; basis: AreaBasis; onFilter: (region: string) => void; onHistory: (region: string) => void }) {
  const [selected, setSelected] = useState('')
  const byName = useMemo(() => new Map(groups.map((group) => [group.regiao, group])), [groups])
  const max = Math.max(1, ...groups.filter((group) => group.no_df && group.regiao !== UNKNOWN_REGION).map((group) => group.total))
  const mapped = new Set(dfMap.regioes.map((region) => region.nome))
  const outside = groups.filter((group) => !mapped.has(group.regiao))
  const current = byName.get(selected)
  const level = (total: number) => Math.min(4, Math.ceil(total / max * 4))
  const toggle = (name: string) => setSelected((previous) => previous === name ? '' : name)
  return <section className="admin-panel mi-map"><div className="panel-heading"><div><h2>Mapa do Distrito Federal</h2><p>Regiões administrativas com imóveis cadastrados. Toque em uma região para ver os números.</p></div></div>
    <div className="mi-map-body">
      <div><svg viewBox={dfMap.viewBox} role="group" aria-label="Mapa das regiões administrativas do Distrito Federal">
        {dfMap.regioes.map(({ nome, d }) => {
          const group = byName.get(nome)
          return <path key={nome} d={d} fillRule="evenodd" className={`mi-level-${group ? level(group.total) : 0}${selected === nome ? ' is-selected' : ''}`}
            {...(group ? { role: 'button', tabIndex: 0, 'aria-pressed': selected === nome, 'aria-label': `${nome}: ${count(group.total)}`, onClick: () => toggle(nome), onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(nome) } } } : {})}>
            <title>{`${nome}: ${group ? count(group.total) : 'sem imóveis no recorte'}`}</title></path>
        })}
      </svg>
      <div className="mi-legend"><span><i className="mi-level-0" />Sem imóveis</span><span>Menos <i className="mi-level-1" /><i className="mi-level-2" /><i className="mi-level-3" /><i className="mi-level-4" /> Mais (até {max})</span></div></div>
      <div className="mi-map-detail" aria-live="polite">{current ? <>
        <div className="mi-map-title"><h3>{current.regiao}</h3><button type="button" className="icon-button" onClick={() => setSelected('')} aria-label="Fechar região"><X size={15} /></button></div>
        <dl>
          <div><dt>Imóveis</dt><dd>{current.total}<small>{count(current.disponiveis, 'disponível', 'disponíveis')}</small></dd></div>
          <div><dt>Preço médio ({priceKind === 'VENDA' ? 'venda' : 'aluguel'})</dt><dd>{enoughPrice(current) ? money(current.preco_medio!) : 'Dados insuficientes'}<small>{count(current.n_preco)} com preço</small></dd></div>
          <div><dt>Preço médio por m²</dt><dd>{enoughArea(current) ? perMeter(current.m2_medio!) : 'Dados insuficientes'}<small>{count(current.n_m2)} · {basisNames[basis]}</small></dd></div>
        </dl>
        <h4>Por tipo de imóvel</h4>
        <ul>{current.tipos.map((type) => <li key={type.tipo}><span>{typeNames[type.tipo] ?? type.tipo}</span><strong>{type.total}</strong></li>)}</ul>
        <button type="button" className="button button-outline" onClick={() => onFilter(current.regiao)}>Filtrar por esta região</button>
        {current.regiao !== UNKNOWN_REGION && <button type="button" className="button button-outline" onClick={() => onHistory(current.regiao)}>Ver histórico e tendências</button>}
      </> : <p className="mi-empty"><MapPin size={16} />Selecione uma região destacada no mapa.</p>}
      {outside.length > 0 && <div className="mi-outside"><h4>Fora do mapa</h4><p>{outside.map((group) => `${group.regiao}: ${group.total}`).join(' · ')}</p></div>}</div>
    </div>
    <p className="mi-note">Limites: IBGE, Censo 2022 (malha simplificada). Arapoanga e Água Quente foram criadas depois e não aparecem separadas.</p>
  </section>
}

type SortKey = 'nome' | 'total' | 'preco_medio' | 'preco_min' | 'preco_max' | 'm2_medio'
const columns: Array<[SortKey, string]> = [['nome', 'Região'], ['total', 'Imóveis'], ['preco_medio', 'Preço médio'], ['preco_min', 'Menor preço'], ['preco_max', 'Maior preço'], ['m2_medio', 'Preço médio por m²']]
const PAGE_SIZE = 10

function RegionTable({ groups, byNeighborhood, basis }: { groups: MarketGroup[]; byNeighborhood: boolean; basis: AreaBasis }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'total', desc: true })
  const [requestedPage, setPage] = useState(1)
  const valueOf = (group: MarketGroup) => sort.key === 'nome' ? null : sort.key === 'preco_medio' ? (enoughPrice(group) ? group.preco_medio : null) : sort.key === 'm2_medio' ? (enoughArea(group) ? group.m2_medio : null) : group[sort.key]
  const rows = [...groups].sort((left, right) => {
    const byName = nameOf(left).localeCompare(nameOf(right), 'pt-BR')
    if (sort.key === 'nome') return sort.desc ? -byName : byName
    const a = valueOf(left), b = valueOf(right)
    // Sem valor: sempre no fim, nas duas direções.
    if (a == null || b == null) return a == null && b == null ? byName : a == null ? 1 : -1
    return (sort.desc ? b - a : a - b) || byName
  })
  const ranked = groups.filter(enoughArea).sort((left, right) => right.m2_medio! - left.m2_medio!)
  const highest = ranked.length > 1 ? ranked[0] : null, lowest = ranked.length > 1 ? ranked[ranked.length - 1] : null
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)))
  const change = (key: SortKey, desc: boolean) => { setSort({ key, desc }); setPage(1) }
  const average = (ok: boolean, text: () => string, used: number) => <>{ok ? text() : <span className="mi-few">Dados insuficientes</span>}<small>{count(used)}</small></>
  return <section className="admin-panel mi-compare"><div className="panel-heading"><div><h2>Comparativo Regional</h2><p>Preços anunciados. Médias só aparecem com pelo menos {MIN_SAMPLE} imóveis; o m² usa a {basisNames[basis]}.</p></div></div>
    {rows.length ? <>
      <div className="mi-mobile-sort"><label>Ordenar por<select value={`${sort.key}:${sort.desc}`} onChange={(event) => { const [key, desc] = event.target.value.split(':'); change(key as SortKey, desc === 'true') }}>
        {columns.flatMap(([key, label]) => key === 'nome' ? [<option key={key} value="nome:false">{label} (A a Z)</option>] : [<option key={`${key}-d`} value={`${key}:true`}>{label} (maior primeiro)</option>, <option key={`${key}-a`} value={`${key}:false`}>{label} (menor primeiro)</option>])}
        {sort.key === 'nome' && sort.desc && <option value="nome:true">Região (Z a A)</option>}
      </select></label></div>
      <div className="table-scroll"><table className="property-table stack-on-mobile mi-table"><thead><tr>{columns.map(([key, label]) => <th key={key} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
        <button type="button" onClick={() => change(key, sort.key === key ? !sort.desc : key !== 'nome')}>{key === 'nome' && byNeighborhood ? 'Bairro' : label}{sort.key === key && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}</button></th>)}</tr></thead>
        <tbody>{rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((group) => <tr key={`${group.regiao}|${group.bairro}`}>
          <td><strong>{nameOf(group)}</strong>{byNeighborhood && <small>{group.regiao}</small>}{group === highest && <em className="mi-tag is-high"><ArrowUp size={11} /> Maior m²</em>}{group === lowest && <em className="mi-tag"><ArrowDown size={11} /> Menor m²</em>}</td>
          <td data-label="Imóveis">{group.total}<small>{count(group.disponiveis, 'disponível', 'disponíveis')}</small></td>
          <td data-label="Preço médio">{average(enoughPrice(group), () => money(group.preco_medio!), group.n_preco)}</td>
          <td data-label="Menor preço">{group.preco_min == null ? '—' : money(group.preco_min)}</td>
          <td data-label="Maior preço">{group.preco_max == null ? '—' : money(group.preco_max)}</td>
          <td data-label="Preço médio por m²">{average(enoughArea(group), () => perMeter(group.m2_medio!), group.n_m2)}</td>
        </tr>)}</tbody></table></div>
      {rows.length > PAGE_SIZE && <ListPagination total={rows.length} page={page} pageSize={PAGE_SIZE} unit={byNeighborhood ? 'bairros' : 'regiões'} onPage={setPage} />}
    </> : <p className="mi-empty"><Info size={16} />Nenhuma região para comparar com estes filtros.</p>}
  </section>
}

export default function MarketIntelligence({ statusNames, onHistory }: { statusNames: Record<PropertyStatus, string>; onHistory: (region: string) => void }) {
  const [filters, setFilters] = useState<MarketFilters>(emptyMarketFilters)
  const [chosenPrice, setChosenPrice] = useState<PriceKind>('VENDA')
  const [chosenBasis, setChosenBasis] = useState<AreaBasis>('CONSTRUIDA')
  const [grouping, setGrouping] = useState<'regiao' | 'bairro'>('regiao')
  const [report, setReport] = useState<MarketReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const request = useRef(0)
  // Finalidade e tipo filtrados já definem qual preço e qual área valem.
  const priceKind = filters.purpose || chosenPrice
  const basis = filters.type ? basisForType(filters.type) : chosenBasis
  const invalidPeriod = Boolean(filters.from && filters.to && filters.from > filters.to)

  useEffect(() => {
    if (invalidPeriod) return
    const id = ++request.current
    setLoading(true); setError('')
    getMarketReport(filters, priceKind, basis)
      .then((next) => { if (id === request.current) setReport(next) })
      .catch((reason: unknown) => { if (id === request.current) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a análise.') })
      .finally(() => { if (id === request.current) setLoading(false) })
    return () => { request.current++ }
  }, [filters, priceKind, basis, invalidPeriod, attempt])

  const set = (patch: Partial<MarketFilters>) => setFilters((current) => ({ ...current, ...patch }))
  const activeCount = [filters.region && !filters.neighborhood, filters.neighborhood, filters.type, filters.purpose, filters.status, filters.from, filters.to].filter(Boolean).length
  const heading = <div className="admin-page-heading"><div><span className="eyebrow gold">ANÁLISE DE MERCADO</span><h1>Inteligência Imobiliária</h1><p>Oferta e preços anunciados da carteira RDS por região. Não são valores de venda efetivamente negociados.</p></div></div>

  if (!report) return <section className="market-intelligence">{heading}{error
    ? <div className="admin-panel mi-state" role="alert"><Info size={20} /><strong>Não foi possível abrir a análise</strong><p>{error}</p><button type="button" className="button button-dark" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</button></div>
    : <div className="admin-panel mi-state" role="status"><span className="spinner" /><p>Calculando os indicadores...</p></div>}</section>

  const { geral, opcoes, qualidade, finalidades } = report
  const groups = grouping === 'regiao' ? report.regioes : report.bairros
  const known = groups.filter((group) => group.regiao !== UNKNOWN_REGION)
  const knownRegions = report.regioes.filter((group) => group.regiao !== UNKNOWN_REGION)
  const offerMax = Math.max(0, ...knownRegions.map((group) => group.disponiveis))
  const topOffer = knownRegions.filter((group) => offerMax > 0 && group.disponiveis === offerMax)
  const topArea = knownRegions.filter(enoughArea).sort((left, right) => right.m2_medio! - left.m2_medio!)[0]
  const scope = filters.status && filters.status !== 'PUBLICADO' ? `com status ${statusNames[filters.status] ?? filters.status}` : 'publicados'
  const kindText = priceKind === 'VENDA' ? 'venda' : 'aluguel'
  const unit = grouping === 'regiao' ? ['região', 'regiões'] : ['bairro', 'bairros']
  const selectGroup = (group: MarketGroup) => () => {
    const active = filters.region === group.regiao && filters.neighborhood === (group.bairro ?? '')
    set(active ? { region: '', neighborhood: '' } : { region: group.regiao, neighborhood: group.bairro ?? '' })
  }
  const groupBars = (list: MarketGroup[], value: (group: MarketGroup) => number, display: (value: number) => string, detail: (group: MarketGroup) => string): Bar[] => list
    .map((group) => ({ key: `${group.regiao}|${group.bairro}`, label: nameOf(group), value: value(group), display: display(value(group)), detail: detail(group), active: filters.region === group.regiao && filters.neighborhood === (group.bairro ?? ''), onSelect: selectGroup(group) }))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, 'pt-BR'))
  const leftOut = (used: number, withData: number) => withData > used ? `${withData - used} ${withData - used === 1 ? unit[0] : unit[1]} com menos de ${MIN_SAMPLE} imóveis no cálculo ${withData - used === 1 ? 'ficou' : 'ficaram'} de fora.` : undefined
  const priced = known.filter(enoughPrice), measured = known.filter(enoughArea)
  const typeTotal = report.tipos.reduce((sum, type) => sum + type.total, 0)
  const warnings: Array<[string, string[]]> = [
    [`Sem preço de ${kindText} válido (fora das médias)`, qualidade.sem_preco],
    ['Sem área válida para a categoria (fora do preço por m²)', qualidade.sem_area],
    ['Bairro sem região administrativa identificada', qualidade.sem_regiao],
    ['Possíveis cadastros repetidos: mesmo tipo, local, preço e área (continuam contados)', qualidade.repetidos],
  ]
  const warningCount = warnings.reduce((sum, [, items]) => sum + items.length, 0)
  const neighborhoods = (opcoes.bairros ?? []).filter((item) => !filters.region || item.regiao === filters.region)

  return <section className="market-intelligence">{heading}
    <div className="admin-panel mi-filters"><FilterBox activeCount={activeCount} resultLabel={`Ver ${count(geral.total)}`}><div className="admin-filters">
      <select aria-label="Região administrativa" value={filters.region} onChange={(event) => set({ region: event.target.value, neighborhood: '' })}><option value="">Todas as regiões</option>{(opcoes.regioes ?? []).map((region) => <option key={region}>{region}</option>)}</select>
      <select aria-label="Bairro" value={filters.neighborhood ? `${filters.region}|${filters.neighborhood}` : ''} onChange={(event) => { const [region, neighborhood] = event.target.value.split('|'); set(neighborhood ? { region, neighborhood } : { neighborhood: '' }) }}><option value="">Todos os bairros</option>{neighborhoods.map((item) => <option key={`${item.regiao}|${item.bairro}`} value={`${item.regiao}|${item.bairro}`}>{item.bairro}</option>)}</select>
      <select aria-label="Tipo de imóvel" value={filters.type} onChange={(event) => set({ type: event.target.value })}><option value="">Todos os tipos</option>{(opcoes.tipos ?? []).map((type) => <option key={type}>{type}</option>)}</select>
      <select aria-label="Finalidade" value={filters.purpose} onChange={(event) => set({ purpose: event.target.value as MarketFilters['purpose'] })}><option value="">Venda e aluguel</option>{opcoes.venda > 0 && <option value="VENDA">Venda</option>}{opcoes.aluguel > 0 && <option value="ALUGUEL">Aluguel</option>}</select>
      <select className="mi-wide" aria-label="Status do imóvel" value={filters.status} onChange={(event) => set({ status: event.target.value as MarketFilters['status'] })}><option value="">Todos os status</option>{(opcoes.status ?? []).map((status) => <option key={status} value={status}>{statusNames[status] ?? status}</option>)}</select>
      <label className="report-date">Cadastrado de<input type="date" min={opcoes.primeiro_cadastro ?? undefined} value={filters.from} onChange={(event) => set({ from: event.target.value })} /></label>
      <label className="report-date">até<input type="date" min={opcoes.primeiro_cadastro ?? undefined} value={filters.to} onChange={(event) => set({ to: event.target.value })} /></label>
      <button type="button" className="clear-button" disabled={!activeCount} onClick={() => setFilters(emptyMarketFilters)}>Limpar filtros</button>
    </div>{invalidPeriod && <p className="interaction-filter-error" role="alert">A data inicial deve ser anterior ou igual à data final.</p>}</FilterBox>
      <div className="mi-options">
        <Segmented label="Preços de" value={priceKind} options={[['VENDA', 'Venda'], ['ALUGUEL', 'Aluguel']]} locked={filters.purpose ? 'Definido pelo filtro de finalidade' : undefined} onChange={setChosenPrice} />
        <Segmented label="Preço por m² de" value={basis} options={[['CONSTRUIDA', 'Construídos'], ['TERRENO', 'Terrenos']]} locked={filters.type ? 'Definido pelo filtro de tipo' : undefined} onChange={setChosenBasis} />
        <Segmented label="Comparar por" value={grouping} options={[['regiao', 'Região'], ['bairro', 'Bairro']]} onChange={setGrouping} />
      </div>
    </div>
    {error && <div className="admin-alert error-alert" role="alert">{error}<button type="button" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</button></div>}

    <div className={loading ? 'mi-results is-loading' : 'mi-results'} aria-busy={loading}>
      {geral.total === 0 ? <div className="admin-panel mi-state"><Info size={20} /><strong>Nenhum imóvel com estes filtros</strong><p>Altere ou limpe os filtros para ver os indicadores.</p><button type="button" className="button button-outline" onClick={() => setFilters(emptyMarketFilters)}>Limpar filtros</button></div> : <>
        <div className="metric-grid mi-grid">
          <Indicator label="Total de imóveis" icon={<Building2 />} value={String(geral.total)} hint="Cadastrados que atendem aos filtros" />
          <Indicator label="Imóveis disponíveis" icon={<Check />} value={String(geral.disponiveis)} hint="Publicados, em oferta agora" />
          <Indicator label={`Preço médio de ${kindText}`} icon={<Tag />} value={geral.n_preco >= MIN_SAMPLE ? money(geral.preco_medio!) : null} hint={geral.n_preco >= MIN_SAMPLE ? `${count(geral.n_preco)} ${scope} · metade custa até ${money(geral.preco_mediano!)}` : `Só ${count(geral.n_preco)} com preço de ${kindText}; mínimo de ${MIN_SAMPLE}`} />
          <Indicator label="Preço médio por m²" icon={<Ruler />} value={geral.n_m2 >= MIN_SAMPLE ? perMeter(geral.m2_medio!) : null} hint={geral.n_m2 >= MIN_SAMPLE ? `${count(geral.n_m2)} · ${kindText}, pela ${basisNames[basis]}` : `Só ${count(geral.n_m2)} com preço e área; mínimo de ${MIN_SAMPLE}`} />
          <Indicator label="Região com maior oferta" icon={<MapPin />} text value={topOffer.length ? topOffer.slice(0, 2).map((group) => group.regiao).join(' e ') + (topOffer.length > 2 ? ` e mais ${topOffer.length - 2}` : '') : null} hint={topOffer.length ? `${count(offerMax, 'imóvel disponível', 'imóveis disponíveis')}${topOffer.length > 1 ? ' em cada uma' : ''}` : 'Nenhum imóvel disponível no recorte'} />
          <Indicator label="Região com maior preço por m²" icon={<TrendingUp />} text value={topArea?.regiao ?? null} hint={topArea ? `${perMeter(topArea.m2_medio!)} · ${count(topArea.n_m2)}` : `Nenhuma região com ${MIN_SAMPLE} imóveis ou mais no cálculo`} />
        </div>

        <div className="mi-charts">
          <BarChart title={`Imóveis por ${unit[0]}`} subtitle="Quantidade de imóveis cadastrados" empty="Nenhum imóvel no recorte." bars={groupBars(groups, (group) => group.total, String, (group) => count(group.disponiveis, 'disponível', 'disponíveis'))} />
          <BarChart title={`Preço médio por ${unit[0]}`} subtitle={`Preço anunciado de ${kindText}, imóveis ${scope}`} empty={`Nenhum(a) ${unit[0]} com ${MIN_SAMPLE} imóveis ou mais com preço de ${kindText}.`} note={leftOut(priced.length, known.filter((group) => group.n_preco > 0).length)} bars={groupBars(priced, (group) => group.preco_medio!, money, (group) => `Média de ${count(group.n_preco)}`)} />
          <div className="mi-stack">
            <BarChart title="Preço médio por metro quadrado" subtitle={`Anúncios de ${kindText}, pela ${basisNames[basis]}`} empty={`Nenhum(a) ${unit[0]} com ${MIN_SAMPLE} imóveis ou mais com preço e área válidos.`} note={leftOut(measured.length, known.filter((group) => group.n_m2 > 0).length)} bars={groupBars(measured, (group) => group.m2_medio!, perMeter, (group) => `Média de ${count(group.n_m2)}`)} />
            <BarChart title="Venda e aluguel" subtitle="Imóveis disponíveis por finalidade" empty="Nenhum imóvel disponível no recorte." note={finalidades.ambos ? `${count(finalidades.ambos)} em venda e aluguel: ${finalidades.ambos === 1 ? 'conta' : 'contam'} nas duas barras.` : undefined} bars={geral.disponiveis ? ([['VENDA', 'Venda', finalidades.venda], ['ALUGUEL', 'Aluguel', finalidades.aluguel]] as const).map(([key, label, value]) => ({ key, label, value, display: String(value), detail: count(value, 'imóvel disponível', 'imóveis disponíveis'), active: filters.purpose === key, onSelect: () => set({ purpose: filters.purpose === key ? '' : key }) })) : []} />
          </div>
          <BarChart title="Tipos de imóvel" subtitle="Quantidade de imóveis cadastrados" empty="Nenhum imóvel no recorte." bars={report.tipos.map((type) => ({ key: type.tipo, label: typeNames[type.tipo] ?? type.tipo, value: type.total, display: String(type.total), detail: `${Math.round(type.total / typeTotal * 100)}% do recorte`, active: filters.type === type.tipo, onSelect: () => set({ type: filters.type === type.tipo ? '' : type.tipo }) }))} />
        </div>

        <DistrictMap groups={report.regioes} priceKind={priceKind} basis={basis} onFilter={(region) => set({ region, neighborhood: '' })} onHistory={onHistory} />
        <RegionTable key={grouping} groups={groups} byNeighborhood={grouping === 'bairro'} basis={basis} />
      </>}

      <details className="admin-panel mi-method"><summary className="panel-heading"><div><h2>Como calculamos</h2><p>{warningCount ? `${warningCount} ${warningCount === 1 ? 'ponto do cadastro para revisar' : 'pontos do cadastro para revisar'}` : 'Regras usadas nos indicadores'}</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
        <div className="mi-method-body"><ul>
          <li>As médias usam só imóveis publicados. Se você filtrar um status, passam a usar esse status.</li>
          <li>Venda e aluguel nunca entram na mesma média.</li>
          <li>O preço por m² é a média do valor de cada imóvel. Terrenos, chácaras e áreas usam a área do terreno; os demais, a área privativa.</li>
          <li>O período considera a data de cadastro no sistema, não a data do preço. Não há histórico de preços.</li>
        </ul>
        {warnings.filter(([, items]) => items.length).map(([title, items]) => <div key={title}><h3>{title}</h3><p>{items.join(' · ')}</p></div>)}</div>
      </details>
    </div>
  </section>
}
