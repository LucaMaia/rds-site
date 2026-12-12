// Métricas do YouTube: desempenho dos vídeos ligados aos imóveis e interessados reais de cada imóvel.
// Os números vêm do banco (atualizado a cada 6 horas e pelo botão "Atualizar agora"); nada é estimado.
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Eye, MessageCircle, MessageSquare, RefreshCw, Search, ThumbsDown, ThumbsUp, Trophy, Users, Youtube } from 'lucide-react'
import type { Property } from '../types'
import { getLeadEvents, getYouTubeMetrics, syncYouTubeMetrics, youtubeVideoId, type LeadEvent, type YouTubeVideoMetrics } from '../lib/youtubeMetrics'

interface Row { key: string; property: Property; metrics: YouTubeVideoMetrics | null; videoId: string; leads: LeadEvent[] }

const number = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('pt-BR')
const engagement = (row: Row) => row.metrics?.view_count ? (((row.metrics.like_count ?? 0) + (row.metrics.comment_count ?? 0)) / row.metrics.view_count) * 100 : 0
const privacyNames: Record<string, string> = { public: 'Público', unlisted: 'Não listado', private: 'Privado' }
const leadNames: Record<string, string> = { contact_received: 'Contato pelo site', email_sent: 'E-mail enviado', whatsapp_click: 'Clique no WhatsApp' }
const originNames: Record<string, string> = { youtube: 'YouTube' }
const PAGE_SIZE = 5 // imóveis por página (mesmo padrão de "Todos os imóveis" e Relatórios)
const normalize = (value: string | null | undefined) => (value ?? '').trim().toLocaleLowerCase('pt-BR')

// Regiões vindas dos próprios imóveis cadastrados (bairro e cidade), no mesmo formato do filtro de E-mails/WhatsApp.
function regionOptions(properties: Property[]): Array<[string, string]> {
  return Array.from(new Map(properties.flatMap((property) => [
    [`neighborhood:${normalize(property.neighborhood)}`, `Bairro — ${property.neighborhood}, ${property.city} - ${property.state}`],
    [`city:${normalize(property.city)}`, `Cidade — ${property.city} - ${property.state}`],
  ] as Array<[string, string]>).filter(([key]) => !key.endsWith(':'))).entries()).sort((left, right) => left[1].localeCompare(right[1], 'pt-BR'))
}

function matchesRegion(property: Property, region: string): boolean {
  if (!region) return true
  const [kind, value] = region.split(':', 2)
  return kind === 'neighborhood' ? normalize(property.neighborhood) === value : kind === 'city' ? normalize(property.city) === value : false
}

