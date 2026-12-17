// Métricas do Instagram por perfil (conta conectada), sem misturar contas.
// Vídeos (Reels e vídeos do feed) da conta escolhida, com os indicadores que a API oficial da Meta devolver:
// visualizações, alcance, curtidas, comentários, compartilhamentos, salvamentos e interações totais.
// Indicador que a Meta não fornece para um vídeo não aparece (nunca vira zero nem estimativa).
// Os números vêm do banco (social_media_items), atualizado a cada 6 horas e pelo botão "Atualizar agora".
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowUpRight, Bookmark, Eye, Heart, Instagram, MessageSquare, PlaySquare, Radar, Search, Share2, Users } from 'lucide-react'
import type { SocialMediaItem } from '../types'
import { FilterBox } from './FilterBox'
import { Kpi, ListPagination, ProfileSelect, SyncBar, formatNumber, periodOptions, periodStart } from './MetricsShared'
import { getSocialItems, getSocialProfiles, syncSocialProfile, type SocialProfile } from '../lib/socialMetrics'

const PAGE_SIZE = 5
type MetricKey = keyof SocialMediaItem['metrics']
const metricInfo: Array<[MetricKey, string, React.ReactNode]> = [
  ['views', 'Visualizações', <Eye size={13} key="views" />],
  ['reach', 'Alcance', <Radar size={13} key="reach" />],
  ['likes', 'Curtidas', <Heart size={13} key="likes" />],
  ['comments', 'Comentários', <MessageSquare size={13} key="comments" />],
  ['shares', 'Compartilhamentos', <Share2 size={13} key="shares" />],
  ['saved', 'Salvamentos', <Bookmark size={13} key="saved" />],
  ['total_interactions', 'Interações totais', <Activity size={13} key="total" />],
]
const productNames: Record<string, string> = { REELS: 'Reels', FEED: 'Vídeo do feed', STORY: 'Story' }
const normalize = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLocaleLowerCase('pt-BR')

