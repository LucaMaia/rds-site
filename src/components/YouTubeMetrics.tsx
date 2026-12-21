// Métricas do YouTube por perfil (canal conectado), sem misturar canais.
// - Canal conectado: todos os vídeos enviados do canal (social_media_items, lidos com o acesso daquele canal);
//   vídeos ligados a um imóvel (links em "Links de vídeo") mostram código, região e interessados.
// - "Vídeos de outros canais": links cadastrados nos imóveis que não são de nenhum canal conectado
//   (youtube_video_metrics, como antes).
// Os números vêm do banco (atualizado a cada 6 horas e pelo botão "Atualizar agora"); nada é estimado.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Eye, MessageCircle, MessageSquare, PlaySquare, ThumbsDown, ThumbsUp, Trophy, Users, Youtube } from 'lucide-react'
import type { Property, SocialMediaItem } from '../types'
import { youtubeReferrerPolicy } from '../lib/format'
import { FilterBox } from './FilterBox'
import { PropertySearchFields, emptyPropertySearch, hasPropertySearch, matchesPropertySearch, regionOptions, type PropertySearch } from './PropertySearchFields'
import { Kpi, ListPagination, ProfileSelect, SyncBar, formatNumber, periodOptions, periodStart } from './MetricsShared'
import { getLeadEvents, getYouTubeMetrics, syncYouTubeMetrics, youtubeVideoId, type LeadEvent, type YouTubeVideoMetrics } from '../lib/youtubeMetrics'
import { getConnectedYouTubeVideoIds, getSocialItems, getSocialProfiles, syncSocialProfile, type SocialProfile } from '../lib/socialMetrics'

interface Row { key: string; property: Property | null; metrics: YouTubeVideoMetrics | null; videoId: string; leads: LeadEvent[] }

const OTHERS = 'outros'
const number = formatNumber
const engagement = (row: Row) => row.metrics?.view_count ? (((row.metrics.like_count ?? 0) + (row.metrics.comment_count ?? 0)) / row.metrics.view_count) * 100 : 0
const privacyNames: Record<string, string> = { public: 'Público', unlisted: 'Não listado', private: 'Privado' }
const leadNames: Record<string, string> = { contact_received: 'Contato pelo site', email_sent: 'E-mail enviado', whatsapp_click: 'Clique no WhatsApp' }
const originNames: Record<string, string> = { youtube: 'YouTube' }
const PAGE_SIZE = 5 // mesmo padrão de "Todos os imóveis" e Relatórios
const normalize = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLocaleLowerCase('pt-BR')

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

/** Vídeo do canal (social_media_items) no formato da tela; comentários e duração vêm do registro antigo, quando o vídeo também está num imóvel. */
function fromItem(item: SocialMediaItem, channelTitle: string, legacy: YouTubeVideoMetrics | undefined): YouTubeVideoMetrics {
  return {
    video_id: item.external_id, channel_title: channelTitle, title: item.title, thumbnail_url: item.thumbnail_url, published_at: item.published_at,
    duration_seconds: legacy?.duration_seconds ?? null, privacy_status: item.media_type,
    view_count: item.metrics.views ?? null, like_count: item.metrics.likes ?? null, comment_count: item.metrics.comments ?? null,
    comments: legacy?.comments ?? [], comments_note: legacy ? legacy.comments_note : 'Os comentários são lidos apenas dos vídeos ligados a um imóvel.',
    available: true, error_message: item.error_message, synced_at: item.synced_at,
  }
}

