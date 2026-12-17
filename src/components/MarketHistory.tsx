// Histórico e Tendências: preços ao longo do tempo, pesquisas, visualizações, contatos e oferta x interesse.
// Os números vêm agregados do banco (src/lib/marketHistory.ts); aqui só há apresentação.
import { useEffect, useRef, useState } from 'react'
import { Building2, ChevronDown, Download, Eye, Info, MessageCircle, Ruler, Search, Tag, X } from 'lucide-react'
import { MAX_COMPARE, MIN_RATE_VIEWS, MIN_SEARCHES, contactsOf, dayText, demandNames, getHistoryReport, localDay, purposeLabel, sourceNames } from '../lib/marketHistory'
import type { HistoryFilters, HistoryReport, NamedTotal, RankedProperty } from '../lib/marketHistory'
import { MIN_SAMPLE, UNKNOWN_REGION, basisForType } from '../lib/marketIntelligence'
import type { AreaBasis, PriceKind } from '../lib/marketIntelligence'
import type { PropertyOption } from '../lib/propertyValuation'
import type { PropertyStatus } from '../types'
import { FilterBox } from './FilterBox'
import { LineChart, lineColors } from './LineChart'
import { BarChart, Indicator, Segmented, count, money, perMeter } from './MarketIntelligence'
import { ListPagination } from './MetricsShared'
import { PropertyPriceHistory, percentText } from './PriceHistory'
import { PropertyPicker } from './PropertyValuation'
import { SizedPhoto } from './SizedPhoto'
import '../market-history.css'

const periods: Array<[string, string]> = [['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias'], ['183', 'Últimos 6 meses'], ['365', 'Último ano'], ['custom', 'Período personalizado']]
type Section = 'precos' | 'procura' | 'imoveis' | 'oferta'
type PriceMetric = 'medio' | 'mediano' | 'm2'
const metricNames: Record<PriceMetric, string> = { medio: 'Preço médio', mediano: 'Preço mediano', m2: 'Preço por m²' }
const whole = (value: number) => value.toLocaleString('pt-BR')
const share = (part: number, total: number) => total ? `${Math.round(part / total * 100)}%` : '—'
const periodFilters = (days: string) => ({ from: localDay(Number(days) - 1), to: localDay() })

