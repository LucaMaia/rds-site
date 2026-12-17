// Avaliação Mercadológica: formulário, resultado e histórico.
// Os comparáveis e os valores vêm prontos do banco (src/lib/propertyValuation.ts); aqui só há apresentação.
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Building2, Check, ChevronDown, Download, ExternalLink, Info, RotateCcw, Ruler, Save, Search, TrendingDown, TrendingUp, Scale } from 'lucide-react'
import { DISCLAIMER, GOOD_SAMPLE, HISTORY_PAGE, MIN_COMPARABLES, evaluateProperty, getValuation, getValuationOptions, levelNames, listValuations, qualityNames, saveValuation, scopeText, searchValuationProperties, usesLandArea } from '../lib/propertyValuation'
import type { Comparable, PropertyOption, SavedValuation, ValuationInput, ValuationOptions, ValuationPurpose, ValuationResult, ValuationSummary } from '../lib/propertyValuation'
import type { PropertyStatus } from '../types'
import { AdminModal } from './AdminModal'
import { BarChart, Indicator, Segmented, count, money, perMeter } from './MarketIntelligence'
import { ComparableHistory } from './PriceHistory'
import { ListPagination } from './MetricsShared'
import { SizedPhoto } from './SizedPhoto'
import '../property-valuation.css'

const numberFields = ['area_privativa', 'area_construida', 'area_terreno', 'quartos', 'suites', 'banheiros', 'vagas', 'idade', 'valor_referencia'] as const
type NumberField = typeof numberFields[number]
type TextField = 'categoria' | 'regiao' | 'bairro' | 'endereco' | 'acabamento' | 'conservacao'
type Form = Record<NumberField | TextField, string> & { finalidade: ValuationPurpose }
type Origin = 'CADASTRADO' | 'EXTERNO'
interface Linked { id: string; codigo: string; titulo: string; foto: string | null; status?: PropertyStatus; preco_venda?: number | null; preco_aluguel?: number | null }

const emptyForm: Form = { finalidade: 'VENDA', categoria: '', regiao: '', bairro: '', endereco: '', area_privativa: '', area_construida: '', area_terreno: '', quartos: '', suites: '', banheiros: '', vagas: '', acabamento: '', conservacao: '', idade: '', valor_referencia: '' }
const fieldNames: Record<NumberField, string> = { area_privativa: 'Área privativa', area_construida: 'Área construída', area_terreno: 'Área do terreno', quartos: 'Quartos', suites: 'Suítes', banheiros: 'Banheiros', vagas: 'Vagas', idade: 'Idade do imóvel', valor_referencia: 'Valor de referência' }
const integerFields: readonly NumberField[] = ['quartos', 'suites', 'banheiros', 'vagas', 'idade']
const UNKNOWN = 'Região não identificada'
const purposeNames: Record<ValuationPurpose, string> = { VENDA: 'Venda', ALUGUEL: 'Aluguel' }
const toText = (value: number | null | undefined) => value == null ? '' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const area = (value: number) => `${toText(value)} m²`
const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const messageOf = (reason: unknown) => reason instanceof Error ? reason.message : 'Não foi possível concluir. Tente novamente.'

/** Aceita "1.500,50", "1500,5", "1500.5" e "R$ 1.500". */
function parseNumber(text: string): number | null {
  const clean = text.replace(/R\$|\s/g, '')
  const normal = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(clean) ? clean.replace(/\./g, '') : clean
  return /^\d+(\.\d+)?$/.test(normal) ? Number(normal) : null
}

/** Campos que fazem sentido para o tipo: lote não tem quartos nem área construída. */
function visibleNumbers(category: string): NumberField[] {
  if (['Terreno', 'Área'].includes(category)) return ['area_terreno']
  const rooms: NumberField[] = category.startsWith('Comercial') ? ['banheiros', 'vagas'] : ['quartos', 'suites', 'banheiros', 'vagas']
  return usesLandArea(category) ? ['area_terreno', 'area_construida', ...rooms, 'idade'] : ['area_privativa', 'area_construida', 'area_terreno', ...rooms, 'idade']
}

function toInput(form: Form, linked: Linked | null): { input: ValuationInput; error: string } {
  const visible = visibleNumbers(form.categoria)
  const text = (value: string) => value.trim().slice(0, 200) || undefined
  const built = visible.includes('idade')
  const input: ValuationInput = {
    ...(linked ? { imovel_id: linked.id, codigo: linked.codigo, foto: linked.foto ?? undefined } : {}),
    finalidade: form.finalidade, categoria: form.categoria, regiao: form.regiao, bairro: text(form.bairro), endereco: text(form.endereco),
    acabamento: built ? text(form.acabamento) : undefined, conservacao: built ? text(form.conservacao) : undefined,
  }
  let error = ''
  for (const field of [...visible, 'valor_referencia'] as NumberField[]) {
    if (!form[field].trim()) continue
    const value = parseNumber(form[field])
    if (value == null || value >= 1e10 || (integerFields.includes(field) && (!Number.isInteger(value) || value > 999))) error ||= `${fieldNames[field]}: digite um número válido.`
    else input[field] = value
  }
  const main: NumberField = usesLandArea(form.categoria) ? 'area_terreno' : 'area_privativa'
  if (!form.categoria) error = 'Escolha o tipo do imóvel.'
  else if (!form.regiao) error = 'Escolha a região do imóvel.'
  else if (!error && !input[main]) error = `${fieldNames[main]}: preencha para calcular.`
  return { input, error }
}