export function YouTubeMetrics({ properties, readOnly = false }: { properties: Property[]; readOnly?: boolean }) {
  const [profiles, setProfiles] = useState<SocialProfile[] | null>(null)
  const [profileId, setProfileId] = useState('')
  const [items, setItems] = useState<SocialMediaItem[] | null>(null)
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set())
  const [legacy, setLegacy] = useState<YouTubeVideoMetrics[] | null>(null)
  const [leads, setLeads] = useState<LeadEvent[]>([])
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [search, setSearch] = useState<PropertySearch>(emptyPropertySearch)
  const [videoTitle, setVideoTitle] = useState('')
  const [period, setPeriod] = useState('all')
  const [minViews, setMinViews] = useState(0)
  const [sort, setSort] = useState<'views' | 'likes' | 'comments' | 'engagement' | 'date'>('views')
  const [page, setPage] = useState(1)

  // Dados gerais: perfis conectados, registro antigo (links dos imóveis) e interessados.
  useEffect(() => {
    let active = true
    Promise.all([getSocialProfiles('youtube'), getYouTubeMetrics(), getLeadEvents(), getConnectedYouTubeVideoIds()])
      .then(([list, data, events, ids]) => {
        if (!active) return
        setProfiles(list); setLegacy(data); setLeads(events); setConnectedIds(ids)
        setProfileId((current) => current && (current === OTHERS || list.some((profile) => profile.channel.id === current)) ? current : list[0]?.channel.id ?? OTHERS)
      })
      .catch((reason: unknown) => { if (active) { setProfiles([]); setLegacy([]); setProfileId(OTHERS); setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as métricas.') } })
    return () => { active = false }
  }, [version])

  // Vídeos do perfil escolhido: ao trocar, limpa antes de buscar (nunca mostra números da conta anterior).
  useEffect(() => {
    setItems(null); setSelected(null)
    if (!profileId || profileId === OTHERS) return
    let active = true
    getSocialItems(profileId).then((data) => { if (active) setItems(data) }).catch((reason: unknown) => { if (active) { setItems([]); setError(reason instanceof Error ? reason.message : 'Não foi possível carregar os vídeos do perfil.') } })
    return () => { active = false }
  }, [profileId, version])

  const profile = profiles?.find((item) => item.channel.id === profileId) ?? null
  const isOthers = profileId === OTHERS

  const leadsByProperty = useMemo(() => {
    const map = new Map<string, LeadEvent[]>()
    for (const event of leads) if (event.property_id) map.set(event.property_id, [...(map.get(event.property_id) ?? []), event])
    return map
  }, [leads])

  // Link do vídeo → imóvel (o primeiro imóvel que cadastrou o link).
  const propertyByVideo = useMemo(() => {
    const map = new Map<string, Property>()
    for (const property of properties) for (const video of property.property_videos ?? []) {
      const id = youtubeVideoId(video.url)
      if (id && !map.has(id)) map.set(id, property)
    }
    return map
  }, [properties])

  const rows = useMemo<Row[]>(() => {
    const legacyById = new Map((legacy ?? []).map((item) => [item.video_id, item]))
    if (isOthers) {
      // Uma linha por vídeo de cada imóvel, só dos vídeos que não pertencem a um canal conectado.
      return properties.flatMap((property) => (property.property_videos ?? []).map((video) => youtubeVideoId(video.url)).filter((id): id is string => Boolean(id))
        .filter((id, index, all) => all.indexOf(id) === index && !connectedIds.has(id))
        .map((videoId) => ({ key: `${property.id}:${videoId}`, property, videoId, metrics: legacyById.get(videoId) ?? null, leads: leadsByProperty.get(property.id) ?? [] })))
    }
    if (!profile || !items) return []
    const title = profile.channel.account_name ?? profile.channel.name
    return items.map((item) => {
      const property = propertyByVideo.get(item.external_id) ?? null
      return { key: item.external_id, property, videoId: item.external_id, metrics: fromItem(item, title, legacyById.get(item.external_id)), leads: property ? leadsByProperty.get(property.id) ?? [] : [] }
    })
  }, [isOthers, properties, legacy, connectedIds, leadsByProperty, profile, items, propertyByVideo])

  const otherCount = useMemo(() => new Set(properties.flatMap((property) => (property.property_videos ?? []).map((video) => youtubeVideoId(video.url)).filter((id): id is string => Boolean(id) && !connectedIds.has(id as string)))).size, [properties, connectedIds])
  const profileOptions: Array<[string, string]> = [
    ...(profiles ?? []).map((item): [string, string] => [item.channel.id, `${item.slot === 'segundo' ? 'Perfil 2' : 'Perfil 1'} – ${item.channel.account_name ?? item.channel.name}`]),
    ...(otherCount || !(profiles ?? []).length ? [[OTHERS, 'Vídeos de outros canais (links nos imóveis)'] as [string, string]] : []),
  ]

  const linkedProperties = new Set(rows.flatMap((row) => row.property ? [row.property.id] : []))
  const sum = (pick: (item: YouTubeVideoMetrics) => number | null) => rows.reduce((total, row) => total + (row.metrics?.available ? pick(row.metrics) ?? 0 : 0), 0)
  const relatedLeads = leads.filter((event) => event.property_id && linkedProperties.has(event.property_id))
  const fromYouTube = relatedLeads.filter((event) => event.visit_origin === 'youtube').length
  const top = [...rows].filter((row) => row.metrics?.available).sort((a, b) => (b.metrics?.view_count ?? 0) - (a.metrics?.view_count ?? 0)).slice(0, 3)

  const filtered = useMemo(() => {
    const since = periodStart(period)
    const titleTerm = normalize(videoTitle)
    return rows.filter((row) => {
      if (hasPropertySearch(search) && (!row.property || !matchesPropertySearch(row.property, search))) return false
      if (titleTerm && !normalize(row.metrics?.title).includes(titleTerm)) return false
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
  }, [rows, search, videoTitle, period, minViews, sort])

  // Regiões só dos imóveis que aparecem neste perfil, para não oferecer opção que sempre dá zero.
  const regions = useMemo(() => regionOptions([...new Map(rows.flatMap((row) => row.property ? [[row.property.id, row.property] as const] : [])).values()]), [rows])

  // Paginação: a filtragem vem antes. Em "outros canais", por imóvel (cada imóvel numa única página, com todos os
  // seus vídeos); num canal, por vídeo (cada vídeo aparece uma vez).
  const groupOf = (row: Row) => isOthers && row.property ? row.property.id : row.key
  const groups = useMemo(() => [...new Set(filtered.map(groupOf))], [filtered, isOthers]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1) }, [search, videoTitle, period, minViews, sort, profileId])
  const pageCount = Math.max(1, Math.ceil(groups.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageGroups = new Set(groups.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE))
  const pageRows = filtered.filter((row) => pageGroups.has(groupOf(row)))
  const hasFilters = hasPropertySearch(search) || Boolean(videoTitle.trim()) || period !== 'all' || Boolean(minViews)
  function clearFilters() { setSearch(emptyPropertySearch); setVideoTitle(''); setPeriod('all'); setMinViews(0) }

  async function sync() {
    setSyncing(true); setError('')
    try {
      if (isOthers) await syncYouTubeMetrics()
      else if (profile) await syncSocialProfile(profile.channel.id)
      setVersion((current) => current + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar as métricas.')
      setVersion((current) => current + 1)
    } finally { setSyncing(false) }
  }

  const legacySync = (legacy ?? []).reduce<string | null>((latest, item) => !latest || item.synced_at > latest ? item.synced_at : latest, null)
  const syncBar = <SyncBar syncedAt={isOthers ? legacySync : profile?.sync?.synced_at} syncing={syncing} onSync={readOnly ? undefined : () => void sync()} />
  const profileProblem = !isOthers && profile?.sync?.status !== 'ok' ? profile?.sync?.error_message : null

  const current = selected ? rows.find((row) => row.key === selected) ?? null : null
  if (current) return <YouTubeMetricsDetail row={current} onBack={() => setSelected(null)} syncBar={syncBar} error={error} />

  const loading = profiles === null || legacy === null || (!isOthers && items === null)
  const noProfiles = profiles !== null && !profiles.length
  return <section className="ytm">
    <div className="admin-page-heading"><div><span className="eyebrow gold">DESEMPENHO DOS VÍDEOS</span><h1>Métricas do YouTube</h1><p>Escolha o canal e acompanhe os vídeos, os números de cada um e os interessados dos imóveis.</p></div></div>
    {noProfiles && <div className="admin-alert info-alert">Nenhum canal do YouTube conectado. {readOnly ? 'Peça ao administrador geral para conectar o canal.' : <>Conecte em <Link to="/admin?view=settings">Configurações → Canais do YouTube</Link> para ver todos os vídeos do canal.</>}</div>}
    {profileOptions.length > 0 && <div className="metrics-toolbar"><ProfileSelect options={profileOptions} value={profileId} onChange={(value) => { setProfileId(value); setError('') }} />{syncBar}</div>}
    {error && <div className="admin-alert error-alert">{error}</div>}
    {profileProblem && <div className="admin-alert error-alert">{profileProblem}</div>}
    {loading ? <div className="admin-loading-inline"><span className="spinner" />Carregando métricas…</div> : <>
      {isOthers ? <div className="metric-grid ytm-kpis">
        <Kpi label="Imóveis com vídeo" value={number(linkedProperties.size)} icon={<Youtube />} />
        <Kpi label="Visualizações" value={number(sum((item) => item.view_count))} icon={<Eye />} />
        <Kpi label="Curtidas" value={number(sum((item) => item.like_count))} icon={<ThumbsUp />} />
        <Kpi label="Comentários" value={number(sum((item) => item.comment_count))} icon={<MessageSquare />} />
        <Kpi label="Leads desses imóveis" value={number(relatedLeads.length)} icon={<Users />} hint={fromYouTube ? `${fromYouTube} vieram do YouTube` : 'Origem YouTube: registrada a partir de agora'} />
      </div> : <div className="metric-grid ytm-kpis">
        <Kpi label="Inscritos" value={number(profile?.sync?.account_metrics.subscribers)} icon={<Users />} hint={profile?.sync?.account_metrics.views != null ? `${number(profile.sync.account_metrics.views)} visualizações no canal` : undefined} />
        <Kpi label="Vídeos" value={number(rows.length)} icon={<PlaySquare />} hint={`${linkedProperties.size} ${linkedProperties.size === 1 ? 'ligado a imóvel' : 'ligados a imóveis'}`} />
        <Kpi label="Visualizações" value={number(sum((item) => item.view_count))} icon={<Eye />} hint="Soma dos vídeos listados" />
        <Kpi label="Curtidas" value={number(sum((item) => item.like_count))} icon={<ThumbsUp />} />
        <Kpi label="Leads dos imóveis" value={number(relatedLeads.length)} icon={<MessageCircle />} hint={fromYouTube ? `${fromYouTube} vieram do YouTube` : 'Origem YouTube: registrada a partir de agora'} />
      </div>}

      {top.length > 0 && <div className="admin-panel ytm-top"><div className="panel-heading"><div><h2>Melhor desempenho</h2><p>Os vídeos mais assistidos</p></div></div>
        <div className="ytm-top-list">{top.map((row, index) => <button type="button" key={row.key} className="ytm-top-item" onClick={() => setSelected(row.key)}>
          <span className="ytm-rank"><Trophy size={13} /> {index + 1}º</span>
          {row.metrics?.thumbnail_url && <img src={row.metrics.thumbnail_url} alt="" loading="lazy" />}
          <span className="ytm-top-text"><strong>{row.property?.title ?? row.metrics?.title}</strong><small>{number(row.metrics?.view_count)} visualizações · {number(row.metrics?.like_count)} {row.metrics?.like_count === 1 ? 'curtida' : 'curtidas'}</small></span>
        </button>)}</div>
      </div>}

      <div className="admin-panel listing-panel">
        <FilterBox activeCount={[videoTitle.trim(), search.name.trim(), search.code.trim(), search.region, period !== 'all', minViews].filter(Boolean).length} resultLabel={`Ver ${filtered.length} ${filtered.length === 1 ? 'vídeo' : 'vídeos'}`}><div className="admin-filters ytm-filters">
          <label className="admin-search property-search-name"><PlaySquare size={16} /><input value={videoTitle} onChange={(event) => setVideoTitle(event.target.value)} placeholder="Título do vídeo" aria-label="Título do vídeo" /></label>
          <PropertySearchFields value={search} onChange={setSearch} regions={regions} />
          <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Período de publicação">{periodOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select value={minViews} onChange={(event) => setMinViews(Number(event.target.value))} aria-label="Visualizações mínimas"><option value={0}>Qualquer nº de visualizações</option><option value={50}>50 ou mais</option><option value={100}>100 ou mais</option><option value={500}>500 ou mais</option><option value={1000}>1.000 ou mais</option></select>
          <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} aria-label="Ordenar por"><option value="views">Mais visualizações</option><option value="likes">Mais curtidas</option><option value="comments">Mais comentários</option><option value="engagement">Maior engajamento</option><option value="date">Mais recentes</option></select>
          <button type="button" className="clear-button" disabled={!hasFilters} onClick={clearFilters}>Limpar filtros</button>
        </div></FilterBox>
        <div className="listing-count">{isOthers ? `${groups.length} ${groups.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'} · ` : ''}{filtered.length} {filtered.length === 1 ? 'vídeo' : 'vídeos'}</div>
        <div className="ytm-list">
          {pageRows.map((row) => {
            const state = situation(row.metrics)
            const photo = isOthers ? row.property?.property_images?.[0]?.url : null
            return <button type="button" key={row.key} className="ytm-row" onClick={() => setSelected(row.key)}>
              <span className="ytm-thumb">{photo ? <img src={photo} alt="" loading="lazy" /> : row.metrics?.thumbnail_url ? <img src={row.metrics.thumbnail_url} alt="" loading="lazy" /> : <Youtube size={18} />}</span>
              <span className="ytm-row-main">
                <strong>{row.metrics?.title ?? row.property?.title}</strong>
                <small>{row.property ? `${row.property.code} · ${[row.property.neighborhood, row.property.city].filter(Boolean).join(', ')}` : 'Sem imóvel ligado'}</small>
                <small>{row.metrics?.published_at ? `Publicado em ${new Date(row.metrics.published_at).toLocaleDateString('pt-BR')}` : 'Data indisponível'}{row.metrics?.channel_title ? ` · ${row.metrics.channel_title}` : ''}</small>
              </span>
              <span className="ytm-stats">
                <span title="Visualizações"><Eye size={13} /> {number(row.metrics?.view_count)}</span>
                <span title="Curtidas"><ThumbsUp size={13} /> {number(row.metrics?.like_count)}</span>
                <span title="Comentários"><MessageSquare size={13} /> {number(row.metrics?.comment_count)}</span>
                <span title="Interessados"><Users size={13} /> {row.property ? row.leads.length : '—'}</span>
              </span>
              <span className={`ytm-badge is-${state.tone}`}>{state.label}</span>
              <a className="ytm-link" href={`https://www.youtube.com/watch?v=${row.videoId}`} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} aria-label="Abrir no YouTube"><ArrowUpRight size={15} /></a>
            </button>
          })}
          {!filtered.length && <div className="table-empty">{rows.length ? 'Nenhum vídeo com esses filtros.' : isOthers ? 'Nenhum vídeo de outros canais nos imóveis.' : 'Este canal ainda não tem vídeos publicados (ou a primeira atualização ainda não rodou: clique em “Atualizar agora”).'}</div>}
        </div>
        <ListPagination total={groups.length} page={currentPage} pageSize={PAGE_SIZE} unit={isOthers ? 'imóveis' : 'vídeos'} onPage={setPage} />
      </div>
      <p className="integration-notice ytm-notice">Números da API oficial do YouTube (YouTube Data API), lidos com o acesso de cada canal. Compartilhamentos, tempo de exibição, impressões e taxa de cliques exigiriam a YouTube Analytics/Reporting API, com nova autorização dos canais (não usadas). Descurtidas não são divulgadas. Leads são contatos e cliques reais registrados no site; visualizações e comentários não contam como lead.</p>
    </>}
  </section>
}

function YouTubeMetricsDetail({ row, onBack, syncBar, error }: { row: Row; onBack: () => void; syncBar: React.ReactNode; error: string }) {
  const metrics = row.metrics
  const state = situation(metrics)
  const counts = row.leads.reduce<Record<string, number>>((all, event) => ({ ...all, [event.interaction_type]: (all[event.interaction_type] ?? 0) + 1 }), {})
  const fromYouTube = row.leads.filter((event) => event.visit_origin === 'youtube').length
  return <section className="ytm ytm-detail">
    <div className="admin-page-heading"><div><button type="button" className="back-button" onClick={onBack}><ArrowLeft size={15} /> Voltar às métricas</button><h1>{row.property?.title ?? metrics?.title ?? 'Vídeo do YouTube'}</h1>{row.property ? <p>{row.property.code} · {[row.property.neighborhood, row.property.city].filter(Boolean).join(', ')} · <a href={`/imoveis/${row.property.id}`} target="_blank" rel="noreferrer">ver página do imóvel</a></p> : <p>Vídeo do canal sem link cadastrado em nenhum imóvel.</p>}</div></div>
    {syncBar}
    {error && <div className="admin-alert error-alert">{error}</div>}

    <div className="admin-panel ytm-video">
      {metrics?.available ? <div className="ytm-embed"><iframe src={`https://www.youtube-nocookie.com/embed/${row.videoId}`} title={metrics.title ?? 'Vídeo do imóvel'} allow="encrypted-media; picture-in-picture" referrerPolicy={youtubeReferrerPolicy} allowFullScreen loading="lazy" /></div> : null}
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
      <Kpi label="Visualizações" value={formatNumber(metrics?.view_count)} icon={<Eye />} />
      <Kpi label="Curtidas" value={formatNumber(metrics?.like_count)} icon={<ThumbsUp />} />
      <Kpi label="Descurtidas" value="Indisponível" icon={<ThumbsDown />} hint="O YouTube não divulga desde 2021" />
      <Kpi label="Comentários" value={formatNumber(metrics?.comment_count)} icon={<MessageSquare />} />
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

      {row.property ? <div className="admin-panel"><div className="panel-heading"><div><h2>Interessados neste imóvel</h2><p>Contatos e cliques reais registrados no site</p></div></div>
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
      </div> : <div className="admin-panel"><div className="panel-heading"><div><h2>Interessados</h2><p>Contatos e cliques reais registrados no site</p></div></div><p className="muted-empty ytm-leads">Para ver os interessados, cadastre o link deste vídeo em “Links de vídeo” do imóvel correspondente.</p></div>}
    </div>
  </section>
}