function PriceSection({ report, kind, basis, compare, setCompare, regions, statusNames }: { report: HistoryReport; kind: PriceKind; basis: AreaBasis; compare: string[]; setCompare: (regions: string[]) => void; regions: string[]; statusNames: Record<PropertyStatus, string> }) {
  const [metric, setMetric] = useState<PriceMetric>('medio')
  const [property, setProperty] = useState<PropertyOption | null>(null)
  const { precos } = report
  const points = (region: string | null) => precos.series.filter((item) => item.regiao === region).map((item) => ({ day: item.dia, value: item[metric], detail: count(metric === 'm2' ? item.n_m2 : item.n) }))
  const series = compare.length ? compare.map((name) => ({ name, points: points(name) })) : [{ name: metricNames[metric], points: points(null) }]
  const hasAny = series.some((item) => item.points.some((point) => point.value != null))
  const tracked = precos.acompanhados
  const individualKind: PriceKind = property?.finalidade === 'ALUGUEL' ? 'ALUGUEL' : property?.finalidade === 'VENDA' ? 'VENDA' : kind
  return <>
    <section className="admin-panel"><div className="panel-heading"><div><h2>Evolução dos preços anunciados</h2><p>{kind === 'VENDA' ? 'Venda' : 'Aluguel'}, {basis === 'TERRENO' ? 'terrenos, chácaras e áreas' : 'imóveis construídos'}, publicados em cada data</p></div></div>
      <div className="mi-options mh-options"><Segmented label="Mostrar" value={metric} options={[['medio', 'Médio'], ['mediano', 'Mediano'], ['m2', 'Por m²']]} onChange={setMetric} />
        <div className="mh-compare"><label>Comparar regiões<select value="" disabled={compare.length >= MAX_COMPARE} onChange={(event) => setCompare([...compare, event.target.value])}><option value="">{compare.length >= MAX_COMPARE ? `Máximo de ${MAX_COMPARE}` : 'Adicionar região'}</option>{regions.filter((name) => !compare.includes(name)).map((name) => <option key={name}>{name}</option>)}</select></label>
          {compare.map((name, index) => <button type="button" key={name} onClick={() => setCompare(compare.filter((item) => item !== name))} aria-label={`Remover ${name} da comparação`}><i style={{ background: lineColors[index] }} />{name}<X size={13} /></button>)}</div></div>
      <LineChart series={series} label={metricNames[metric]} format={metric === 'm2' ? perMeter : money} empty={hasAny ? `O acompanhamento começou em ${report.coleta.precos ? dayText(report.coleta.precos) : 'breve'}. O gráfico aparece quando houver pelo menos duas datas para comparar.` : `São necessários pelo menos ${MIN_SAMPLE} imóveis com preço${metric === 'm2' ? ' e área' : ''} neste recorte.`} />
      <p className="mi-note">A linha também muda quando imóveis entram ou saem da oferta, não só quando os preços mudam. Cada ponto exige {MIN_SAMPLE} imóveis ou mais.</p></section>
    <div className="mi-charts">
      <section className="admin-panel"><div className="panel-heading"><div><h2>Mudanças de preço</h2><p>O mesmo imóvel comparado com ele mesmo, no período</p></div></div>
        <dl className="pv-facts mh-facts"><div><dt>Imóveis acompanhados</dt><dd>{tracked}</dd></div><div><dt>Com alteração de preço</dt><dd>{precos.alterados}{tracked > 0 && ` (${share(precos.alterados, tracked)})`}</dd></div><div><dt>Aumentaram</dt><dd>{precos.aumentaram}{tracked > 0 && ` (${share(precos.aumentaram, tracked)})`}</dd></div><div><dt>Reduziram</dt><dd>{precos.reduziram}{tracked > 0 && ` (${share(precos.reduziram, tracked)})`}</dd></div></dl>
        {precos.mudancas.length ? <div className="table-scroll"><table className="property-table stack-on-mobile mi-table"><thead><tr><th>Imóvel</th><th>De</th><th>Para</th><th>Variação</th></tr></thead><tbody>{precos.mudancas.map((item) => <tr key={`${item.imovel_id}${item.em}`}><td><strong>{item.codigo}</strong><small>{item.bairro} · {new Date(item.em).toLocaleDateString('pt-BR')}</small></td><td data-label="De">{money(item.antes)}</td><td data-label="Para">{money(item.preco)}</td><td data-label="Variação">{percentText((item.preco / item.antes - 1) * 100)}</td></tr>)}</tbody></table></div> : <p className="mi-empty"><Info size={16} />Nenhuma alteração de preço registrada no período.</p>}</section>
      <section className="admin-panel"><div className="panel-heading"><div><h2>Imóveis em oferta</h2><p>Publicados no fim de cada intervalo</p></div></div><LineChart series={[{ name: 'Imóveis em oferta', points: precos.oferta.map((item) => ({ day: item.dia, value: item.n })) }]} label="Imóveis em oferta" format={(value) => count(value)} fromZero empty={`O acompanhamento da oferta começou em ${report.coleta.precos ? dayText(report.coleta.precos) : 'breve'}. Faltam datas para comparar.`} /></section>
    </div>
    <section className="admin-panel"><div className="panel-heading"><div><h2>Histórico de um imóvel</h2><p>{property ? `${property.codigo} · ${property.categoria} · ${property.bairro}` : 'Preço inicial, alterações e variação acumulada'}</p></div>{property && <button type="button" className="button button-outline" onClick={() => setProperty(null)}>Trocar</button>}</div>
      {property ? <PropertyPriceHistory id={property.id} kind={individualKind} /> : <PropertyPicker statusNames={statusNames} onPick={setProperty} />}</section>
  </>
}