export function PropertyPicker({ statusNames, onPick }: { statusNames: Record<PropertyStatus, string>; onPick: (property: PropertyOption) => void }) {
  const [term, setTerm] = useState('')
  const [found, setFound] = useState<{ term: string; rows: PropertyOption[] } | null>(null)
  const [error, setError] = useState('')
  const clean = term.trim()
  useEffect(() => {
    setError('')
    if (clean.length < 2) { setFound(null); return }
    let active = true
    const timer = window.setTimeout(() => {
      searchValuationProperties(clean).then((rows) => { if (active) setFound({ term: clean, rows }) }).catch((reason: unknown) => { if (active) setError(messageOf(reason)) })
    }, 300)
    return () => { active = false; window.clearTimeout(timer) }
  }, [clean])
  return <div className="pv-picker">
    <label className="admin-field">Buscar imóvel<span className="pv-search"><Search size={15} aria-hidden="true" /><input type="search" value={term} maxLength={80} autoComplete="off" placeholder="Código, endereço, bairro ou região" onChange={(event) => setTerm(event.target.value)} /></span></label>
    {error && <p className="pv-error" role="alert">{error}</p>}
    <div aria-live="polite">{found && (found.rows.length ? <ul className="pv-found">{found.rows.map((item) => <li key={item.id}><button type="button" onClick={() => onPick(item)}>
      {item.foto ? <SizedPhoto url={item.foto} sizes="72px" /> : <span className="pv-nophoto"><Building2 size={18} /></span>}
      <span><strong>{item.codigo} · {item.categoria}</strong><small>{[item.bairro, item.regiao !== item.bairro && item.regiao !== UNKNOWN && item.regiao, item.endereco].filter(Boolean).join(' · ')}</small>
        <small>{[item.area_privativa && `${area(item.area_privativa)} privativos`, item.area_terreno && `${area(item.area_terreno)} de terreno`, item.quartos && count(item.quartos, 'quarto', 'quartos'), item.preco_venda && money(item.preco_venda), item.preco_aluguel && `${money(item.preco_aluguel)}/mês`, statusNames[item.status] ?? item.status].filter(Boolean).join(' · ')}</small></span>
    </button></li>)}</ul> : <p className="mi-empty"><Info size={16} />Nenhum imóvel encontrado para “{found.term}”.</p>)}
    {found?.rows.length === 8 && <p className="pv-hint">Mostrando os 8 primeiros. Digite mais para refinar.</p>}</div>
  </div>
}