function duration(seconds: number | null): string {
  if (seconds == null) return '—'
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

function situation(metrics: YouTubeVideoMetrics | null): { label: string; tone: string } {
  if (!metrics) return { label: 'Aguardando atualização', tone: 'wait' }
  if (!metrics.available) return { label: 'Indisponível', tone: 'off' }
  return { label: privacyNames[metrics.privacy_status ?? ''] ?? 'Publicado', tone: metrics.privacy_status === 'public' ? 'on' : 'wait' }
}

function Kpi({ label, value, icon, hint }: { label: string; value: string; icon: React.ReactNode; hint?: string }) {
  return <div className={/\d/.test(value) || value === '—' ? 'metric-card' : 'metric-card ytm-kpi-text'}><div className="metric-head"><span>{label}</span><span className="metric-icon">{icon}</span></div><strong>{value}</strong>{hint && <small className="ytm-kpi-hint">{hint}</small>}</div>
}

export function YouTubeMetrics({ properties }: { properties: Property[] }) {
  const [metrics, setMetrics] = useState<YouTubeVideoMetrics[] | null>(null)
  const [leads, setLeads] = useState<LeadEvent[]>([])
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [period, setPeriod] = useState('all')
  const [minViews, setMinViews] = useState(0)
  const [sort, setSort] = useState<'views' | 'likes' | 'comments' | 'engagement' | 'date'>('views')
  const [code, setCode] = useState('')
  const [region, setRegion] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    let active = true
    Promise.all([getYouTubeMetrics(), getLeadEvents()])
      .then(([data, events]) => { if (active) { setMetrics(data); setLeads(events); setError('') } })
      .catch((reason: unknown) => { if (active) { setMetrics([]); setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as métricas.') } })
    return () => { active = false }
  }, [version])

  // Uma linha por vídeo de cada imóvel (o vínculo vem dos links em "Links de vídeo").
  const rows = useMemo<Row[]>(() => {
    const byId = new Map((metrics ?? []).map((item) => [item.video_id, item]))
    const leadsByProperty = new Map<string, LeadEvent[]>()
    for (const event of leads) if (event.property_id) leadsByProperty.set(event.property_id, [...(leadsByProperty.get(event.property_id) ?? []), event])
    return properties.flatMap((property) => (property.property_videos ?? []).map((video) => youtubeVideoId(video.url)).filter((id): id is string => Boolean(id))
      .filter((id, index, all) => all.indexOf(id) === index)
      .map((videoId) => ({ key: `${property.id}:${videoId}`, property, videoId, metrics: byId.get(videoId) ?? null, leads: leadsByProperty.get(property.id) ?? [] })))
  }, [properties, metrics, leads])

  const lastSync = (metrics ?? []).reduce<string | null>((latest, item) => !latest || item.synced_at > latest ? item.synced_at : latest, null)
  const withVideo = new Set(rows.map((row) => row.property.id))
  const sum = (pick: (item: YouTubeVideoMetrics) => number | null) => rows.reduce((total, row) => total + (row.metrics?.available ? pick(row.metrics) ?? 0 : 0), 0)
  const relatedLeads = leads.filter((event) => event.property_id && withVideo.has(event.property_id))
  const fromYouTube = leads.filter((event) => event.visit_origin === 'youtube').length
  const top = [...rows].filter((row) => row.metrics?.available).sort((a, b) => (b.metrics?.view_count ?? 0) - (a.metrics?.view_count ?? 0)).slice(0, 3)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    const since = period === 'all' ? 0 : Date.now() - Number(period) * 24 * 3600 * 1000
    return rows.filter((row) => {
      if (code.trim() && !normalize(row.property.code).includes(normalize(code))) return false
      if (!matchesRegion(row.property, region)) return false
      if (term && ![row.property.title, row.property.code, row.property.neighborhood, row.metrics?.title ?? ''].some((text) => text?.toLowerCase().includes(term))) return false
      if (since && (!row.metrics?.published_at || new Date(row.metrics.published_at).getTime() < since)) return false
      if (minViews && (row.metrics?.view_count ?? 0) < minViews) return false
      return true
    }).sort((a, b) => {
      if (sort === 'likes') return (b.metrics?.like_count ?? -1) - (a.metrics?.like_count ?? -1)
      if (sort === 'comments') return (b.metrics?.comment_count ?? -1) - (a.metrics?.comment_count ?? -1)
      if (sort === 'engagement') return engagement(b) - engagement(a)
      if (sort === 'date') return (b.metrics?.published_at ?? '').localeCompare(a.metrics?.published_at ?? '')
      return (b.metrics?.view_count ?? -1) - (a.metrics?.view_count ?? -1)
    })
  }, [rows, query, period, minViews, sort, code, region])

  // Regiões só dos imóveis que têm vídeo, para não oferecer opção que sempre dá zero.
  const regions = useMemo(() => regionOptions([...new Map(rows.map((row) => [row.property.id, row.property])).values()]), [rows])

  // Paginação por imóvel: a filtragem vem antes; cada imóvel aparece numa única página, com todos os seus vídeos.
  const filteredProperties = useMemo(() => [...new Set(filtered.map((row) => row.property.id))], [filtered])
  useEffect(() => { setPage(1) }, [query, period, minViews, sort, code, region])
  const pageCount = Math.max(1, Math.ceil(filteredProperties.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageProperties = new Set(filteredProperties.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE))
  const pageRows = filtered.filter((row) => pageProperties.has(row.property.id))
  const hasFilters = Boolean(query.trim() || code.trim() || region || period !== 'all' || minViews)
  function clearFilters() { setQuery(''); setCode(''); setRegion(''); setPeriod('all'); setMinViews(0) }

  async function sync() {
    setSyncing(true); setError('')
    try {
      await syncYouTubeMetrics()
      setVersion((current) => current + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar as métricas.')
    } finally { setSyncing(false) }
  }

  const syncBar = <div className="ytm-sync">
    <span>{lastSync ? <>Última atualização: <strong>{new Date(lastSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</strong> · atualiza sozinho a cada 6 horas</> : 'Ainda não atualizado'}</span>
    <button type="button" className="button button-outline" disabled={syncing} onClick={() => void sync()}><RefreshCw size={14} className={syncing ? 'ytm-spin' : ''} /> {syncing ? 'Atualizando…' : 'Atualizar agora'}</button>
  </div>

  const current = selected ? rows.find((row) => row.key === selected) ?? null : null
  if (current) return <YouTubeMetricsDetail row={current} onBack={() => setSelected(null)} syncBar={syncBar} error={error} />

  return <section className="ytm">
    <div className="admin-page-heading"><div><span className="eyebrow gold">DESEMPENHO DOS VÍDEOS</span><h1>Métricas do YouTube</h1><p>Acompanhe como cada imóvel está performando no YouTube e quantos interessados ele gerou.</p></div></div>
    {syncBar}
    {error && <div className="admin-alert error-alert">{error}</div>}
    {metrics === null ? <div className="admin-loading-inline"><span className="spinner" />Carregando métricas…</div> : <>
      <div className="metric-grid ytm-kpis">
        <Kpi label="Imóveis com vídeo" value={number(withVideo.size)} icon={<Youtube />} />
        <Kpi label="Visualizações" value={number(sum((item) => item.view_count))} icon={<Eye />} />
        <Kpi label="Curtidas" value={number(sum((item) => item.like_count))} icon={<ThumbsUp />} />
        <Kpi label="Comentários" value={number(sum((item) => item.comment_count))} icon={<MessageSquare />} />
        <Kpi label="Leads desses imóveis" value={number(relatedLeads.length)} icon={<Users />} hint={fromYouTube ? `${fromYouTube} vieram do YouTube` : 'Origem YouTube: registrada a partir de agora'} />
      </div>

      {top.length > 0 && <div className="admin-panel ytm-top"><div className="panel-heading"><div><h2>Melhor desempenho</h2><p>Os vídeos mais assistidos</p></div></div>
        <div className="ytm-top-list">{top.map((row, index) => <button type="button" key={row.key} className="ytm-top-item" onClick={() => setSelected(row.key)}>
          <span className="ytm-rank"><Trophy size={13} /> {index + 1}º</span>
          {row.metrics?.thumbnail_url && <img src={row.metrics.thumbnail_url} alt="" loading="lazy" />}
          <span className="ytm-top-text"><strong>{row.property.title}</strong><small>{number(row.metrics?.view_count)} visualizações · {number(row.metrics?.like_count)} {row.metrics?.like_count === 1 ? 'curtida' : 'curtidas'}</small></span>
        </button>)}</div>
      </div>}

      <div className="admin-panel listing-panel">
        <div className="admin-filters ytm-filters">
          <label className="admin-search ytm-code"><Search size={16} /><input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Código do imóvel" aria-label="Código do imóvel" /></label>
          <select value={region} onChange={(event) => setRegion(event.target.value)} aria-label="Região"><option value="">Todas as regiões</option>{regions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <label className="admin-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pelo título do imóvel ou do vídeo" /></label>
          <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Período de publicação"><option value="all">Qualquer data</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="180">Últimos 6 meses</option><option value="365">Último ano</option></select>
          <select value={minViews} onChange={(event) => setMinViews(Number(event.target.value))} aria-label="Visualizações mínimas"><option value={0}>Qualquer nº de visualizações</option><option value={50}>50 ou mais</option><option value={100}>100 ou mais</option><option value={500}>500 ou mais</option><option value={1000}>1.000 ou mais</option></select>
          <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} aria-label="Ordenar por"><option value="views">Mais visualizações</option><option value="likes">Mais curtidas</option><option value="comments">Mais comentários</option><option value="engagement">Maior engajamento</option><option value="date">Mais recentes</option></select>
          <button type="button" className="clear-button" disabled={!hasFilters} onClick={clearFilters}>Limpar filtros</button>
        </div>
        <div className="listing-count">{filteredProperties.length} {filteredProperties.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'} · {filtered.length} {filtered.length === 1 ? 'vídeo' : 'vídeos'}</div>
        <div className="ytm-list">
          {pageRows.map((row) => {
            const state = situation(row.metrics)
            const photo = row.property.property_images?.[0]?.url
            return <button type="button" key={row.key} className="ytm-row" onClick={() => setSelected(row.key)}>
              <span className="ytm-thumb">{photo ? <img src={photo} alt="" loading="lazy" /> : row.metrics?.thumbnail_url ? <img src={row.metrics.thumbnail_url} alt="" loading="lazy" /> : <Youtube size={18} />}</span>
              <span className="ytm-row-main">
                <strong>{row.metrics?.title ?? row.property.title}</strong>
                <small>{row.property.code} · {[row.property.neighborhood, row.property.city].filter(Boolean).join(', ')}</small>
                <small>{row.metrics?.published_at ? `Publicado em ${new Date(row.metrics.published_at).toLocaleDateString('pt-BR')}` : 'Data indisponível'}{row.metrics?.channel_title ? ` · ${row.metrics.channel_title}` : ''}</small>
              </span>
              <span className="ytm-stats">
                <span title="Visualizações"><Eye size={13} /> {number(row.metrics?.view_count)}</span>
                <span title="Curtidas"><ThumbsUp size={13} /> {number(row.metrics?.like_count)}</span>
                <span title="Comentários"><MessageSquare size={13} /> {number(row.metrics?.comment_count)}</span>
                <span title="Interessados"><Users size={13} /> {row.leads.length}</span>
              </span>
              <span className={`ytm-badge is-${state.tone}`}>{state.label}</span>
              <a className="ytm-link" href={`https://www.youtube.com/watch?v=${row.videoId}`} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} aria-label="Abrir no YouTube"><ArrowUpRight size={15} /></a>
            </button>
          })}
          {!filtered.length && <div className="table-empty">{rows.length ? 'Nenhum vídeo com esses filtros.' : 'Nenhum imóvel tem link do YouTube em “Links de vídeo”.'}</div>}
        </div>
        <div className="report-pagination"><span>{filteredProperties.length ? `Exibindo ${(currentPage - 1) * PAGE_SIZE + 1}–${Math.min(currentPage * PAGE_SIZE, filteredProperties.length)} de ${filteredProperties.length} imóveis` : 'Nenhum imóvel para exibir'}</span><div><button type="button" className="button button-outline" aria-label="Página anterior" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {currentPage} de {pageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Próxima <ChevronRight size={15} /></button></div></div>
      </div>
      <p className="integration-notice ytm-notice">Números da API oficial do YouTube (YouTube Data API). Descurtidas, tempo assistido e origem do tráfego não são divulgados por essa API: exigiriam a YouTube Analytics API, com nova autorização dos canais. Vídeos privados de outros canais aparecem como “Indisponível”. Leads são contatos e cliques reais registrados no site; visualizações e comentários não contam como lead.</p>
    </>}
  </section>
}

function YouTubeMetricsDetail({ row, onBack, syncBar, error }: { row: Row; onBack: () => void; syncBar: React.ReactNode; error: string }) {
  const metrics = row.metrics
  const state = situation(metrics)
  const counts = row.leads.reduce<Record<string, number>>((all, event) => ({ ...all, [event.interaction_type]: (all[event.interaction_type] ?? 0) + 1 }), {})
  const fromYouTube = row.leads.filter((event) => event.visit_origin === 'youtube').length
  return <section className="ytm ytm-detail">
    <div className="admin-page-heading"><div><button type="button" className="back-button" onClick={onBack}><ArrowLeft size={15} /> Métricas do YouTube</button><h1>{row.property.title}</h1><p>{row.property.code} · {[row.property.neighborhood, row.property.city].filter(Boolean).join(', ')} · <a href={`/imoveis/${row.property.id}`} target="_blank" rel="noreferrer">ver página do imóvel</a></p></div></div>
    {syncBar}
    {error && <div className="admin-alert error-alert">{error}</div>}

    <div className="admin-panel ytm-video">
      {metrics?.available ? <div className="ytm-embed"><iframe src={`https://www.youtube-nocookie.com/embed/${row.videoId}`} title={metrics.title ?? 'Vídeo do imóvel'} allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /></div> : null}
      <div className="ytm-video-info">
        <span className={`ytm-badge is-${state.tone}`}>{state.label}</span>
        <h2>{metrics?.title ?? 'Vídeo do YouTube'}</h2>
        <p>{metrics?.channel_title ?? ''}{metrics?.published_at ? ` · publicado em ${new Date(metrics.published_at).toLocaleDateString('pt-BR')}` : ''}{metrics?.duration_seconds != null ? ` · duração ${duration(metrics.duration_seconds)}` : ''}</p>
        {metrics && !metrics.available && <p className="instagram-error">{metrics.error_message}</p>}
        {metrics?.privacy_status === 'private' && <p className="youtube-note">Vídeo privado: só o canal vê. Os vídeos enviados pelo sistema ficam privados até a aprovação da auditoria do YouTube.</p>}
        <a className="button button-outline" href={`https://www.youtube.com/watch?v=${row.videoId}`} target="_blank" rel="noreferrer"><Youtube size={14} /> Abrir no YouTube</a>
      </div>
    </div>

    <div className="metric-grid ytm-kpis">
      <Kpi label="Visualizações" value={number(metrics?.view_count)} icon={<Eye />} />
      <Kpi label="Curtidas" value={number(metrics?.like_count)} icon={<ThumbsUp />} />
      <Kpi label="Descurtidas" value="Indisponível" icon={<ThumbsDown />} hint="O YouTube não divulga desde 2021" />
      <Kpi label="Comentários" value={number(metrics?.comment_count)} icon={<MessageSquare />} />
    </div>

    <div className="ytm-columns">
      <div className="admin-panel"><div className="panel-heading"><div><h2>Comentários</h2><p>Os mais recentes do vídeo</p></div></div>
        <div className="ytm-comments">
          {metrics?.comments?.length ? metrics.comments.map((comment, index) => <div key={index} className="ytm-comment">
            {comment.avatar ? <img src={comment.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="ytm-avatar">{comment.author.slice(0, 1)}</span>}
            <div><strong>{comment.author}</strong><small>{comment.published_at ? new Date(comment.published_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}{comment.likes ? ` · ${comment.likes} curtida${comment.likes > 1 ? 's' : ''}` : ''}</small><p>{comment.text}</p></div>
          </div>) : <p className="muted-empty">{metrics?.comments_note ?? 'Nenhum comentário neste vídeo.'}</p>}
        </div>
      </div>

      <div className="admin-panel"><div className="panel-heading"><div><h2>Interessados neste imóvel</h2><p>Contatos e cliques reais registrados no site</p></div></div>
        <div className="ytm-leads">
          <div className="ytm-lead-counts">
            <span><strong>{row.leads.length}</strong> no total</span>
            <span><strong>{counts.contact_received ?? 0}</strong> contatos</span>
            <span><strong>{counts.whatsapp_click ?? 0}</strong> cliques no WhatsApp</span>
            <span><strong>{fromYouTube}</strong> vieram do YouTube</span>
          </div>
          {row.leads.length ? <ul>{row.leads.slice(0, 30).map((event) => <li key={event.id}>
            {event.interaction_type === 'whatsapp_click' ? <MessageCircle size={14} /> : <Users size={14} />}
            <span><strong>{leadNames[event.interaction_type] ?? event.interaction_type}</strong>{event.interested_name ? ` · ${event.interested_name}` : ''}<small>{new Date(event.occurred_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · origem: {event.visit_origin ? originNames[event.visit_origin] ?? event.visit_origin : 'não identificada'}</small></span>
          </li>)}</ul> : <p className="muted-empty">Nenhum interessado registrado para este imóvel ainda.</p>}
          <p className="youtube-note">A origem “YouTube” é registrada quando a pessoa chega pelo link da descrição dos vídeos enviados pelo sistema (a partir de agora). Contatos anteriores aparecem como origem não identificada.</p>
        </div>
      </div>
    </div>
  </section>
}