function SearchSection({ report, filters, set }: { report: HistoryReport; filters: HistoryFilters; set: (patch: Partial<HistoryFilters>) => void }) {
  const { pesquisas } = report
  const bars = (items: NamedTotal[], active: (item: NamedTotal) => boolean, select: (item: NamedTotal) => void, name = (value: string) => value) => items.map((item) => ({ key: `${item.regiao}|${item.nome}`, label: name(item.nome), value: item.total, display: whole(item.total), detail: `${share(item.total, pesquisas.total)} das pesquisas${item.regiao && item.regiao !== item.nome ? ` · ${item.regiao}` : ''}`, active: active(item), onSelect: () => select(item) }))
  const empty = 'Nenhuma pesquisa com este dado no período.'
  const unknown = [pesquisas.sem_local > 0 && `${whole(pesquisas.sem_local)} sem bairro ou região`, pesquisas.nao_reconhecidas > 0 && `${whole(pesquisas.nao_reconhecidas)} com um texto que não é bairro nem região conhecida`].filter(Boolean).join(' e ')
  return <>
    <section className="admin-panel"><div className="panel-heading"><div><h2>Volume de pesquisas</h2><p>{count(pesquisas.total, 'pesquisa', 'pesquisas')} no site, no período. O último ponto pode estar incompleto</p></div></div><LineChart series={[{ name: 'Pesquisas', points: pesquisas.serie.map((item) => ({ day: item.dia, value: item.n })) }]} label="Pesquisas no site" format={(value) => count(value, 'pesquisa', 'pesquisas')} fromZero empty={`A contagem de pesquisas começou em ${report.coleta.pesquisas ? dayText(report.coleta.pesquisas) : 'breve'}. O gráfico aparece a partir do segundo dia.`} /></section>
    <div className="mi-charts">
      <BarChart title="Regiões mais pesquisadas" subtitle="Quantidade de pesquisas, não de imóveis" empty={empty} note={unknown ? `Fora deste ranking: ${unknown}.` : undefined} bars={bars(pesquisas.regioes, (item) => filters.region === item.nome && !filters.neighborhood, (item) => set({ region: filters.region === item.nome ? '' : item.nome, neighborhood: '' }))} />
      <BarChart title="Bairros mais pesquisados" subtitle="Quantidade de pesquisas" empty={empty} bars={bars(pesquisas.bairros, (item) => filters.neighborhood === item.nome, (item) => set(filters.neighborhood === item.nome ? { neighborhood: '' } : { region: item.regiao ?? '', neighborhood: item.nome }))} />
      <BarChart title="Tipos mais pesquisados" subtitle="Pesquisas com um tipo escolhido" empty={empty} bars={bars(pesquisas.tipos, (item) => filters.type === item.nome, (item) => set({ type: filters.type === item.nome ? '' : item.nome }))} />
      <div className="mi-stack"><BarChart title="Venda e aluguel" subtitle="Finalidade escolhida na pesquisa" empty={empty} bars={bars(pesquisas.finalidades, (item) => filters.purpose === item.nome, (item) => set({ purpose: filters.purpose === item.nome ? '' : item.nome as PriceKind }), purposeLabel)} />
        {pesquisas.faixas.length > 0 && <BarChart title="Faixas de preço" subtitle="Pesquisas com preço informado" empty={empty} bars={pesquisas.faixas.map((item, index) => ({ key: String(index), label: [item.minimo != null && `de ${money(item.minimo)}`, item.maximo != null && `até ${money(item.maximo)}`].filter(Boolean).join(' '), value: item.total, display: whole(item.total), detail: item.finalidade ? purposeLabel(item.finalidade) : 'Sem finalidade' }))} />}</div>
    </div>
  </>
}