function ValuationForm({ form, linked, options, busy, error, set, onSubmit }: { form: Form; linked: Linked | null; options: ValuationOptions; busy: boolean; error: string; set: (patch: Partial<Form>) => void; onSubmit: () => void }) {
  const visible = visibleNumbers(form.categoria)
  const main: NumberField = usesLandArea(form.categoria) ? 'area_terreno' : 'area_privativa'
  const regions = [...new Set(options.bairros.map((item) => item.regiao))].sort((left, right) => left.localeCompare(right, 'pt-BR'))
  const neighborhoods = options.bairros.filter((item) => !form.regiao || item.regiao === form.regiao)
  const number = (field: NumberField, label = fieldNames[field]) => <label className="admin-field" key={field}>{label}{field === main && ' *'}
    <input inputMode={integerFields.includes(field) ? 'numeric' : 'decimal'} autoComplete="off" maxLength={18} required={field === main} value={form[field]} onChange={(event) => set({ [field]: event.target.value })} /></label>
  const choose = (field: 'acabamento' | 'conservacao', label: string, items: string[]) => <label className="admin-field">{label}<select value={form[field]} onChange={(event) => set({ [field]: event.target.value })}><option value="">Não informado</option>{items.map((item) => <option key={item}>{item}</option>)}</select></label>
  const pickNeighborhood = (bairro: string) => {
    // Bairro conhecido preenche a região sozinho.
    const known = form.regiao ? undefined : options.bairros.find((item) => item.bairro.toLocaleLowerCase('pt-BR') === bairro.trim().toLocaleLowerCase('pt-BR'))
    set(known ? { bairro, regiao: known.regiao } : { bairro })
  }
  return <form className="pv-form" noValidate onSubmit={(event) => { event.preventDefault(); onSubmit() }}>
    <Segmented label="Finalidade" value={form.finalidade} options={[['VENDA', 'Venda'], ['ALUGUEL', 'Aluguel']]} onChange={(finalidade) => {
      const price = linked && (finalidade === 'VENDA' ? linked.preco_venda : linked.preco_aluguel)
      set({ finalidade, valor_referencia: finalidade === form.finalidade ? form.valor_referencia : toText(price) })
    }} />
    <fieldset><legend>Localização e tipo</legend><div className="pv-fields">
      <label className="admin-field">Tipo do imóvel *<select required value={form.categoria} onChange={(event) => set({ categoria: event.target.value })}><option value="">Selecione</option>{options.categorias.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="admin-field">Região *<select required value={form.regiao} onChange={(event) => set({ regiao: event.target.value, bairro: '' })}><option value="">Selecione</option>{regions.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="admin-field">Bairro<input list="pv-bairros" autoComplete="off" maxLength={120} placeholder="Melhora a precisão" value={form.bairro} onChange={(event) => pickNeighborhood(event.target.value)} /><datalist id="pv-bairros">{neighborhoods.map((item) => <option key={`${item.regiao}|${item.bairro}`} value={item.bairro} />)}</datalist></label>
      <label className="admin-field">Endereço<input autoComplete="off" maxLength={200} placeholder="Opcional" value={form.endereco} onChange={(event) => set({ endereco: event.target.value })} /></label>
    </div></fieldset>
    <fieldset><legend>Características</legend><div className="pv-fields">
      {visible.filter((field) => field !== 'idade').map((field) => number(field, field.startsWith('area') ? `${fieldNames[field]} (m²)` : undefined))}
      {number('valor_referencia', form.finalidade === 'VENDA' ? 'Valor de referência (R$)' : 'Aluguel de referência (R$/mês)')}
    </div>{form.categoria && <p className="pv-hint">{main === 'area_terreno' ? 'O cálculo usa a área do terreno em m² (1 hectare = 10.000 m²).' : 'O cálculo usa a área privativa, a mesma medida dos comparáveis.'} O valor de referência serve só para comparação; não altera o resultado.</p>}</fieldset>
    {visible.includes('idade') && <fieldset><legend>Estado do imóvel</legend><div className="pv-fields">
      {choose('acabamento', 'Padrão de acabamento', ['Simples', 'Médio', 'Alto', 'Luxo'])}
      {choose('conservacao', 'Estado de conservação', ['Novo', 'Reformado', 'Bom', 'Regular', 'Precisa de reforma'])}
      {number('idade', 'Idade (anos)')}
    </div><p className="pv-hint">Estes dados saem no relatório, mas não alteram os valores: os imóveis da base ainda não têm essas informações para comparar.</p></fieldset>}
    {error && <p className="pv-error" role="alert">{error}</p>}
    <div className="pv-actions"><button type="submit" className="button button-dark" disabled={busy}><Scale size={15} />{busy ? 'Calculando...' : 'Calcular avaliação'}</button><small>* Campos obrigatórios</small></div>
  </form>
}

/** Posição do valor de referência na faixa de valores que os comparáveis indicam para este imóvel. */
function RangeTrack({ result, reference }: { result: ValuationResult; reference?: number }) {
  const prices = result.comparaveis.map((item) => item.preco_m2 * result.area)
  const all = reference ? [...prices, reference] : prices
  const low = Math.min(...all), high = Math.max(...all)
  const at = (value: number) => `${high > low ? (value - low) / (high - low) * 100 : 50}%`
  const from = result.valor_conservador!, to = result.valor_superior!
  return <div className="pv-range" role="img" aria-label={`Faixa estimada de ${money(from)} a ${money(to)}, valor de mercado ${money(result.valor_mercado!)}${reference ? `, valor de referência ${money(reference)}` : ''}`}>
    <div className="pv-track"><span className="pv-band" style={{ left: at(Math.max(low, from)), right: `calc(100% - ${at(Math.min(high, to))})` }} />
      {result.comparaveis.map((item, index) => <i key={item.id} style={{ left: at(prices[index]) }} title={`${item.codigo}: ${perMeter(item.preco_m2)}`} />)}
      <b style={{ left: at(result.valor_mercado!) }} />{reference ? <em style={{ left: at(reference) }} /> : null}</div>
    <div className="pv-range-ends"><span>{money(low)}</span><span>{money(high)}</span></div>
    <div className="pv-legend"><span><i className="is-dot" />Comparáveis</span><span><i className="is-band" />Faixa estimada</span><span><i className="is-market" />Valor de mercado</span>{reference ? <span><i className="is-reference" />Valor de referência</span> : null}</div>
  </div>
}

const levelClass = ['is-low', 'is-mid', 'is-good']
function Reliability({ result }: { result: ValuationResult }) {
  const { qualidade: quality, quantidade } = result
  const items: Array<[string, number, string]> = [
    ['Quantidade', quality.quantidade, `${count(quantidade, 'comparável', 'comparáveis')} (o ideal são 10 ou mais)`],
    ['Proximidade', quality.proximidade, quantidade ? `${quality.mesmo_bairro ?? 0}% no mesmo bairro${result.nivel === 3 ? '; foi preciso usar regiões vizinhas' : ''}` : 'Sem comparáveis'],
    ['Semelhança', quality.semelhanca, quality.semelhanca_media == null ? 'Sem comparáveis' : `${quality.semelhanca_media}% em média, por área e cômodos informados`],
    ['Consistência dos preços', quality.consistencia, quality.dispersao == null ? 'Poucos dados para medir' : `Variação de ${quality.dispersao}% no preço por m²`],
  ]
  return <section className="admin-panel"><div className="panel-heading"><div><h2>Confiabilidade da amostra</h2><p>Classificação interna da qualidade dos dados usados</p></div><span className={`pv-quality is-${quality.classe.toLowerCase()}`}>{qualityNames[quality.classe]}</span></div>
    <ul className="pv-criteria">{items.map(([label, score, text]) => <li key={label}><span className={`pv-score ${levelClass[score]}`} aria-hidden="true"><i /><i /><i /></span><div><strong>{label}: {['fraca', 'razoável', 'boa'][score]}</strong><small>{text}</small></div></li>)}</ul>
    <p className="mi-note">Não é precisão estatística nem garantia do valor. Indica apenas se a base tem dados bons o bastante para sustentar a estimativa.</p>
  </section>
}

function ComparableModal({ item, result, readOnly, onClose }: { item: Comparable; result: ValuationResult; readOnly: boolean; onClose: () => void }) {
  const facts: Array<[string, string]> = [
    ['Localização', item.bairro === item.regiao ? item.bairro : `${item.bairro}, ${item.regiao}`], ['Proximidade', levelNames[item.nivel]],
    [result.finalidade === 'VENDA' ? 'Valor anunciado' : 'Aluguel anunciado', money(item.preco)], ['Valor por m²', perMeter(item.preco_m2)],
    [result.base_area === 'TERRENO' ? 'Área do terreno' : 'Área privativa', area(item.area)],
    ...([['Quartos', item.quartos], ['Suítes', item.quartos ? item.suites : null], ['Banheiros', item.banheiros], ['Vagas', item.vagas]] as Array<[string, number | null]>).filter(([, value]) => value).map(([label, value]): [string, string] => [label, String(value)]),
    ['Semelhança', `${item.semelhanca}%`],
  ]
  return <AdminModal title={item.titulo || item.codigo} eyebrow={`${item.codigo} · ${item.categoria}`} onClose={onClose}>
    {item.foto && <img className="pv-modal-photo" src={item.foto} alt={`Foto do imóvel ${item.codigo}`} />}
    <dl className="pv-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className="pv-hint">Dados do momento da avaliação ({dateTime(result.avaliado_em)}). O anúncio pode ter mudado depois.</p>
    <div className="pv-actions">{!readOnly && <a className="button button-dark" href={`/admin?view=editor&id=${item.id}`} target="_blank" rel="noreferrer">Abrir cadastro <ExternalLink size={14} /></a>}<a className="button button-outline" href={`/imoveis/${item.id}`} target="_blank" rel="noreferrer">Ver no site <ExternalLink size={14} /></a></div>
  </AdminModal>
}

function ValuationReport({ input, result, saved, readOnly, actions }: { input: ValuationInput; result: ValuationResult; saved: SavedValuation | null; readOnly: boolean; actions?: React.ReactNode }) {
  const [selected, setSelected] = useState<Comparable | null>(null)
  const [page, setPage] = useState(1)
  const [pdf, setPdf] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const PAGE = 10
  const enough = result.valor_mercado != null
  const monthly = result.finalidade === 'ALUGUEL' ? '/mês' : ''
  const reference = input.valor_referencia
  const gap = reference && enough ? reference - result.valor_mercado! : null
  const referenceMeter = reference ? reference / result.area : null
  const cheaper = referenceMeter ? result.comparaveis.filter((item) => item.preco_m2 < referenceMeter).length : 0
  const areaLabel = result.base_area === 'TERRENO' ? 'Área do terreno' : 'Área privativa'
  const regions = [...result.por_bairro.reduce((map, item) => map.set(item.regiao, (map.get(item.regiao) ?? 0) + item.quantidade), new Map<string, number>())].sort((left, right) => right[1] - left[1])
  const open = (item: Comparable) => setSelected(item)
  const download = async () => {
    setPdf({ busy: true, error: '' })
    try {
      const { downloadValuationPdf } = await import('../lib/valuationPdf')
      await downloadValuationPdf(input, result, saved)
      setPdf({ busy: false, error: '' })
    } catch { setPdf({ busy: false, error: 'Não foi possível gerar o PDF. Tente novamente.' }) }
  }
  const summary: Array<[string, string]> = [
    ['Tipo', result.categoria], ['Local', [result.bairro, result.regiao !== result.bairro && result.regiao].filter(Boolean).join(', ')], ['Finalidade', purposeNames[result.finalidade]],
    [areaLabel, area(result.area)], ['Comparáveis', String(result.quantidade)], ['Data', dateTime(result.avaliado_em)],
  ]
  return <div className="mi-results pv-report">
    <section className="admin-panel"><div className="panel-heading"><div><h2>Resumo da avaliação</h2><p>{saved ? `Avaliação nº ${saved.numero}, salva por ${saved.criado_por_nome} em ${dateTime(saved.criado_em)}` : 'Ainda não salva no histórico'}</p></div>
      <div className="pv-actions">{enough && <button type="button" className="button button-outline" disabled={pdf.busy} onClick={() => void download()}><Download size={15} />{pdf.busy ? 'Gerando...' : 'Baixar PDF'}</button>}{actions}</div></div>
      {pdf.error && <p className="pv-error" role="alert">{pdf.error}</p>}
      <dl className="pv-summary">{summary.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {input.codigo && <p className="mi-note">Imóvel {input.codigo}{input.endereco ? `: ${input.endereco}` : ''}</p>}
    </section>

    {!enough ? <div className="pv-alert" role="status"><Info size={17} /><div><strong>Dados insuficientes para estimar o valor</strong><p>{result.quantidade ? `A base tem só ${count(result.quantidade, 'imóvel comparável', 'imóveis comparáveis')}` : 'A base não tem imóveis comparáveis'} a este, mesmo incluindo as regiões vizinhas. São necessários pelo menos {MIN_COMPARABLES} para calcular. Nenhum valor foi estimado.</p></div></div>
      : result.qualidade.classe === 'LIMITADA' && <div className="pv-alert" role="status"><Info size={17} /><div><strong>Confiabilidade limitada</strong><p>{result.quantidade < GOOD_SAMPLE ? `A amostra tem só ${result.quantidade} comparáveis; o recomendado são ${GOOD_SAMPLE} ou mais.` : 'Os comparáveis estão distantes, são pouco parecidos ou têm preços muito variados.'} Use os valores como ponto de partida e confira os motivos em “Confiabilidade da amostra”.</p></div></div>}
    {enough && result.nivel > 1 && <div className="pv-alert" role="status"><Info size={17} /><div><strong>A amostra mistura {result.nivel === 3 ? 'regiões' : 'bairros'}</strong><p>Faltaram comparáveis suficientes no mesmo local, então a busca foi ampliada: {scopeText(result)}. Preços podem variar bastante entre esses locais.</p></div></div>}

    {enough && <div className="metric-grid mi-grid pv-values">
      <Indicator label="Valor conservador" icon={<TrendingDown />} value={money(result.valor_conservador!) + monthly} hint={`Um quarto dos comparáveis custa até ${perMeter(result.m2_q1!)}`} />
      <div className="pv-market"><Indicator label="Valor de mercado" icon={<Scale />} value={money(result.valor_mercado!) + monthly} hint={`Preço do meio da amostra: ${perMeter(result.m2_mediano!)} × ${area(result.area)}`} /></div>
      <Indicator label="Valor superior" icon={<TrendingUp />} value={money(result.valor_superior!) + monthly} hint={`Um quarto dos comparáveis custa a partir de ${perMeter(result.m2_q3!)}`} />
      <Indicator label="Preço médio por m²" icon={<Ruler />} value={perMeter(result.m2_medio!)} hint={`Pela ${areaLabel.toLowerCase()} dos comparáveis`} />
      <Indicator label="Imóveis comparáveis" icon={<Building2 />} value={String(result.quantidade)} hint={scopeText(result)} />
    </div>}

    {result.quantidade > 0 && <section className="admin-panel"><div className="panel-heading"><div><h2>Imóveis comparáveis</h2><p>Anúncios publicados da RDS Imóveis, do mais próximo e parecido ao menos. Toque em um imóvel para ver os detalhes.</p></div></div>
      <div className="table-scroll"><table className="property-table stack-on-mobile mi-table pv-comparables"><thead><tr><th>Imóvel</th><th>Bairro</th><th>{areaLabel}</th><th>Quartos</th><th>Vagas</th><th>Valor</th><th>Valor por m²</th><th>Semelhança</th></tr></thead>
        <tbody>{result.comparaveis.slice((page - 1) * PAGE, page * PAGE).map((item) => <tr key={item.id} className="pv-row" onClick={() => open(item)}>
          <td><div className="table-property is-clickable">{item.foto ? <SizedPhoto url={item.foto} sizes="72px" /> : <span className="pv-nophoto"><Building2 size={16} /></span>}<div><button type="button" className="pv-code" onClick={(event) => { event.stopPropagation(); open(item) }}>{item.codigo}</button><span>{item.categoria}</span></div></div></td>
          <td data-label="Bairro">{item.bairro}<small>{levelNames[item.nivel]}</small></td><td data-label={areaLabel}>{area(item.area)}</td><td data-label="Quartos">{item.quartos || '—'}</td><td data-label="Vagas">{item.vagas || '—'}</td>
          <td data-label="Valor">{money(item.preco)}{monthly}</td><td data-label="Valor por m²">{perMeter(item.preco_m2)}</td><td data-label="Semelhança">{item.semelhanca}%</td></tr>)}</tbody></table></div>
      {result.quantidade > PAGE && <ListPagination total={result.quantidade} page={page} pageSize={PAGE} unit="comparáveis" onPage={setPage} />}
    </section>}

    {result.quantidade > 0 && <ComparableHistory result={result} />}

    {enough && <div className="mi-charts">
      <section className="admin-panel"><div className="panel-heading"><div><h2>Posição no mercado</h2><p>Preço por m² de cada comparável aplicado à área deste imóvel</p></div></div><div className="pv-position">
        <RangeTrack result={result} reference={reference} />
        {gap != null ? <p>O valor de referência de <strong>{money(reference!)}</strong> está {gap === 0 ? 'igual ao valor de mercado estimado' : <><strong>{money(Math.abs(gap))} ({(Math.abs(gap) / result.valor_mercado! * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%) {gap > 0 ? 'acima' : 'abaixo'}</strong> do valor de mercado estimado</>}. Por m², supera {cheaper} de {result.quantidade} comparáveis.</p> : <p>Informe um valor de referência para ver a diferença em relação ao mercado.</p>}
        <dl className="pv-facts">{([['Faixa estimada', `${money(result.valor_conservador!)} a ${money(result.valor_superior!)}`], ['Preço médio dos comparáveis', money(result.preco_medio!)], ['Preço mediano', money(result.preco_mediano!)], ['Menor preço', money(result.preco_min!)], ['Maior preço', money(result.preco_max!)], ['Mediana do m²', perMeter(result.m2_mediano!)]] as Array<[string, string]>).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div></section>
      <BarChart title="Preço por m² de cada comparável" subtitle={`Anúncios de ${purposeNames[result.finalidade].toLowerCase()}, pela ${areaLabel.toLowerCase()}`} empty="" bars={[...result.comparaveis].sort((left, right) => right.preco_m2 - left.preco_m2).map((item) => ({ key: item.id, label: item.codigo, value: item.preco_m2, display: perMeter(item.preco_m2), detail: `${item.bairro} · ${money(item.preco)}`, onSelect: () => open(item) }))} />
    </div>}

    {enough && result.por_bairro.length > 1 && <section className="admin-panel"><div className="panel-heading"><div><h2>Diferenças entre bairros</h2><p>{regions.map(([name, total]) => `${name}: ${total}`).join(' · ')}</p></div></div>
      <div className="table-scroll"><table className="property-table stack-on-mobile mi-table pv-areas"><thead><tr><th>Bairro</th><th>Região</th><th>Comparáveis</th><th>Mediana do m²</th><th>Diferença para a amostra</th></tr></thead><tbody>{result.por_bairro.map((item) => {
        const known = item.quantidade >= MIN_COMPARABLES, gapMeter = (item.m2_mediano / result.m2_mediano! - 1) * 100
        return <tr key={`${item.regiao}|${item.bairro}`}><td><strong>{item.bairro}</strong></td><td data-label="Região">{item.regiao}</td><td data-label="Comparáveis">{item.quantidade}</td><td data-label="Mediana do m²">{known ? perMeter(item.m2_mediano) : <span className="mi-few">Dados insuficientes</span>}</td><td data-label="Diferença para a amostra" data-short="Diferença">{known ? `${gapMeter > 0 ? '+' : ''}${gapMeter.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : <span className="mi-few">—</span>}</td></tr>
      })}</tbody></table></div><p className="mi-note">A mediana de um bairro só aparece com pelo menos {MIN_COMPARABLES} comparáveis.</p></section>}

    <Reliability result={result} />

    <details className="admin-panel mi-method"><summary className="panel-heading"><div><h2>Detalhes técnicos</h2><p>{result.desconsiderados.length ? `${count(result.desconsiderados.length, 'imóvel desconsiderado', 'imóveis desconsiderados')}, com o motivo de cada um` : 'Critérios usados no cálculo'}</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
      <div className="mi-method-body"><ul>
        <li>Entram só anúncios publicados com a mesma finalidade, o mesmo tipo e área entre metade e o dobro da área deste imóvel.</li>
        <li>A busca começa no bairro. Com menos de {GOOD_SAMPLE} comparáveis, inclui a região administrativa e, se ainda faltar, as regiões que fazem divisa.</li>
        <li>Os três valores são o preço por m² do quarto mais barato, do meio e do quarto mais caro da amostra (quartis e mediana), multiplicados pela área. São arredondados {result.finalidade === 'VENDA' ? 'ao milhar' : 'à dezena'}.</li>
        <li>Com {GOOD_SAMPLE} comparáveis ou mais, preços por m² muito fora do padrão são retirados (regra de 1,5 vez o intervalo entre quartis) e listados abaixo.</li>
        <li>A semelhança é a média entre área, quartos, suítes, banheiros e vagas informados. Ela ordena a lista e entra na confiabilidade, mas não altera os valores.</li>
        <li>Versão dos critérios: {result.criterios_versao}.</li>
      </ul>{result.desconsiderados.length > 0 && <><h3>Desconsiderados</h3><ul>{result.desconsiderados.map((item) => <li key={item.id}><strong>{item.codigo}</strong> ({item.bairro}): {item.motivo}</li>)}</ul></>}</div></details>
    <p className="pv-disclaimer">{DISCLAIMER}</p>
    {selected && <ComparableModal item={selected} result={result} readOnly={readOnly} onClose={() => setSelected(null)} />}
  </div>
}

function History({ version, onOpen }: { version: number; onOpen: (id: string) => Promise<void> }) {
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState<{ rows: ValuationSummary[]; total: number } | null>(null)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState('')
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setError('')
      listValuations(term, page).then((next) => { if (active) setList(next) }).catch((reason: unknown) => { if (active) setError(messageOf(reason)) })
    }, term ? 300 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [term, page, version])
  const open = async (id: string) => {
    if (opening) return
    setOpening(id); setError('')
    try { await onOpen(id) } catch (reason) { setError(messageOf(reason)) } finally { setOpening('') }
  }
  return <section className="admin-panel"><div className="panel-heading"><div><h2>Avaliações salvas</h2><p>Cada registro guarda os dados e os preços do dia. Não muda quando os anúncios mudam.</p></div></div>
    <div className="pv-picker"><label className="admin-field">Buscar avaliação<span className="pv-search"><Search size={15} aria-hidden="true" /><input type="search" maxLength={80} autoComplete="off" placeholder="Código, tipo, bairro ou endereço" value={term} onChange={(event) => { setTerm(event.target.value); setPage(1) }} /></span></label></div>
    {error && <p className="pv-error" role="alert">{error}</p>}
    {!list ? !error && <p className="mi-empty" role="status"><span className="spinner" />Carregando...</p> : list.rows.length ? <>
      <div className="table-scroll"><table className="property-table stack-on-mobile mi-table"><thead><tr><th>Imóvel</th><th>Nº</th><th>Data</th><th>Valor de mercado</th><th>Comparáveis</th><th>Confiabilidade</th><th>Responsável</th></tr></thead><tbody>{list.rows.map((item) => <tr key={item.id} className="pv-row" aria-busy={opening === item.id} onClick={() => void open(item.id)}>
        <td><button type="button" className="pv-code" onClick={(event) => { event.stopPropagation(); void open(item.id) }}>{item.descricao}</button><small>{item.origem === 'EXTERNO' ? 'Imóvel externo' : 'Imóvel cadastrado'}</small></td>
        <td data-label="Nº">{item.numero}</td><td data-label="Data">{dateTime(item.criado_em)}</td><td data-label="Valor de mercado"><strong>{money(Number(item.valor_mercado))}{item.finalidade === 'ALUGUEL' && '/mês'}</strong><small>{purposeNames[item.finalidade]}</small></td><td data-label="Comparáveis">{item.quantidade_comparaveis}</td><td data-label="Confiabilidade">{qualityNames[item.qualidade]}</td><td data-label="Responsável">{item.criado_por_nome}</td></tr>)}</tbody></table></div>
      {list.total > HISTORY_PAGE && <ListPagination total={list.total} page={page} pageSize={HISTORY_PAGE} unit="avaliações" onPage={setPage} />}
    </> : <p className="mi-empty"><Info size={16} />{term ? 'Nenhuma avaliação encontrada.' : 'Nenhuma avaliação salva ainda.'}</p>}
  </section>
}

export default function PropertyValuation({ statusNames, readOnly }: { statusNames: Record<PropertyStatus, string>; readOnly: boolean }) {
  const [screen, setScreen] = useState<'nova' | 'historico'>('nova')
  const [origin, setOrigin] = useState<Origin>('CADASTRADO')
  const [linked, setLinked] = useState<Linked | null>(null)
  const [form, setForm] = useState<Form>(emptyForm)
  const [options, setOptions] = useState<ValuationOptions | null>(null)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [current, setCurrent] = useState<{ input: ValuationInput; result: ValuationResult; saved: SavedValuation | null } | null>(null)
  const [busy, setBusy] = useState<'' | 'calc' | 'save'>('')
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [opened, setOpened] = useState<SavedValuation | null>(null)
  const [version, setVersion] = useState(0)
  const top = useRef<HTMLDivElement>(null)
  const reportRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    setLoadError('')
    getValuationOptions().then((next) => { if (active) setOptions(next) }).catch((reason: unknown) => { if (active) setLoadError(messageOf(reason)) })
    return () => { active = false }
  }, [attempt])

  const stale = current != null && JSON.stringify(toInput(form, linked).input) !== JSON.stringify(current.input)
  const reset = (next: Form, property: Linked | null) => { setForm(next); setLinked(property); setCurrent(null); setError(''); setSaveError('') }
  const pick = (item: PropertyOption) => {
    const finalidade: ValuationPurpose = item.finalidade === 'ALUGUEL' ? 'ALUGUEL' : 'VENDA'
    reset({ ...emptyForm, finalidade, categoria: item.categoria, regiao: item.regiao === UNKNOWN ? '' : item.regiao, bairro: item.bairro ?? '', endereco: item.endereco ?? '',
      area_privativa: toText(item.area_privativa), area_terreno: toText(item.area_terreno), quartos: toText(item.quartos), suites: toText(item.suites), banheiros: toText(item.banheiros), vagas: toText(item.vagas),
      idade: item.ano_construcao ? toText(Math.max(0, new Date().getFullYear() - item.ano_construcao)) : '', valor_referencia: toText(finalidade === 'VENDA' ? item.preco_venda : item.preco_aluguel) }, item)
  }
  const calculate = async () => {
    const { input, error: invalid } = toInput(form, linked)
    setError(invalid); setSaveError('')
    if (invalid || busy) return
    setBusy('calc')
    try {
      const result = await evaluateProperty(input)
      setCurrent({ input, result, saved: null })
      requestAnimationFrame(() => reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (reason) { setError(messageOf(reason)) } finally { setBusy('') }
  }
  const save = async () => {
    if (!current || busy) return
    setBusy('save'); setSaveError('')
    try {
      // O banco refaz o cálculo ao salvar: a tela passa a mostrar exatamente o que ficou gravado.
      const saved = await saveValuation(current.input)
      setCurrent({ input: saved.dados, result: saved.resultado, saved }); setVersion((value) => value + 1)
    } catch (reason) { setSaveError(messageOf(reason)) } finally { setBusy('') }
  }
  const openSaved = async (id: string) => { setOpened(await getValuation(id)); top.current?.scrollIntoView({ block: 'start' }) }
  const repeat = (saved: SavedValuation) => {
    const { dados } = saved
    const next = { ...emptyForm, finalidade: dados.finalidade }
    for (const field of numberFields) next[field] = toText(dados[field])
    for (const field of ['categoria', 'regiao', 'bairro', 'endereco', 'acabamento', 'conservacao'] as const) next[field] = dados[field] ?? ''
    // Imóvel excluído depois da avaliação: segue como externo, com os mesmos dados.
    const property = saved.imovel_id ? { id: saved.imovel_id, codigo: saved.imovel_codigo ?? '', titulo: '', foto: dados.foto ?? null } : null
    setOrigin(property ? 'CADASTRADO' : 'EXTERNO'); reset(next, property); setOpened(null); setScreen('nova'); top.current?.scrollIntoView({ block: 'start' })
  }

  return <section className="market-intelligence property-valuation" ref={top}>
    <div className="admin-page-heading"><div><span className="eyebrow gold">ESTIMATIVA DE VALOR</span><h1>Avaliação Mercadológica</h1><p>Estimativa a partir dos preços anunciados de imóveis parecidos da carteira RDS. Não é garantia de valor de venda.</p></div></div>
    <div className="admin-panel pv-modes"><div className="mi-options">
      <Segmented label="Mostrar" value={screen} options={[['nova', 'Nova avaliação'], ['historico', 'Histórico']]} onChange={(next) => { setScreen(next); setOpened(null) }} />
      {screen === 'nova' && <Segmented label="Imóvel" value={origin} options={[['CADASTRADO', 'Cadastrado'], ['EXTERNO', 'Externo']]} onChange={(next) => { if (next !== origin) { setOrigin(next); reset(emptyForm, null) } }} />}
    </div></div>

    {screen === 'historico' ? <>
      {/* A lista continua montada para voltar na mesma busca e página. */}
      <div hidden={Boolean(opened)}><History version={version} onOpen={openSaved} /></div>
      {opened && <><button type="button" className="button button-outline pv-back" onClick={() => setOpened(null)}><ArrowLeft size={15} /> Voltar ao histórico</button>
        <ValuationReport key={opened.id} input={opened.dados} result={opened.resultado} saved={opened} readOnly={readOnly} actions={<button type="button" className="button button-dark" onClick={() => repeat(opened)}><RotateCcw size={15} /> Avaliar de novo</button>} /></>}
    </> : loadError ? <div className="admin-panel mi-state" role="alert"><Info size={20} /><strong>Não foi possível abrir a avaliação</strong><p>{loadError}</p><button type="button" className="button button-dark" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</button></div>
      : !options ? <div className="admin-panel mi-state" role="status"><span className="spinner" /><p>Carregando...</p></div> : <>
        <section className="admin-panel pv-subject"><div className="panel-heading"><div><h2>{origin === 'CADASTRADO' ? 'Imóvel cadastrado' : 'Imóvel externo'}</h2><p>{origin === 'CADASTRADO' ? (linked ? 'Confira os dados. Mudanças aqui não alteram o cadastro.' : 'Encontre o imóvel para preencher os dados.') : 'Preencha o que souber. O essencial é tipo, região e área.'}</p></div></div>
          {origin === 'CADASTRADO' && !linked && <PropertyPicker statusNames={statusNames} onPick={pick} />}
          {linked && <div className="pv-linked">{linked.foto ? <SizedPhoto url={linked.foto} sizes="72px" /> : <span className="pv-nophoto"><Building2 size={20} /></span>}<div><strong>{linked.codigo}</strong><small>{[linked.titulo, linked.status && (statusNames[linked.status] ?? linked.status)].filter(Boolean).join(' · ')}</small></div><button type="button" className="button button-outline" onClick={() => reset(emptyForm, null)}>Trocar</button></div>}
          {(origin === 'EXTERNO' || linked) && <ValuationForm form={form} linked={linked} options={options} busy={busy === 'calc'} error={error} set={(patch) => setForm((previous) => ({ ...previous, ...patch }))} onSubmit={() => void calculate()} />}
        </section>
        <div ref={reportRef} className="pv-anchor">{current && <>
          {stale && <div className="pv-alert" role="status"><Info size={17} /><div><strong>Os dados acima mudaram</strong><p>O resultado abaixo é dos dados anteriores. Calcule de novo para atualizar.</p></div></div>}
          {saveError && <div className="admin-alert error-alert" role="alert">{saveError}</div>}
          <ValuationReport key={current.result.avaliado_em} input={current.input} result={current.result} saved={current.saved} readOnly={readOnly} actions={current.saved ? <span className="pv-saved"><Check size={14} /> Salva</span> : !readOnly && current.result.valor_mercado != null && <button type="button" className="button button-dark" disabled={Boolean(busy) || stale} onClick={() => void save()}><Save size={15} />{busy === 'save' ? 'Salvando...' : 'Salvar avaliação'}</button>} />
        </>}</div>
      </>}
  </section>
}
