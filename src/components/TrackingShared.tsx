// Peças usadas nas duas visões do acompanhamento (painel e link do proprietário).
import { AlertTriangle, CheckCircle2, CircleDashed, Clock3, Eye, Heart, MessageCircle, MessageSquare, MousePointerClick, PlayCircle } from 'lucide-react'
import { LineChart } from './LineChart'
import { dateText, interactionsOf, portalSituations, portalStateNames, trackingPortals, youtubeTotal, type PortalState, type TrackingNumbers, type TrackingProperty } from '../lib/propertyTracking'
import '../market-history.css'
import '../property-tracking.css'

const whole = new Intl.NumberFormat('pt-BR')
export const numberText = (value: number | null | undefined) => value == null ? 'Indisponível' : whole.format(value)

export function TrackingKpi({ label, value, icon, hint }: { label: string; value: number | null | undefined; icon: React.ReactNode; hint?: string }) {
  return <div className={value == null ? 'pt-kpi is-unavailable' : 'pt-kpi'}><span className="pt-kpi-icon" aria-hidden>{icon}</span><span className="pt-kpi-label">{label}</span><strong>{numberText(value)}</strong>{hint && <small>{hint}</small>}</div>
}

/** Cartões de números. Para o proprietário, as interações aparecem só somadas (sem a origem de cada uma). */
export function TrackingKpis({ numbers, owner = false }: { numbers: TrackingNumbers; owner?: boolean }) {
  const videos = numbers.youtube
  const noVideo = videos.length ? undefined : 'Sem vídeo do imóvel no YouTube'
  const since = numbers.visualizacoes_desde ? `Contadas desde ${dateText(numbers.visualizacoes_desde)}` : undefined
  return <div className="pt-kpis">
    <TrackingKpi label="Visualizações no site" value={numbers.visualizacoes} icon={<Eye size={18} />} hint={since} />
    <TrackingKpi label="Interações" value={interactionsOf(numbers)} icon={<MousePointerClick size={18} />} hint={owner ? 'Contatos pelo WhatsApp e pelo formulário' : `${whole.format(numbers.whatsapp)} WhatsApp · ${whole.format(numbers.formulario)} formulário`} />
    <TrackingKpi label="Visualizações no YouTube" value={youtubeTotal(videos, 'visualizacoes')} icon={<PlayCircle size={18} />} hint={noVideo} />
    <TrackingKpi label="Curtidas no YouTube" value={youtubeTotal(videos, 'curtidas')} icon={<Heart size={18} />} hint={noVideo} />
    <TrackingKpi label="Comentários no YouTube" value={youtubeTotal(videos, 'comentarios')} icon={<MessageSquare size={18} />} hint={noVideo} />
  </div>
}

export function TrackingChart({ numbers }: { numbers: TrackingNumbers }) {
  return <LineChart label="Visualizações e interações por dia" format={(value) => whole.format(value)} fromZero empty="Ainda não há dias suficientes para o gráfico."
    series={[
      { name: 'Visualizações', points: numbers.serie.map((item) => ({ day: item.dia, value: item.visualizacoes })) },
      { name: 'Interações', points: numbers.serie.map((item) => ({ day: item.dia, value: item.interacoes })) },
    ]} />
}

const stateIcons: Record<PortalState, React.ReactNode> = {
  publicado: <CheckCircle2 size={15} />, pendente: <Clock3 size={15} />, erro: <AlertTriangle size={15} />, nao_publicado: <CircleDashed size={15} />,
}
export function PortalStatusChip({ state }: { state: PortalState }) {
  return <span className={`pt-chip pt-chip-${state}`}>{stateIcons[state]}{portalStateNames[state]}</span>
}

/** Situação real em cada portal. showMissing: lista o que falta (só no painel). */
export function TrackingPortals({ property, showMissing = false }: { property: TrackingProperty; showMissing?: boolean }) {
  const situations = portalSituations(property)
  return <ul className="pt-portals">{trackingPortals.map((portal) => {
    const situation = situations.find((item) => item.portal === portal.portal)!
    return <li key={portal.portal} className={`pt-portal is-${situation.state}`}>
      <img src={portal.logo} alt="" width={44} height={44} />
      <div><strong>{portal.name}</strong><span>{portal.detail}</span>{showMissing && <small>{situation.reason}{situation.since && situation.state !== 'nao_publicado' ? ` Enviado desde ${dateText(situation.since)}.` : ''}</small>}
        {showMissing && situation.missing.length > 0 && <ul className="pt-missing">{situation.missing.map((item) => <li key={item}>{item}</li>)}</ul>}</div>
      <PortalStatusChip state={situation.state} />
    </li>
  })}</ul>
}

export function TrackingTimeline({ items, empty }: { items: Array<{ key: string; date: string; label: string; extra?: string | null }>; empty: string }) {
  if (!items.length) return <p className="pt-empty"><MessageCircle size={16} />{empty}</p>
  return <ol className="pt-timeline">{items.map((item) => <li key={item.key}><time>{dateText(item.date)}</time><span>{item.label}</span>{item.extra && <b>{item.extra}</b>}</li>)}</ol>
}
