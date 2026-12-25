// Métricas / Site: quantas pessoas entram no site, por onde chegam, o que olham e o caminho de cada visita.
// Dados de public.eventos_site, lidos pela função metricas_site (supabase/migrations/20261225120000_metricas_site.sql).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, Clock, Eye, Globe, Home, MessageCircle, MousePointerClick, RefreshCw, Smartphone, UserPlus, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Property } from '../types'
import { Kpi, formatNumber } from './MetricsShared'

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

const PERIODS: Array<[string, string]> = [['hoje', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias'], ['365', 'Último ano']]
const pageNames: Record<string, string> = { inicio: 'Página inicial', resultados: 'Busca de imóveis', imovel: 'Página de imóvel', privacidade: 'Privacidade', acompanhamento: 'Acompanhamento do proprietário', outra: 'Outra página' }
const originNames: Record<string, string> = { direto: 'Direto (digitou ou favorito)', google: 'Google', bing: 'Bing', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', youtube: 'YouTube', 'outro-site': 'Outro site' }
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
  return minutes < 60 ? `${minutes} min ${Math.round(seconds % 60)} s` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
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
  const max = Math.max(1, ...rows.map(([, value]) => value))
  const total = rows.reduce((sum, [, value]) => sum + value, 0)
  if (!rows.length) return <p className="muted-empty">{empty}</p>
  return <div className="status-chart sm-bars">{rows.map(([key, value]) => <div className="status-bar-row" key={key}>
    <span title={names?.[key] ?? key}>{names?.[key] ?? key}</span>
    <div className="bar-track"><div className="bar-fill" style={{ width: `${value / max * 100}%` }} /></div>
    <strong>{formatNumber(value)}<small> · {Math.round(value / Math.max(1, total) * 100)}%</small></strong>
  </div>)}</div>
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
  const propertyName = (id: string | null) => {
    const property = id ? byId.get(id) : undefined
    return property ? `${property.code} · ${property.title}` : 'Imóvel removido'
  }
  const pageLabel = (page: SiteVisitPage) => page.pagina === 'imovel' ? propertyName(page.imovel_id) : pageNames[page.pagina] ?? page.caminho

  return <section className="sm">
    <div className="admin-page-heading"><div><span className="eyebrow gold">MÉTRICAS</span><h1>Site</h1><p>Quantas pessoas entram no site, por onde chegam, o que olham e o caminho de cada visita.</p></div></div>

    <div className="admin-panel sm-toolbar">
      <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Período">{PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <label className="sm-team"><input type="checkbox" checked={withTeam} onChange={(event) => setWithTeam(event.target.checked)} /> Contar a equipe logada</label>
      <span className="sm-updated">{updatedAt ? <>Atualizado às <strong>{updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong> · atualiza sozinho a cada minuto</> : 'Carregando…'}</span>
      <button type="button" className="button button-outline" disabled={loading} onClick={() => void load()}><RefreshCw size={14} className={loading ? 'ytm-spin' : ''} /> Atualizar</button>
    </div>

    {error && <div className="admin-alert error-alert">{error}</div>}
    {loading && !data && <div className="admin-loading-inline"><span className="spinner" />Carregando as métricas do site...</div>}

    {data && totals && <>
      <div className="sm-live"><span className={data.agora ? 'sm-dot is-on' : 'sm-dot'} aria-hidden="true" /><strong>{formatNumber(data.agora)}</strong> {data.agora === 1 ? 'pessoa no site agora' : 'pessoas no site agora'}<small>ativas nos últimos 5 minutos</small></div>

      <div className="metric-grid sm-kpis">
        <Kpi label="Pessoas" value={formatNumber(totals.visitantes)} icon={<Users />} hint="Navegadores diferentes no período" />
        <Kpi label="Visitas" value={formatNumber(totals.sessoes)} icon={<Activity />} hint={totals.equipe ? `${totals.equipe} da equipe logada` : 'Nova visita após 30 min parado'} />
        <Kpi label="Páginas vistas" value={formatNumber(totals.acessos)} icon={<Eye />} hint={totals.paginas_por_sessao != null ? `${totals.paginas_por_sessao.toLocaleString('pt-BR')} por visita` : undefined} />
        <Kpi label="Pessoas novas" value={formatNumber(totals.novos)} icon={<UserPlus />} hint={totals.visitantes ? `${formatNumber(Math.max(0, totals.visitantes - totals.novos))} já tinham vindo antes` : undefined} />
        <Kpi label="Tempo médio" value={duration(totals.duracao_media)} icon={<Clock />} hint={totals.saida_rapida != null ? `${totals.saida_rapida}% viram só uma página` : 'Das visitas com mais de uma página'} />
      </div>

      <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2>{period === 'hoje' ? 'Visitas por hora' : 'Pessoas por dia'}</h2><p>{period === 'hoje' ? 'Hora em que cada visita começou' : 'Pessoas diferentes em cada dia (passe o dedo ou o mouse para ver os números)'}</p></div></div>
        {totals.acessos ? <Timeline data={data} period={period} /> : <p className="muted-empty">Nenhum acesso no período. Os acessos começam a ser contados a partir da ativação desta tela.</p>}
      </div>

      <div className="sm-columns">
        <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2><Globe size={16} /> Por onde chegaram</h2><p>Origem de cada visita</p></div></div>
          <Bars rows={data.origens.map((row) => [row.origem, row.sessoes])} names={originNames} empty="Sem visitas no período." /></div>
        <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2><Smartphone size={16} /> Aparelho</h2><p>Em que aparelho as visitas aconteceram</p></div></div>
          <Bars rows={data.dispositivos.map((row) => [row.dispositivo, row.sessoes])} names={deviceNames} empty="Sem visitas no período." /></div>
        <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2><Home size={16} /> Páginas mais vistas</h2><p>Páginas vistas de cada tipo</p></div></div>
          <Bars rows={data.paginas.map((row) => [row.pagina, row.acessos])} names={pageNames} empty="Sem acessos no período." /></div>
        <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2><ArrowRight size={16} /> Primeira página</h2><p>Por onde as visitas entraram no site</p></div></div>
          <Bars rows={data.entradas.map((row) => [row.pagina, row.sessoes])} names={pageNames} empty="Sem visitas no período." /></div>
      </div>

      <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2>Imóveis mais vistos</h2><p>Os 10 imóveis com mais pessoas no período, com os contatos que cada um gerou</p></div></div>
        {data.imoveis.length ? <div className="sm-properties">{data.imoveis.map((row, index) => {
          const property = byId.get(row.imovel_id)
          const leads = row.whatsapp + row.formulario
          const photo = property?.property_images?.[0]?.url
          return <div key={row.imovel_id} className="sm-property">
            <span className="sm-rank">{index + 1}º</span>
            <span className="sm-thumb">{photo ? <img src={photo} alt="" loading="lazy" /> : <Home size={16} />}</span>
            <span className="sm-property-main"><strong>{property?.title ?? 'Imóvel removido'}</strong><small>{property ? `${property.code} · ${[property.neighborhood, property.city].filter(Boolean).join(', ')}` : 'Não está mais na carteira'}</small></span>
            <span className="sm-property-stats">
              <span title="Pessoas que abriram a página"><Users size={13} /> {formatNumber(row.visitantes)}</span>
              <span title="Páginas vistas"><Eye size={13} /> {formatNumber(row.acessos)}</span>
              <span title="Cliques no WhatsApp"><MessageCircle size={13} /> {formatNumber(row.whatsapp)}</span>
              <span title="Contatos pelo formulário"><MousePointerClick size={13} /> {formatNumber(row.formulario)}</span>
              <span className="sm-rate" title="Contatos para cada 100 pessoas que viram o imóvel">{row.visitantes ? `${Math.round(leads / row.visitantes * 100)}% contato` : '—'}</span>
            </span>
          </div>
        })}</div> : <p className="muted-empty">Nenhuma página de imóvel aberta no período.</p>}
      </div>

      <div className="admin-panel sm-panel"><div className="panel-heading"><div><h2>Caminho das últimas visitas</h2><p>As 30 visitas mais recentes do período, página por página</p></div></div>
        {data.ultimas_visitas.length ? <ul className="sm-visits">{data.ultimas_visitas.map((visit) => <li key={visit.sessao} className="sm-visit">
          <div className="sm-visit-head">
            <strong>{sinceLabel(visit.fim)}</strong>
            <span>{originNames[visit.origem ?? 'direto'] ?? visit.origem}</span>
            <span>{deviceNames[visit.dispositivo ?? 'desconhecido']}</span>
            <span>{visit.paginas.length} {visit.paginas.length === 1 ? 'página' : 'páginas'}{visit.paginas.length > 1 ? ` · ${duration((new Date(visit.fim).getTime() - new Date(visit.inicio).getTime()) / 1000)}` : ''}</span>
            {visit.novo && <span className="sm-tag is-new">Primeira vez</span>}
            {visit.equipe && <span className="sm-tag">Equipe</span>}
          </div>
          <ol className="sm-path">{visit.paginas.map((page, index) => <li key={index} title={time(page.em)}><span>{time(page.em)}</span>{pageLabel(page)}</li>)}</ol>
        </li>)}</ul> : <p className="muted-empty">Nenhuma visita no período.</p>}
      </div>

      <p className="integration-notice ytm-notice">Conta toda pessoa que abre o site (visitantes, corretores e a equipe logada, marcada como “Equipe”), menos robôs de busca e quem ativou “Não rastrear” no navegador. Não guarda nome, IP nem dados pessoais: cada navegador recebe um código aleatório. Abas anônimas e navegadores diferentes contam como pessoas diferentes. O painel administrativo não entra na contagem.</p>
    </>}
  </section>
}