export function InstagramMetrics({ readOnly = false }: { readOnly?: boolean }) {
  const [profiles, setProfiles] = useState<SocialProfile[] | null>(null)
  const [profileId, setProfileId] = useState('')
  const [items, setItems] = useState<SocialMediaItem[] | null>(null)
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [version, setVersion] = useState(0)
  const [caption, setCaption] = useState('')
  const [period, setPeriod] = useState('all')
  const [sort, setSort] = useState<'date' | 'views' | 'likes'>('date')
  const [page, setPage] = useState(1)

  useEffect(() => {
    let active = true
    getSocialProfiles('instagram')
      .then((list) => {
        if (!active) return
        setProfiles(list)
        setProfileId((current) => list.some((profile) => profile.channel.id === current) ? current : list[0]?.channel.id ?? '')
      })
      .catch((reason: unknown) => { if (active) { setProfiles([]); setError(reason instanceof Error ? reason.message : 'Não foi possível carregar os perfis.') } })
    return () => { active = false }
  }, [version])

  // Ao trocar de perfil, limpa antes de buscar: nunca mostra números da conta anterior.
  useEffect(() => {
    setItems(null)
    if (!profileId) return
    let active = true
    getSocialItems(profileId).then((data) => { if (active) setItems(data) }).catch((reason: unknown) => { if (active) { setItems([]); setError(reason instanceof Error ? reason.message : 'Não foi possível carregar os vídeos.') } })
    return () => { active = false }
  }, [profileId, version])

  const profile = profiles?.find((item) => item.channel.id === profileId) ?? null
  const list = items ?? []
  // Só os indicadores que a Meta devolveu em pelo menos um vídeo deste perfil.
  const available = metricInfo.filter(([key]) => list.some((item) => item.metrics[key] !== undefined))
  const total = (key: MetricKey) => list.reduce((sum, item) => sum + (item.metrics[key] ?? 0), 0)
  const has = (key: MetricKey) => available.some(([name]) => name === key)

  const filtered = useMemo(() => {
    const since = periodStart(period)
    const term = normalize(caption)
    return list.filter((item) => (!term || normalize(item.title).includes(term)) && (!since || (item.published_at && new Date(item.published_at).getTime() >= since)))
      .sort((a, b) => sort === 'views' ? (b.metrics.views ?? -1) - (a.metrics.views ?? -1)
        : sort === 'likes' ? (b.metrics.likes ?? -1) - (a.metrics.likes ?? -1)
          : (b.published_at ?? '').localeCompare(a.published_at ?? ''))
  }, [list, caption, period, sort])
  useEffect(() => { setPage(1) }, [caption, period, sort, profileId])
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const hasFilters = Boolean(caption.trim()) || period !== 'all'

  async function sync() {
    if (!profile) return
    setSyncing(true); setError('')
    try {
      await syncSocialProfile(profile.channel.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar as métricas.')
    } finally { setSyncing(false); setVersion((current) => current + 1) }
  }

  const options: Array<[string, string]> = (profiles ?? []).map((item) => [item.channel.id, `${item.slot === 'segundo' ? 'Perfil 2' : 'Perfil 1'} – ${item.channel.account_name ?? item.channel.name}`])
  const problem = profile?.sync && profile.sync.status !== 'ok' ? profile.sync.error_message : null
  const notConnected = profile && profile.channel.status !== 'conectado'

  return <section className="ytm igm">
    <div className="admin-page-heading"><div><span className="eyebrow gold">DESEMPENHO DOS VÍDEOS</span><h1>Métricas do Instagram</h1><p>Escolha a conta e acompanhe os Reels e vídeos publicados, com os números fornecidos pela Meta.</p></div></div>
    {profiles === null ? <div className="admin-loading-inline"><span className="spinner" />Carregando perfis…</div>
      : !profiles.length ? <div className="admin-panel metrics-empty"><Instagram size={26} /><h2>Nenhuma conta do Instagram conectada</h2><p>Conecte a conta profissional da imobiliária (e, se quiser, uma segunda conta) para acompanhar as métricas dos vídeos.</p>{!readOnly && <Link className="button button-dark" to="/admin?view=settings">Ir para Configurações → Instagram</Link>}{error && <div className="admin-alert error-alert">{error}</div>}</div>
        : <>
          <div className="metrics-toolbar"><ProfileSelect options={options} value={profileId} onChange={(value) => { setProfileId(value); setError('') }} /><SyncBar syncedAt={profile?.sync?.synced_at} syncing={syncing} onSync={readOnly ? undefined : () => void sync()} /></div>
          {notConnected && <div className="admin-alert error-alert">Esta conta está {profile.channel.status === 'expirado' ? 'com o acesso expirado' : 'com problema de conexão'}. {readOnly ? 'O administrador geral precisa reconectá-la' : <>Reconecte em <Link to="/admin?view=settings">Configurações → Instagram</Link></>}; os números abaixo são da última atualização.</div>}
          {error && <div className="admin-alert error-alert">{error}</div>}
          {problem && !notConnected && <div className="admin-alert error-alert">{problem}</div>}
          {items === null ? <div className="admin-loading-inline"><span className="spinner" />Carregando vídeos…</div> : <>
            <div className="metric-grid ytm-kpis">
              <Kpi label="Seguidores" value={formatNumber(profile?.sync?.account_metrics.followers)} icon={<Users />} hint={profile?.sync?.account_metrics.posts != null ? `${formatNumber(profile.sync.account_metrics.posts)} publicações na conta` : undefined} />
              <Kpi label="Vídeos" value={formatNumber(list.length)} icon={<PlaySquare />} />
              {has('views') && <Kpi label="Visualizações" value={formatNumber(total('views'))} icon={<Eye />} hint="Soma dos vídeos" />}
              {has('reach') && <Kpi label="Alcance" value={formatNumber(total('reach'))} icon={<Radar />} hint="Soma do alcance de cada vídeo" />}
              {has('total_interactions') ? <Kpi label="Interações" value={formatNumber(total('total_interactions'))} icon={<Activity />} hint="Soma dos vídeos" />
                : has('likes') ? <Kpi label="Curtidas" value={formatNumber(total('likes'))} icon={<Heart />} /> : null}
            </div>

            <div className="admin-panel listing-panel">
              <FilterBox activeCount={[caption.trim(), period !== 'all'].filter(Boolean).length} resultLabel={`Ver ${filtered.length} ${filtered.length === 1 ? 'vídeo' : 'vídeos'}`}><div className="admin-filters ytm-filters igm-filters">
                <label className="admin-search property-search-name"><Search size={16} /><input value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Legenda" aria-label="Legenda" /></label>
                <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Período de publicação">{periodOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} aria-label="Ordenar por"><option value="date">Mais recentes</option><option value="views">Mais visualizações</option><option value="likes">Mais curtidas</option></select>
                <button type="button" className="clear-button" disabled={!hasFilters} onClick={() => { setCaption(''); setPeriod('all') }}>Limpar filtros</button>
              </div></FilterBox>
              <div className="listing-count">{filtered.length} {filtered.length === 1 ? 'vídeo' : 'vídeos'}</div>
              <div className="ytm-list">
                {pageItems.map((item) => <a key={item.id} className="ytm-row igm-row" href={item.permalink ?? undefined} target="_blank" rel="noreferrer">
                  <span className="ytm-thumb">{item.thumbnail_url ? <img src={item.thumbnail_url} alt="" loading="lazy" /> : <Instagram size={18} />}</span>
                  <span className="ytm-row-main">
                    <strong>{item.title?.trim() || 'Sem legenda'}</strong>
                    <small>{item.published_at ? `Publicado em ${new Date(item.published_at).toLocaleDateString('pt-BR')}` : 'Data indisponível'} · {productNames[item.media_type ?? ''] ?? 'Vídeo'}</small>
                    {item.error_message && <small className="igm-note">{item.error_message}</small>}
                  </span>
                  <span className="ytm-stats igm-stats">
                    {metricInfo.filter(([key]) => item.metrics[key] !== undefined).map(([key, label, icon]) => <span key={key} title={label}>{icon} {formatNumber(item.metrics[key])}</span>)}
                    {!Object.keys(item.metrics).length && <span>Sem indicadores da Meta</span>}
                  </span>
                  <span className="ytm-link" aria-hidden="true"><ArrowUpRight size={15} /></span>
                </a>)}
                {!filtered.length && <div className="table-empty">{list.length ? 'Nenhum vídeo com esses filtros.' : 'Esta conta ainda não tem vídeos publicados (ou a primeira atualização ainda não rodou: clique em “Atualizar agora”).'}</div>}
              </div>
              <ListPagination total={filtered.length} page={currentPage} pageSize={PAGE_SIZE} unit="vídeos" onPage={setPage} />
            </div>
            {available.length > 0 && <p className="integration-notice ytm-notice">Indicadores disponíveis nesta conta: {available.map(([, label]) => label.toLowerCase()).join(', ')}. Números da API oficial do Instagram (Meta), só de vídeos e Reels; o que a Meta não fornece não aparece. O alcance somado pode contar a mesma pessoa em vídeos diferentes.</p>}
          </>}
        </>}
  </section>
}
