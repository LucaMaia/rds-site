// Histórico de preço anunciado de um imóvel e, na avaliação, dos comparáveis.
import { useEffect, useState } from 'react'
import { Info } from 'lucide-react'
import { getPriceHistory } from '../lib/marketHistory'
import type { PriceHistory } from '../lib/marketHistory'
import type { PriceKind } from '../lib/marketIntelligence'
import type { ValuationResult } from '../lib/propertyValuation'
import { money } from './MarketIntelligence'

export const percentText = (value: number) => `${value > 0 ? '+' : ''}${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
const changeOf = (from: number, to: number) => (to / from - 1) * 100
const when = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const originNames: Record<string, string> = { INICIAL: 'Início do acompanhamento', PAINEL: 'Painel', SISTEMA: 'Integração', CAPTURA: 'Conferência diária' }

export function PropertyPriceHistory({ id, kind }: { id: string; kind: PriceKind }) {
  const [data, setData] = useState<PriceHistory | null | undefined>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setData(undefined); setError('')
    getPriceHistory([id], kind).then((rows) => { if (active) setData(rows[0] ?? null) }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar.') })
    return () => { active = false }
  }, [id, kind])
  if (error) return <p className="pv-error" role="alert">{error}</p>
  if (data === undefined) return <p className="mi-empty" role="status"><span className="spinner" />Carregando...</p>
  if (!data) return <p className="mi-empty"><Info size={16} />Este imóvel ainda não teve preço de {kind === 'VENDA' ? 'venda' : 'aluguel'} publicado desde o início do acompanhamento.</p>
  const records = data.registros, first = records[0], last = records[records.length - 1]
  return <>
    <dl className="pv-summary mh-summary">
      <div><dt>Preço inicial registrado</dt><dd>{money(first.preco)}</dd></div><div><dt>Preço atual</dt><dd>{money(last.preco)}</dd></div>
      <div><dt>Alterações</dt><dd>{records.length - 1}</dd></div><div><dt>Variação acumulada</dt><dd>{records.length > 1 ? percentText(changeOf(first.preco, last.preco)) : 'Sem alteração'}</dd></div>
    </dl>
    <div className="table-scroll"><table className="property-table stack-on-mobile mi-table"><thead><tr><th>Data</th><th>Preço anunciado</th><th>Variação</th><th>Origem</th></tr></thead><tbody>{[...records].reverse().map((item) => <tr key={item.em}>
      <td>{when(item.em)}</td><td data-label="Preço anunciado"><strong>{money(item.preco)}</strong></td><td data-label="Variação">{item.anterior == null ? '—' : percentText(changeOf(item.anterior, item.preco))}</td><td data-label="Origem">{originNames[item.origem] ?? item.origem}{item.usuario && item.origem === 'PAINEL' && <small>{item.usuario}</small>}</td></tr>)}</tbody></table></div>
    <p className="mi-note">O acompanhamento começou em {when(first.em)}. Preços anteriores não foram registrados.</p>
  </>
}

const MIN_DAYS = 30, MIN_TRACKED = 3
/** Contexto da avaliação: só aparece com 3 comparáveis acompanhados há 30 dias ou mais. Não altera nenhum valor calculado. */
export function ComparableHistory({ result }: { result: ValuationResult }) {
  const [rows, setRows] = useState<PriceHistory[]>([])
  const ids = result.comparaveis.map((item) => item.id).join(',')
  useEffect(() => {
    let active = true
    // Informação complementar: se falhar, a avaliação segue igual.
    getPriceHistory(ids.split(','), result.finalidade).then((next) => { if (active) setRows(next) }).catch(() => undefined)
    return () => { active = false }
  }, [ids, result.finalidade])
  const tracked = rows.filter((item) => Date.now() - Date.parse(item.registros[0].em) >= MIN_DAYS * 86_400_000)
  if (tracked.length < MIN_TRACKED) return null
  const changes = tracked.map((item) => ({ item, first: item.registros[0], last: item.registros[item.registros.length - 1] }))
  const moved = changes.filter(({ first, last }) => first.preco !== last.preco)
  const down = moved.filter(({ first, last }) => last.preco < first.preco).length
  return <section className="admin-panel"><div className="panel-heading"><div><h2>Preços dos comparáveis ao longo do tempo</h2><p>Informação complementar, com dados de hoje. Não altera os valores da avaliação.</p></div></div>
    <p className="mi-empty"><Info size={16} />{moved.length ? `De ${tracked.length} comparáveis acompanhados há ${MIN_DAYS} dias ou mais, ${down} ${down === 1 ? 'reduziu' : 'reduziram'} e ${moved.length - down} ${moved.length - down === 1 ? 'aumentou' : 'aumentaram'} o preço.` : `Nenhum dos ${tracked.length} comparáveis acompanhados há ${MIN_DAYS} dias ou mais mudou de preço.`}</p>
    {moved.length > 0 && <div className="table-scroll"><table className="property-table stack-on-mobile mi-table"><thead><tr><th>Imóvel</th><th>Primeiro preço</th><th>Preço atual</th><th>Variação</th></tr></thead><tbody>{moved.map(({ item, first, last }) => <tr key={item.imovel_id}><td><strong>{item.codigo}</strong></td><td data-label="Primeiro preço">{money(first.preco)}<small>{when(first.em)}</small></td><td data-label="Preço atual">{money(last.preco)}<small>{when(last.em)}</small></td><td data-label="Variação">{percentText(changeOf(first.preco, last.preco))}</td></tr>)}</tbody></table></div>}
  </section>
}