type RankSort = 'visualizacoes' | 'crescimento' | 'contatos'
const growthOf = (item: RankedProperty) => item.antes == null ? null : item.visualizacoes - item.antes
function ViewsSection({ report, statusNames, readOnly }: { report: HistoryReport; statusNames: Record<PropertyStatus, string>; readOnly: boolean }) {
  const [sort, setSort] = useState<RankSort>('visualizacoes')
  const [requested, setPage] = useState(1)
  const [by, setBy] = useState<'regiao' | 'tipo' | 'finalidade'>('regiao')
  const { visualizacoes: views } = report
  const PAGE = 10
  const comparable = views.antes != null
  const scored = (item: RankedProperty) => sort === 'visualizacoes' ? item.visualizacoes : sort === 'contatos' ? contactsOf(item) : growthOf(item) ?? 0
  const ranking = [...views.ranking].sort((left, right) => scored(right) - scored(left) || right.visualizacoes - left.visualizacoes || left.codigo.localeCompare(right.codigo))
  const page = Math.min(requested, Math.max(1, Math.ceil(ranking.length / PAGE)))
  const rows = views.desempenho.filter((item) => item.por === by)
  const bars = (items: NamedTotal[], name: (value: string) => string) => items.map((item) => ({ key: item.nome, label: name(item.nome), value: item.total, display: whole(item.total), detail: `${share(item.total, views.total)} das visualizações` }))
  return <>
    <section className="admin-panel"><div className="panel-heading"><div><h2>Imóveis mais visualizados</h2><p>{views.imoveis ? `Média de ${(views.total / views.imoveis).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} visualizações por imóvel visto` : 'Visualização não é contato: só indica que a página foi aberta'}</p></div></div>
      {ranking.length ? <>
        <div className="mi-options mh-options"><Segmented label="Ordenar por" value={sort} options={[['visualizacoes', 'Visualizações'], ...(comparable ? [['crescimento', 'Crescimento'] as [RankSort, string]] : []), ['contatos', 'Contatos']]} onChange={(next) => { setSort(next); setPage(1) }} /></div>
        <div className="table-scroll"><table className="property-table stack-on-mobile mi-table mh-ranking"><thead><tr><th>#</th><th>Imóvel</th><th>Bairro</th><th>Valor anunciado</th><th>Visualizações</th><th>Variação</th><th>Contatos</th></tr></thead><tbody>{ranking.slice((page - 1) * PAGE, page * PAGE).map((item, index) => { const growth = growthOf(item); return <tr key={item.id}>
          <td className="mh-position">{(page - 1) * PAGE + index + 1}º</td>
          <td className="mh-property"><a className="table-property is-clickable" href={readOnly ? `/imoveis/${item.id}` : `/admin?view=editor&id=${item.id}`} target="_blank" rel="noreferrer" title={readOnly ? 'Ver anúncio em nova aba' : 'Abrir cadastro em nova aba'}>{item.foto ? <SizedPhoto url={item.foto} sizes="72px" /> : <span className="pv-nophoto"><Building2 size={16} /></span>}<div><strong>{item.codigo}</strong><span>{item.tipo}{item.status !== 'PUBLICADO' && ` · ${statusNames[item.status] ?? item.status}`}</span></div></a></td>
          <td data-label="Bairro">{item.bairro}</td><td data-label="Valor anunciado" data-short="Valor">{item.preco_venda != null ? money(item.preco_venda) : item.preco_aluguel != null ? `${money(item.preco_aluguel)}/mês` : '—'}</td><td data-label="Visualizações" data-short="Visitas"><strong>{whole(item.visualizacoes)}</strong></td>
          <td data-label="Variação">{growth == null ? <span className="mi-few">Sem período anterior</span> : <>{growth > 0 && '+'}{whole(growth)}<small>eram {whole(item.antes!)}</small></>}</td><td data-label="Contatos">{contactsOf(item)}<small>{[item.whatsapp && `${item.whatsapp} WhatsApp`, item.solicitacoes && count(item.solicitacoes, 'solicitação', 'solicitações')].filter(Boolean).join(', ')}</small></td></tr> })}</tbody></table></div>
        {ranking.length > PAGE && <ListPagination total={ranking.length} page={page} pageSize={PAGE} unit="imóveis" onPage={setPage} />}
      </> : <p className="mi-empty"><Info size={16} />Nenhuma visualização nem contato neste recorte. A contagem de visualizações começou em {report.coleta.visualizacoes ? dayText(report.coleta.visualizacoes) : 'breve'}.</p>}</section>
    {views.total > 0 && <section className="admin-panel"><div className="panel-heading"><div><h2>Visualizações ao longo do tempo</h2><p>Uma por imóvel em cada visita ao site. O último ponto pode estar incompleto</p></div></div><LineChart series={[{ name: 'Visualizações', points: views.serie.map((item) => ({ day: item.dia, value: item.n })) }]} label="Visualizações" format={(value) => count(value, 'visualização', 'visualizações')} fromZero empty="O gráfico aparece a partir do segundo dia de contagem." /></section>}
    <section className="admin-panel"><div className="panel-heading"><div><h2>Desempenho dos anúncios</h2><p>Visualizações e contatos registrados no período</p></div></div>
      <div className="mi-options mh-options"><Segmented label="Comparar por" value={by} options={[['regiao', 'Região'], ['tipo', 'Tipo'], ['finalidade', 'Finalidade']]} onChange={setBy} /></div>
      {rows.length ? <div className="table-scroll"><table className="property-table stack-on-mobile mi-table mh-performance"><thead><tr><th>{by === 'regiao' ? 'Região' : by === 'tipo' ? 'Tipo' : 'Finalidade'}</th><th>Visualizações</th><th>Cliques no WhatsApp</th><th>Solicitações</th><th>Taxa de contato</th></tr></thead><tbody>{rows.map((item) => <tr key={item.nome}><td><strong>{by === 'finalidade' ? purposeLabel(item.nome) : item.nome}</strong></td><td data-label="Visualizações" data-short="Visitas">{whole(item.visualizacoes)}</td><td data-label="Cliques no WhatsApp" data-short="WhatsApp">{whole(item.whatsapp)}</td><td data-label="Solicitações">{whole(item.solicitacoes)}</td><td data-label="Taxa de contato" data-short="Taxa">{item.taxa == null ? <span className="mi-few">Dados insuficientes</span> : `${item.taxa.toLocaleString('pt-BR')}%`}</td></tr>)}</tbody></table></div> : <p className="mi-empty"><Info size={16} />Nenhum evento neste recorte.</p>}
      <p className="mi-note">Taxa de contato = cliques no WhatsApp e solicitações ÷ visualizações, nos dias em que os dois eram contados. É relação entre eventos, não quantidade de pessoas, e exige {MIN_RATE_VIEWS} visualizações ou mais.</p></section>
    {views.total > 0 && <div className="mi-charts"><BarChart title="De onde vêm as visitas" subtitle="Site ou link anterior" empty="" bars={bars(views.origens, (name) => sourceNames[name] ?? name)} /><BarChart title="Aparelho usado" subtitle="Visualizações por tipo de aparelho" empty="Sem informação de aparelho." bars={bars(views.dispositivos, (name) => name[0].toUpperCase() + name.slice(1))} /></div>}
  </>
}

