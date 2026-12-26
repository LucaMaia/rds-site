// Métricas / Site: quantas pessoas entram no site, por onde chegam, o que olham e o caminho de cada visita.
// Dados de public.eventos_site, lidos pela função metricas_site (supabase/migrations/20261225120000_metricas_site.sql).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Globe, Home, Mail, MessageCircle, Monitor, RefreshCw, Route, Smartphone, Tablet, Trophy, UserPlus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Property } from '../types'
import { formatNumber } from './MetricsShared'

interface SiteVisitPage { pagina: string; caminho: string; imovel_id: string | null; em: string }
interface SiteVisit { sessao: string; inicio: string; fim: string; origem: string | null; dispositivo: string | null; equipe: boolean; novo: boolean; paginas: SiteVisitPage[] }
interface SiteMetricsData {
  agora: number
  totais: { acessos: number; visitantes: number; sessoes: number; novos: number; equipe: number; paginas_por_sessao: number | null; duracao_media: number | null; saida_rapida: number | null }
  por_dia: Array<{ dia: string; visitantes: number; acessos: number }>
  por_hora: Array<{ hora: number; sessoes: number }>
  origens: Array<{ origem: string; sessoes: number }>
  dispositivos: Array<{ dispositivo: string; sessoes: number }>
  paginas: Array<{ pagina: string; acessos: number; visitantes: number }>
  entradas: Array<{ pagina: string; sessoes: number }>
  imoveis: Array<{ imovel_id: string; acessos: number; visitantes: number; whatsapp: number; formulario: number }>
  ultimas_visitas: SiteVisit[]
}

