// Métricas / Portais: um canal por portal imobiliário. Mostra só o que existe de verdade, separado em:
//  1) rastreado pela RDS (anúncios vinculados, situação no feed, níveis, visitas e contatos que chegaram pelo portal);
//  2) dados do próprio portal (visualizações, contatos no portal): indisponíveis até haver integração oficial.
// Nada é estimado: sem dado, aparece "—" ou "Aguardando integração".
import { useCallback, useEffect, useState } from 'react'
import { Building2, CircleAlert, Clock, Eye, Heart, Lock, MessageCircle, MousePointerClick, Sparkles, Star, TriangleAlert } from 'lucide-react'
import { getPortalListings, getPropertyInteractions, type PortalListing } from '../lib/data'
import { dfImoveisMissingFields } from '../lib/dfimoveis'
import { vrsyncMissingFields } from '../lib/vrsync'
import { wimoveisMissingFields } from '../lib/wimoveis'
import { supabase } from '../lib/supabase'
import type { IntegrationPortal, PropertyInteraction } from '../types'
import { formatNumber } from './MetricsShared'

/** Canais de portal. `origins` = códigos de origem das visitas ao site que contam para o canal. */
export const PORTAL_CHANNELS: Array<{ portal: IntegrationPortal; name: string; brands: string; origins: string[]; official: string }> = [
  {
    portal: 'olx',
    name: 'Grupo OLX',
    brands: 'OLX · ZAP Imóveis · Viva Real',
    origins: ['olx', 'zap', 'vivareal'],
    official: 'Visualizações, contatos e favoritos ficam no painel do anunciante do Grupo OLX. Para trazê-los para cá é preciso uma integração oficial autorizada pelo portal.',
  },
  {
    portal: 'wimoveis',
    name: 'Wimóveis',
    brands: 'Wimóveis',
    origins: ['wimoveis'],
    official: 'Visualizações e contatos ficam no painel do anunciante da Wimóveis. Para trazê-los para cá é preciso uma integração oficial autorizada pelo portal.',
  },
  {
    portal: 'dfimoveis',
    name: 'DF Imóveis',
    brands: 'DF Imóveis',
    origins: ['dfimoveis'],
    official: 'Visualizações e contatos ficam no painel do anunciante do DF Imóveis. Para trazê-los para cá é preciso uma integração oficial autorizada pelo portal.',
  },
]