function DemandSection({ report }: { report: HistoryReport }) {
  const [requested, setPage] = useState(1)
  const PAGE = 10, page = Math.min(requested, Math.max(1, Math.ceil(report.oferta.length / PAGE)))
  const located = report.pesquisas.regioes.reduce((sum, item) => sum + item.total, 0)
  return <section className="admin-panel"><div className="panel-heading"><div><h2>Oferta e interesse por região</h2><p>Pesquisas e visualizações no período, comparadas com os imóveis publicados hoje na RDS</p></div></div>
    {located < MIN_SEARCHES && <p className="mi-empty"><Info size={16} />A classificação aparece com {MIN_SEARCHES} pesquisas por região ou mais. Até agora: {whole(located)}.</p>}
    {report.oferta.length ? <div className="table-scroll"><table className="property-table stack-on-mobile mi-table"><thead><tr><th>Região</th><th>Pesquisas</th><th>Disponíveis</th><th>Pesquisas por imóvel</th><th>Visualizações</th><th>Preço médio</th><th>Médio por m²</th></tr></thead><tbody>{report.oferta.slice((page - 1) * PAGE, page * PAGE).map((item) => <tr key={item.regiao}>
      <td><strong>{item.regiao}</strong>{item.classe && item.classe !== 'EQUILIBRADO' && <em className={item.classe === 'MENOR' ? 'mi-tag' : 'mi-tag is-high'}>{demandNames[item.classe]}</em>}{item.maior_oferta && <em className="mi-tag">Maior oferta</em>}</td>
      <td data-label="Pesquisas">{whole(item.pesquisas)}</td><td data-label="Disponíveis">{item.oferta}</td><td data-label="Pesquisas por imóvel" data-short="Por imóvel">{item.relacao == null ? '—' : item.relacao.toLocaleString('pt-BR')}</td><td data-label="Visualizações" data-short="Visitas">{whole(item.visualizacoes)}</td>
      <td data-label="Preço médio">{item.preco_medio == null ? '—' : money(item.preco_medio)}</td><td data-label="Médio por m²">{item.m2_medio == null ? '—' : perMeter(item.m2_medio)}</td></tr>)}</tbody></table></div> : <p className="mi-empty"><Info size={16} />Nenhuma região neste recorte.</p>}
    {report.oferta.length > PAGE && <ListPagination total={report.oferta.length} page={page} pageSize={PAGE} unit="regiões" onPage={setPage} />}
    <p className="mi-note">Indicador interno: compara a fatia de pesquisas com a fatia de imóveis de cada região dentro da RDS. “Maior interesse” é uma fatia de pesquisas 1,5 vez maior que a de imóveis (com 5 pesquisas ou mais); “Menor interesse”, até metade. Não mede a demanda de todo o mercado de Brasília. Preços aparecem com {MIN_SAMPLE} imóveis ou mais.</p></section>
}