const PERIODS: Array<[string, string]> = [['hoje', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['365', '1 ano']]
const pageNames: Record<string, string> = { inicio: 'Página inicial', resultados: 'Busca de imóveis', imovel: 'Página de imóvel', privacidade: 'Privacidade', acompanhamento: 'Acompanhamento do proprietário', outra: 'Outra página' }
const originNames: Record<string, string> = { direto: 'Direto (digitou ou favorito)', google: 'Google', bing: 'Bing', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', youtube: 'YouTube', olx: 'OLX', zap: 'ZAP Imóveis', vivareal: 'Viva Real', wimoveis: 'Wimóveis', dfimoveis: 'DF Imóveis', 'outro-site': 'Outro site' }
const deviceNames: Record<string, string> = { celular: 'Celular', computador: 'Computador', tablet: 'Tablet', desconhecido: 'Não identificado' }
const REFRESH_SECONDS = 60

function periodRange(period: string): { start: Date; end: Date; days: number } {
  const end = new Date(Date.now() + 60_000)
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  if (period !== 'hoje') start.setDate(start.getDate() - Number(period) + 1)
  return { start, end, days: period === 'hoje' ? 1 : Number(period) }
}

const duration = (seconds: number | null | undefined) => {
  if (seconds == null) return '—'
  if (seconds < 60) return `${Math.round(seconds)} s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
const time = (value: string) => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dayLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const sinceLabel = (value: string) => {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const date = new Date(value)
  const today = new Date().toDateString() === date.toDateString()
  return today ? `hoje, ${time(value)}` : date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function Bars({ rows, names, empty }: { rows: Array<[string, number]>; names?: Record<string, string>; empty: string }) {
  const total = rows.reduce((sum, [, value]) => sum + value, 0)
  if (!rows.length) return <p className="muted-empty">{empty}</p>
  return <ul className="sm-bars">{rows.map(([key, value]) => {
    const share = Math.round(value / Math.max(1, total) * 100)
    return <li key={key}>
      <div className="sm-bar-line"><span>{names?.[key] ?? key}</span><strong>{formatNumber(value)} <small>{share}%</small></strong></div>
      <div className="sm-bar-track"><span style={{ width: `${Math.max(2, share)}%` }} /></div>
    </li>
  })}</ul>
}

/** Colunas por dia (ou por hora, no período "Hoje"). */
function Timeline({ data, period }: { data: SiteMetricsData; period: string }) {
  const { start, days } = periodRange(period)
  const columns: Array<{ key: string; label: string; value: number; hint: string }> = []
  if (period === 'hoje') {
    const byHour = new Map(data.por_hora.map((row) => [row.hora, row.sessoes]))
    const lastHour = new Date().getHours()
    for (let hour = 0; hour <= lastHour; hour++) columns.push({ key: String(hour), label: `${hour}h`, value: byHour.get(hour) ?? 0, hint: `${byHour.get(hour) ?? 0} visitas às ${hour}h` })
  } else {
    const byDay = new Map(data.por_dia.map((row) => [row.dia, row]))
    for (let index = 0; index < days; index++) {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      const row = byDay.get(key)
      columns.push({ key, label: dayLabel(key), value: row?.visitantes ?? 0, hint: `${dayLabel(key)}: ${row?.visitantes ?? 0} pessoas, ${row?.acessos ?? 0} páginas vistas` })
    }
  }
  // Período longo: agrupa por semana para as colunas continuarem legíveis.
  const grouped = columns.length > 45 ? columns.reduce<typeof columns>((all, column, index) => {
    if (index % 7 === 0) all.push({ ...column, hint: `Semana de ${column.label}` })
    else all[all.length - 1].value += column.value
    return all
  }, []) : columns
  if (columns.length > 45) grouped.forEach((column) => { column.hint = `${column.hint}: ${column.value} pessoas (soma da semana)` })
  const max = Math.max(1, ...grouped.map((column) => column.value))
  const labelEvery = Math.ceil(grouped.length / 10)
  return <div className="sm-timeline" role="img" aria-label={period === 'hoje' ? 'Visitas por hora hoje' : 'Pessoas por dia no período'}>
    {grouped.map((column, index) => <div key={column.key} className="sm-col" title={column.hint}>
      <span className="sm-col-value">{column.value || ''}</span>
      <span className="sm-col-bar" style={{ height: `${Math.max(column.value ? 4 : 1, column.value / max * 100)}%` }} />
      <span className="sm-col-label">{index % labelEvery === 0 ? column.label : ''}</span>
    </div>)}
  </div>
}

export function SiteMetrics({ properties }: { properties: Property[] }) {
  const [period, setPeriod] = useState('7')
  const [withTeam, setWithTeam] = useState(true)
  const [data, setData] = useState<SiteMetricsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [visitsShown, setVisitsShown] = useState(10)
  const byId = useMemo(() => new Map(properties.map((property) => [property.id, property])), [properties])

  const load = useCallback(async (quiet = false) => {
    if (!supabase) { setError('O Supabase não está configurado.'); setLoading(false); return }
    if (!quiet) setLoading(true)
    const { start, end } = periodRange(period)
    const { data: result, error: rpcError } = await supabase.rpc('metricas_site', { p_inicio: start.toISOString(), p_fim: end.toISOString(), p_equipe: withTeam })
    if (rpcError) setError(/metricas_site|schema cache|does not exist/i.test(rpcError.message) ? 'As métricas do site ainda não foram ativadas no banco de dados.' : `Não foi possível carregar as métricas do site: ${rpcError.message}`)
    else { setError(''); setData(result as SiteMetricsData); setUpdatedAt(new Date()) }
    setLoading(false)
  }, [period, withTeam])

  // Atualiza sozinho a cada minuto enquanto a tela estiver aberta e visível.
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(true) }, REFRESH_SECONDS * 1000)
    const onVisible = () => { if (document.visibilityState === 'visible') void load(true) }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
  }, [load])

  const totals = data?.totais

  return <section className="sm">
    <div className="admin-page-heading sm-heading"><div><span className="eyebrow gold">MÉTRICAS</span><h1>Site</h1><p>Quantas pessoas entram no site, por onde chegam e o que olham.</p></div></div>

    <div className="sm-toolbar">
      <div className="sm-periods" role="radiogroup" aria-label="Período">{PERIODS.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={period === value} className={period === value ? 'is-active' : ''} onClick={() => { setPeriod(value); setVisitsShown(10) }}>{label}</button>)}</div>
      <div className="sm-toolbar-side">
        <label className="sm-switch"><input type="checkbox" checked={withTeam} onChange={(event) => setWithTeam(event.target.checked)} /><span aria-hidden="true" />Contar a equipe</label>
        <button type="button" className="sm-refresh" disabled={loading} onClick={() => void load()} aria-label="Atualizar agora" title={updatedAt ? `Atualizado às ${updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · atualiza sozinho a cada minuto` : 'Atualizar'}><RefreshCw size={15} className={loading ? 'ytm-spin' : ''} /></button>
      </div>
    </div>

    {error && <div className="admin-alert error-alert">{error}</div>}
    {loading && !data && <div className="admin-loading-inline"><span className="spinner" />Carregando as métricas do site...</div>}

    {data && totals && <>
      <div className="sm-summary">
        <div className="sm-stat sm-stat-live">
          <span className="sm-stat-label"><span className={data.agora ? 'sm-dot is-on' : 'sm-dot'} aria-hidden="true" /> No site agora</span>
          <strong>{formatNumber(data.agora)}</strong>
          <small>{data.agora === 1 ? 'pessoa ativa' : 'pessoas ativas'} nos últimos 5 minutos</small>
        </div>
        <div className="sm-stat">
          <span className="sm-stat-label"><Activity size={15} /> Visitas</span>
          <strong>{formatNumber(totals.sessoes)}</strong>
          <small>{formatNumber(totals.visitantes)} {totals.visitantes === 1 ? 'pessoa' : 'pessoas'}{totals.equipe ? ` · ${totals.equipe} da equipe` : ''}</small>
        </div>
        <div className="sm-stat">
          <span className="sm-stat-label"><UserPlus size={15} /> Pessoas novas</span>
          <strong>{formatNumber(totals.novos)}</strong>
          <small>{totals.visitantes ? `${formatNumber(Math.max(0, totals.visitantes - totals.novos))} já tinham vindo antes` : 'Primeira vez no site'}</small>
        </div>
      </div>

      <div className="admin-panel sm-panel"><div className="sm-panel-head"><h2>{period === 'hoje' ? 'Visitas por hora' : 'Pessoas por dia'}</h2><span>{period === 'hoje' ? 'Hora em que cada visita começou' : 'Pessoas diferentes em cada dia'}</span></div>
        {totals.acessos ? <Timeline data={data} period={period} /> : <p className="muted-empty">Nenhum acesso no período.</p>}
      </div>

      <div className="sm-columns">
        <div className="admin-panel sm-panel"><div className="sm-panel-head"><h2><Globe size={16} /> Por onde chegaram</h2><span>Origem de cada visita</span></div>
          <Bars rows={data.origens.map((row) => [row.origem, row.sessoes])} names={originNames} empty="Sem visitas no período." /></div>
        <div className="admin-panel sm-panel"><div className="sm-panel-head"><h2><Smartphone size={16} /> Aparelho</h2><span>Onde as visitas aconteceram</span></div>
          <Bars rows={data.dispositivos.map((row) => [row.dispositivo, row.sessoes])} names={deviceNames} empty="Sem visitas no período." /></div>
      </div>

      <div className="admin-panel sm-panel"><div className="sm-panel-head"><h2><Trophy size={16} /> Imóveis mais vistos</h2><span>Pessoas que abriram cada imóvel e os contatos gerados</span></div>
        {data.imoveis.length ? <ol className="sm-ranking">{data.imoveis.map((row, index) => {
          const property = byId.get(row.imovel_id)
          const photo = property?.property_images?.[0]?.url
          const topVisitors = Math.max(1, data.imoveis[0].visitantes)
          return <li key={row.imovel_id} className="sm-rank-item">
            <span className={`sm-rank-pos${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
            <span className="sm-rank-photo">{photo ? <img src={photo} alt="" loading="lazy" /> : <Home size={18} />}</span>
            <div className="sm-rank-body">
              <strong>{property?.title ?? 'Imóvel removido'}</strong>
              <small>{property ? [property.code, [property.neighborhood, property.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : 'Não está mais na carteira'}</small>
              <div className="sm-rank-bar"><span style={{ width: `${row.visitantes / topVisitors * 100}%` }} /></div>
            </div>
            <div className="sm-rank-stats">
              <span className="sm-rank-main"><strong>{formatNumber(row.visitantes)}</strong> {row.visitantes === 1 ? 'pessoa' : 'pessoas'}</span>
              <span className="sm-rank-leads">
                <span title="Cliques no WhatsApp"><MessageCircle size={13} /> {formatNumber(row.whatsapp)}</span>
                <span title="Contatos pelo formulário"><Mail size={13} /> {formatNumber(row.formulario)}</span>
              </span>
            </div>
          </li>
        })}</ol> : <p className="muted-empty">Nenhuma página de imóvel aberta no período.</p>}
      </div>

      <div className="admin-panel sm-panel"><div className="sm-panel-head"><h2><Route size={16} /> Caminho das últimas visitas</h2><span>Página por página, das mais recentes para as mais antigas</span></div>
        {data.ultimas_visitas.length ? <>
          <ul className="sm-visits">{data.ultimas_visitas.slice(0, visitsShown).map((visit) => {
            const DeviceIcon = visit.dispositivo === 'computador' ? Monitor : visit.dispositivo === 'tablet' ? Tablet : Smartphone
            return <li key={visit.sessao} className="sm-visit">
              <div className="sm-visit-head">
                <span className="sm-visit-icon"><DeviceIcon size={16} /></span>
                <div className="sm-visit-title">
                  <strong>{sinceLabel(visit.fim)}</strong>
                  <small>{originNames[visit.origem ?? 'direto'] ?? visit.origem} · {visit.paginas.length} {visit.paginas.length === 1 ? 'página' : 'páginas'}{visit.paginas.length > 1 ? ` em ${duration((new Date(visit.fim).getTime() - new Date(visit.inicio).getTime()) / 1000)}` : ''}</small>
                </div>
                <span className="sm-visit-tags">
                  {visit.novo && <span className="sm-tag is-new">Primeira vez</span>}
                  {visit.equipe && <span className="sm-tag">Equipe</span>}
                </span>
              </div>
              <ol className="sm-steps">{visit.paginas.map((page, index) => {
                const property = page.imovel_id ? byId.get(page.imovel_id) : undefined
                return <li key={index} className={page.pagina === 'imovel' ? 'is-property' : ''}>
                  <time>{time(page.em)}</time>
                  <span className="sm-step-text">{page.pagina === 'imovel' ? <><Home size={13} /> {property ? <>{property.title}<small>{property.code}</small></> : 'Imóvel removido'}</> : pageNames[page.pagina] ?? page.caminho}</span>
                </li>
              })}</ol>
            </li>
          })}</ul>
          {data.ultimas_visitas.length > visitsShown && <button type="button" className="button button-outline sm-more" onClick={() => setVisitsShown((count) => count + 10)}>Ver mais visitas</button>}
        </> : <p className="muted-empty">Nenhuma visita no período.</p>}
      </div>

      <p className="integration-notice ytm-notice">Conta toda pessoa que abre o site (visitantes, corretores e a equipe logada, marcada como “Equipe”), menos robôs de busca e quem ativou “Não rastrear” no navegador. Não guarda nome, IP nem dados pessoais: cada navegador recebe um código aleatório. Abas anônimas e navegadores diferentes contam como pessoas diferentes. O painel administrativo não entra na contagem.</p>
    </>}
  </section>
}