const PERIODS: Array<[string, string]> = [['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['365', '1 ano']]

interface ChannelData {
  listings: PortalListing[]
  error: string
}

interface SiteOrigins {
  origens?: Array<{ origem: string; sessoes: number }>
}

const missingFor = (row: PortalListing) =>
  row.integration.portal === 'dfimoveis' ? dfImoveisMissingFields(row.property) : row.integration.portal === 'olx' ? vrsyncMissingFields(row.property) : wimoveisMissingFields(row.property)

function summarize(listings: PortalListing[]) {
  let inFeed = 0
  let unpublished = 0
  let incomplete = 0
  const reasons = new Map<string, number>()
  const levels = { basico: 0, destaque: 0, super_destaque: 0 }
  let updated = 0
  for (const row of listings) {
    levels[row.integration.nivel_destaque ?? 'basico']++
    updated = Math.max(updated, new Date(row.integration.atualizado_em).getTime() || 0)
    if (row.property.status !== 'PUBLICADO') {
      unpublished++
      continue
    }
    const missing = missingFor(row)
    if (missing.length) {
      incomplete++
      // "Fotos JPG (mínimo 5, há 2)" e afins: agrupa pelo nome do campo.
      for (const item of missing) {
        const reason = item.replace(/\s*\(.*\)$/, '')
        reasons.set(reason, (reasons.get(reason) ?? 0) + 1)
      }
    } else inFeed++
  }
  return { inFeed, unpublished, incomplete, levels, updated, reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4) }
}

function Stat({ label, value, icon, hint, tone }: { label: string; value: string; icon: React.ReactNode; hint?: string; tone?: 'muted' }) {
  return <div className={`pm-stat ${tone === 'muted' ? 'is-muted' : ''}`}>
    <span className="pm-stat-icon" aria-hidden="true">{icon}</span>
    <div><span className="pm-stat-label">{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}</div>
  </div>
}

export function PortalMetrics() {
  const [period, setPeriod] = useState('30')
  const [channels, setChannels] = useState<Record<string, ChannelData>>({})
  const [origins, setOrigins] = useState<Map<string, number> | null>(null)
  const [interactions, setInteractions] = useState<PropertyInteraction[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [trafficError, setTrafficError] = useState('')

  // Anúncios: independem do período.
  useEffect(() => {
    let alive = true
    void Promise.all(PORTAL_CHANNELS.map(async ({ portal }) => {
      try {
        return [portal, { listings: await getPortalListings(portal), error: '' }] as const
      } catch (reason) {
        return [portal, { listings: [], error: reason instanceof Error ? reason.message : 'Não foi possível consultar os anúncios.' }] as const
      }
    })).then((rows) => {
      if (!alive) return
      setChannels(Object.fromEntries(rows))
      setLoading(false)
    })
    return () => { alive = false }
  }, [])

  // Visitas e contatos que chegaram pelos portais, no período.
  const loadTraffic = useCallback(async () => {
    if (!supabase) { setTrafficError('O Supabase não está configurado.'); return }
    const end = new Date(Date.now() + 60_000)
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - Number(period) + 1)
    const [site, contacts] = await Promise.all([
      supabase.rpc('metricas_site', { p_inicio: start.toISOString(), p_fim: end.toISOString(), p_equipe: false }),
      getPropertyInteractions(start.toISOString()).catch(() => null),
    ])
    if (site.error) {
      setTrafficError('As visitas ao site não puderam ser consultadas agora.')
      setOrigins(null)
    } else {
      setTrafficError('')
      setOrigins(new Map(((site.data as SiteOrigins | null)?.origens ?? []).map((row) => [row.origem, row.sessoes])))
    }
    setInteractions(contacts)
  }, [period])
  useEffect(() => { void loadTraffic() }, [loadTraffic])

  return <section className="pm">
    <div className="admin-page-heading"><div><span className="eyebrow gold">MÉTRICAS</span><h1>Portais</h1><p>Um canal por portal imobiliário. Aqui aparece só o que é medido de verdade. Os números do próprio portal chegam quando houver integração oficial.</p></div></div>

    <div className="pm-legend">
      <span><i className="pm-dot is-rds" /> Rastreado pela RDS</span>
      <span><i className="pm-dot is-locked" /> Do portal: aguardando integração oficial</span>
    </div>

    <div className="sm-toolbar">
      <div className="sm-periods" role="radiogroup" aria-label="Período das visitas e contatos">{PERIODS.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={period === value} className={period === value ? 'is-active' : ''} onClick={() => setPeriod(value)}>{label}</button>)}</div>
    </div>
    {trafficError && <div className="admin-alert error-alert">{trafficError}</div>}

    <div className="pm-channels">
      {PORTAL_CHANNELS.map((channel) => {
        const data = channels[channel.portal]
        const summary = data ? summarize(data.listings) : null
        const visits = origins ? channel.origins.reduce((sum, origin) => sum + (origins.get(origin) ?? 0), 0) : null
        const fromPortal = interactions?.filter((item) => item.visit_origin && channel.origins.includes(item.visit_origin)) ?? null
        const contacts = fromPortal ? fromPortal.filter((item) => item.interaction_type !== 'whatsapp_click').length : null
        const whatsapp = fromPortal ? fromPortal.filter((item) => item.interaction_type === 'whatsapp_click').length : null
        return <article key={channel.portal} className="admin-panel pm-channel" aria-label={`Métricas do ${channel.name}`}>
          <header className="pm-channel-head">
            <div><h2>{channel.name}</h2><p>{channel.brands}</p></div>
            <span className={`pm-badge ${summary && summary.inFeed ? 'is-on' : ''}`}>{loading ? 'Consultando…' : summary && summary.inFeed ? 'Feed XML ativo' : 'Sem anúncios no feed'}</span>
          </header>

          <h3 className="pm-section"><i className="pm-dot is-rds" /> Rastreado pela RDS</h3>
          {data?.error ? <div className="admin-alert error-alert">{data.error}</div> : <div className="pm-grid">
            <Stat label="Imóveis vinculados" value={summary ? formatNumber(data!.listings.length) : '—'} icon={<Building2 size={16} />} />
            <Stat label="No feed do portal" value={summary ? formatNumber(summary.inFeed) : '—'} icon={<Sparkles size={16} />} hint="Publicados e com todos os campos que o portal exige" />
            <Stat label="Fora do feed" value={summary ? formatNumber(summary.unpublished + summary.incomplete) : '—'} icon={<TriangleAlert size={16} />} hint={summary ? `${summary.unpublished} não publicados · ${summary.incomplete} com campos faltando` : undefined} />
            <Stat label="Destaque / Super" value={summary ? `${summary.levels.destaque} / ${summary.levels.super_destaque}` : '—'} icon={<Star size={16} />} hint={summary ? `${summary.levels.basico} no Básico` : undefined} />
            <Stat label="Visitas ao site vindas do portal" value={formatNumber(visits)} icon={<MousePointerClick size={16} />} hint="Quando o visitante clica no portal e chega ao site" />
            <Stat label="Contatos / WhatsApp pelo portal" value={contacts === null ? '—' : `${contacts} / ${whatsapp}`} icon={<MessageCircle size={16} />} hint="Só os de visitas identificadas como vindas do portal" />
          </div>}
          {summary && summary.reasons.length > 0 && <p className="pm-reasons"><CircleAlert size={14} aria-hidden="true" /> O que mais tira imóveis do feed: {summary.reasons.map(([reason, count]) => `${reason} (${count})`).join(' · ')}</p>}
          {summary && summary.updated > 0 && <p className="pm-updated"><Clock size={13} aria-hidden="true" /> Último anúncio atualizado em {new Date(summary.updated).toLocaleDateString('pt-BR')}</p>}

          <h3 className="pm-section"><i className="pm-dot is-locked" /> Dados do portal</h3>
          <div className="pm-grid">
            <Stat tone="muted" label="Visualizações no portal" value="Aguardando integração" icon={<Eye size={16} />} />
            <Stat tone="muted" label="Contatos recebidos no portal" value="Aguardando integração" icon={<MessageCircle size={16} />} />
            <Stat tone="muted" label="Favoritos no portal" value="Aguardando integração" icon={<Heart size={16} />} />
          </div>
          <p className="pm-locked"><Lock size={14} aria-hidden="true" /> {channel.official} Este canal já fica pronto para receber esses números quando a autorização sair.</p>
        </article>
      })}
    </div>
  </section>
}