export default function MarketHistory({ statusNames, readOnly, initialRegion }: { statusNames: Record<PropertyStatus, string>; readOnly: boolean; initialRegion: string }) {
  const [period, setPeriod] = useState('30')
  const [filters, setFilters] = useState<HistoryFilters>(() => ({ ...periodFilters('30'), region: initialRegion, neighborhood: '', type: '', purpose: '', status: '' }))
  const [chosenPrice, setChosenPrice] = useState<PriceKind>('VENDA')
  const [chosenBasis, setChosenBasis] = useState<AreaBasis>('CONSTRUIDA')
  const [compare, setCompare] = useState<string[]>([])
  const [section, setSection] = useState<Section>('precos')
  const [report, setReport] = useState<HistoryReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [pdf, setPdf] = useState({ busy: false, error: '' })
  const request = useRef(0)
  const kind = filters.purpose || chosenPrice, basis = filters.type ? basisForType(filters.type) : chosenBasis
  const invalid = !filters.from || !filters.to || filters.from > filters.to

  useEffect(() => {
    if (invalid) return
    const id = ++request.current
    setLoading(true); setError('')
    getHistoryReport(filters, kind, basis, compare)
      .then((next) => { if (id === request.current) setReport(next) })
      .catch((reason: unknown) => { if (id === request.current) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o histórico.') })
      .finally(() => { if (id === request.current) setLoading(false) })
    return () => { request.current++ }
  }, [filters, kind, basis, compare, invalid, attempt])

  const set = (patch: Partial<HistoryFilters>) => setFilters((current) => ({ ...current, ...patch }))
  const download = async () => {
    if (!report) return
    setPdf({ busy: true, error: '' })
    try { const { downloadMarketReport } = await import('../lib/marketReportPdf'); await downloadMarketReport(report, filters, kind, basis); setPdf({ busy: false, error: '' }) } catch { setPdf({ busy: false, error: 'Não foi possível gerar o PDF. Tente novamente.' }) }
  }
  const heading = <div className="admin-page-heading"><div><span className="eyebrow gold">COMPORTAMENTO DO MERCADO</span><h1>Histórico e Tendências</h1><p>Preços anunciados ao longo do tempo e o que os visitantes procuram no site da RDS.</p></div>{report && <button type="button" className="button button-dark" disabled={pdf.busy || loading || invalid} onClick={() => void download()}><Download size={15} /><span>{pdf.busy ? 'Gerando...' : 'Relatório em PDF'}</span></button>}</div>
  if (!report) return <section className="market-intelligence">{heading}{error
    ? <div className="admin-panel mi-state" role="alert"><Info size={20} /><strong>Não foi possível abrir o histórico</strong><p>{error}</p><button type="button" className="button button-dark" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</button></div>
    : <div className="admin-panel mi-state" role="status"><span className="spinner" /><p>Calculando o histórico...</p></div>}</section>

  const places = report.opcoes.bairros ?? []
  const regions = [...new Set([...places.map((item) => item.regiao), ...(filters.region ? [filters.region] : [])])].filter((name) => name !== UNKNOWN_REGION).sort((left, right) => left.localeCompare(right, 'pt-BR'))
  const neighborhoods = places.filter((item): item is { regiao: string; bairro: string } => Boolean(item.bairro) && (!filters.region || item.regiao === filters.region))
  const activeCount = [filters.region && !filters.neighborhood, filters.neighborhood, filters.type, filters.purpose, filters.status, period !== '30'].filter(Boolean).length
  const current = report.precos.series.filter((item) => item.regiao == null).at(-1)
  const general = report.visualizacoes.desempenho.find((item) => item.por === 'geral')
  const { coleta } = report
  const partial = ([['preços e oferta', coleta.precos], ['pesquisas', coleta.pesquisas], ['visualizações', coleta.visualizacoes], ['contatos', coleta.contatos]] as Array<[string, string | null]>).filter(([, start]) => start && start > report.de)
  // Datas iguais em uma frase só.
  const startGroups = [...partial.reduce((map, [name, start]) => map.set(start!, [...(map.get(start!) ?? []), name]), new Map<string, string[]>())].map(([start, names]) => `${names.join(', ').replace(/, ([^,]*)$/, ' e $1')} em ${dayText(start)}`)
  const offer = report.precos.oferta.at(-1)
  const kindText = kind === 'VENDA' ? 'venda' : 'aluguel'
  return <section className="market-intelligence market-history">{heading}
    {pdf.error && <div className="admin-alert error-alert" role="alert">{pdf.error}</div>}
    <div className="admin-panel mi-filters"><FilterBox activeCount={activeCount} resultLabel="Ver resultados"><div className="admin-filters">
      <select aria-label="Período" value={period} onChange={(event) => { setPeriod(event.target.value); if (event.target.value !== 'custom') set(periodFilters(event.target.value)) }}>{periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      {period === 'custom' && <><label className="report-date">De<input type="date" max={localDay()} value={filters.from} onChange={(event) => set({ from: event.target.value })} /></label><label className="report-date">até<input type="date" max={localDay()} value={filters.to} onChange={(event) => set({ to: event.target.value })} /></label></>}
      <select aria-label="Região administrativa" value={filters.region} onChange={(event) => set({ region: event.target.value, neighborhood: '' })}><option value="">Todas as regiões</option>{regions.map((name) => <option key={name}>{name}</option>)}</select>
      <select aria-label="Bairro" value={filters.neighborhood ? `${filters.region}|${filters.neighborhood}` : ''} onChange={(event) => { const [region, neighborhood] = event.target.value.split('|'); set(neighborhood ? { region, neighborhood } : { neighborhood: '' }) }}><option value="">Todos os bairros</option>{neighborhoods.map((item) => <option key={`${item.regiao}|${item.bairro}`} value={`${item.regiao}|${item.bairro}`}>{item.bairro}</option>)}</select>
      <select aria-label="Tipo de imóvel" value={filters.type} onChange={(event) => set({ type: event.target.value })}><option value="">Todos os tipos</option>{(report.opcoes.tipos ?? []).map((name) => <option key={name}>{name}</option>)}</select>
      <select aria-label="Finalidade" value={filters.purpose} onChange={(event) => set({ purpose: event.target.value as HistoryFilters['purpose'] })}><option value="">Venda e aluguel</option><option value="VENDA">Venda</option><option value="ALUGUEL">Aluguel</option></select>
      <select aria-label="Status atual do imóvel" title="Vale para visualizações e contatos" value={filters.status} onChange={(event) => set({ status: event.target.value as HistoryFilters['status'] })}><option value="">Todos os status</option>{Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <button type="button" className="clear-button" disabled={!activeCount} onClick={() => { setPeriod('30'); setFilters({ ...periodFilters('30'), region: '', neighborhood: '', type: '', purpose: '', status: '' }) }}>Limpar filtros</button>
    </div>{invalid && <p className="interaction-filter-error" role="alert">Informe as duas datas; a inicial deve ser anterior ou igual à final.</p>}</FilterBox>
      <div className="mi-options"><Segmented label="Preços de" value={kind} options={[['VENDA', 'Venda'], ['ALUGUEL', 'Aluguel']]} locked={filters.purpose ? 'Definido pelo filtro de finalidade' : undefined} onChange={setChosenPrice} /><Segmented label="Imóveis" value={basis} options={[['CONSTRUIDA', 'Construídos'], ['TERRENO', 'Terrenos']]} locked={filters.type ? 'Definido pelo filtro de tipo' : undefined} onChange={setChosenBasis} /></div></div>
    {error && <div className="admin-alert error-alert" role="alert">{error}<button type="button" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</button></div>}
    {startGroups.length > 0 && <div className="pv-alert mh-start" role="status"><Info size={17} /><div><strong>O histórico ainda não cobre todo o período</strong><p>Início da coleta: {startGroups.join('; ')}. Não há dados anteriores a essas datas.{filters.status && ' O status filtra só visualizações e contatos.'}</p></div></div>}

    <div className={loading ? 'mi-results is-loading' : 'mi-results'} aria-busy={loading}>
      <div className="metric-grid mi-grid">
        <Indicator label={`Preço médio de ${kindText}`} icon={<Tag />} value={current?.medio == null ? null : money(current.medio)} hint={current?.medio == null ? `Só ${count(current?.n ?? 0)} com preço; mínimo de ${MIN_SAMPLE}` : `Mediano: ${money(current.mediano!)} · ${count(current.n)} em ${dayText(current.dia)}`} />
        <Indicator label="Preço médio por m²" icon={<Ruler />} value={current?.m2 == null ? null : perMeter(current.m2)} hint={current?.m2 == null ? `Só ${count(current?.n_m2 ?? 0)} com preço e área; mínimo de ${MIN_SAMPLE}` : `${count(current.n_m2)} · ${basis === 'TERRENO' ? 'área do terreno' : 'área privativa'}`} />
        <Indicator label="Imóveis em oferta" icon={<Building2 />} value={offer ? whole(offer.n) : null} hint={offer ? `Publicados em ${dayText(offer.dia)}` : 'Sem dados neste período'} />
        <Indicator label="Pesquisas no site" icon={<Search />} value={coleta.pesquisas && coleta.pesquisas > report.ate ? null : whole(report.pesquisas.total)} hint={report.pesquisas.regioes[0] ? `Região mais pesquisada: ${report.pesquisas.regioes[0].nome}` : 'Nenhuma com região no período'} />
        <Indicator label="Visualizações de imóveis" icon={<Eye />} value={coleta.visualizacoes && coleta.visualizacoes > report.ate ? null : whole(report.visualizacoes.total)} hint={report.visualizacoes.antes != null ? `Período anterior: ${whole(report.visualizacoes.antes)}` : report.visualizacoes.total && report.visualizacoes.ranking[0] ? `Mais visto: ${report.visualizacoes.ranking[0].codigo}` : 'Ainda sem período anterior para comparar'} />
        <Indicator label="Contatos" icon={<MessageCircle />} value={coleta.contatos && coleta.contatos > report.ate ? null : whole(general ? contactsOf(general) : 0)} hint={general ? `${general.whatsapp} no WhatsApp e ${general.solicitacoes} pelo formulário` : 'Nenhum no período'} />
      </div>
      <div className="metrics-tabs mh-sections" role="tablist" aria-label="Seções do histórico">{([['precos', 'Preços', 'Preços'], ['procura', 'Procura', 'Procura'], ['imoveis', 'Visualizações e contatos', 'Visitas'], ['oferta', 'Oferta e interesse', 'Oferta']] as Array<[Section, string, string]>).map(([key, label, short]) => <button type="button" role="tab" key={key} aria-label={label} aria-selected={section === key} className={section === key ? 'is-active' : ''} onClick={(event) => { setSection(key); event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }) }}><span className="tab-full">{label}</span><span className="tab-short" aria-hidden="true">{short}</span></button>)}</div>
      {section === 'precos' && <PriceSection report={report} kind={kind} basis={basis} compare={compare} setCompare={setCompare} regions={regions} statusNames={statusNames} />}
      {section === 'procura' && <SearchSection report={report} filters={filters} set={set} />}
      {section === 'imoveis' && <ViewsSection report={report} statusNames={statusNames} readOnly={readOnly} />}
      {section === 'oferta' && <DemandSection report={report} />}
      <details className="admin-panel mi-method"><summary className="panel-heading"><div><h2>Como contamos</h2><p>Regras de pesquisas, visualizações, contatos e preços</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary><div className="mi-method-body"><ul>
        <li><strong>Pesquisa:</strong> filtros usados na lista de imóveis do site. A mesma pesquisa conta uma vez por visita, e refinar os filtros em até 2 minutos, sem trocar de local, continua sendo a mesma.</li>
        <li><strong>Visualização:</strong> página do imóvel aberta por 3 segundos. Cada imóvel conta uma vez por visita; a visita termina após 30 minutos sem atividade.</li>
        <li><strong>Contato:</strong> clique no WhatsApp do imóvel ou formulário enviado. A mesma pessoa pode gerar mais de um.</li>
        <li><strong>Preços:</strong> registrados na hora em que mudam no cadastro e conferidos todo dia às 3h10. Só preços anunciados.</li>
        <li>A equipe logada, robôs e visitantes com “não rastrear” ativado não são contados. Não guardamos nome, IP nem o texto digitado.</li>
      </ul></div></details>
    </div>
  </section>
}
