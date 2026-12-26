// Peças comuns dos painéis de Métricas (YouTube, Site e, quando voltar, Instagram): abas, seletor de perfil, cartões,
// barra de "última atualização" e paginação no mesmo padrão das demais listagens do painel.
import { Building, ChevronLeft, ChevronRight, Globe, RefreshCw, Youtube } from 'lucide-react'

export const formatNumber = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('pt-BR')

export const periodOptions: Array<[string, string]> = [['all', 'Qualquer data'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias'], ['180', 'Últimos 6 meses'], ['365', 'Último ano']]
export const periodStart = (period: string) => period === 'all' ? 0 : Date.now() - Number(period) * 24 * 3600 * 1000

export type MetricsPlatform = 'youtube' | 'site' | 'portal-metrics' // | 'instagram'

export function MetricsTabs({ active, onChange }: { active: MetricsPlatform; onChange: (platform: MetricsPlatform) => void }) {
  return <div className="metrics-tabs" role="tablist" aria-label="Plataforma">
    {/* Instagram fora do ar por enquanto (conta sem vínculo nas Configurações). Para voltar, reative esta aba,
        o tipo 'instagram' acima e o <InstagramMetrics /> em AdminPage.tsx.
    <button type="button" role="tab" aria-selected={active === 'instagram'} className={active === 'instagram' ? 'is-active' : ''} onClick={() => onChange('instagram')}><Instagram size={15} /> Instagram</button> */}
    <button type="button" role="tab" aria-selected={active === 'youtube'} className={active === 'youtube' ? 'is-active' : ''} onClick={() => onChange('youtube')}><Youtube size={15} /> YouTube</button>
    <button type="button" role="tab" aria-selected={active === 'site'} className={active === 'site' ? 'is-active' : ''} onClick={() => onChange('site')}><Globe size={15} /> Site</button>
    <button type="button" role="tab" aria-selected={active === 'portal-metrics'} className={active === 'portal-metrics' ? 'is-active' : ''} onClick={() => onChange('portal-metrics')}><Building size={15} /> Portais</button>
  </div>
}

export function Kpi({ label, value, icon, hint }: { label: string; value: string; icon: React.ReactNode; hint?: string }) {
  return <div className={/\d/.test(value) || value === '—' ? 'metric-card' : 'metric-card ytm-kpi-text'}><div className="metric-head"><span>{label}</span><span className="metric-icon">{icon}</span></div><strong>{value}</strong>{hint && <small className="ytm-kpi-hint">{hint}</small>}</div>
}

/** Seletor de perfil. Com uma única opção, ela já vem escolhida (e o campo só informa qual é). */
export function ProfileSelect({ options, value, onChange }: { options: Array<[string, string]>; value: string; onChange: (value: string) => void }) {
  return <label className="metrics-profile">
    <span>Perfil</span>
    <select value={value} onChange={(event) => onChange(event.target.value)} disabled={options.length < 2} aria-label="Perfil">
      {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </label>
}

/** Sem `onSync` (administrador consultivo), mostra só a data da última atualização. */
export function SyncBar({ syncedAt, syncing, onSync, note }: { syncedAt: string | null | undefined; syncing: boolean; onSync?: () => void; note?: string }) {
  return <div className="ytm-sync">
    <span>{syncedAt ? <>Última atualização: <strong>{new Date(syncedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</strong> · atualiza sozinho a cada 6 horas</> : 'Ainda não atualizado'}{note ? <> · {note}</> : null}</span>
    {onSync && <button type="button" className="button button-outline" disabled={syncing} onClick={onSync}><RefreshCw size={14} className={syncing ? 'ytm-spin' : ''} /> {syncing ? 'Atualizando…' : 'Atualizar agora'}</button>}
  </div>
}

export function ListPagination({ total, page, pageSize, unit, onPage }: { total: number; page: number; pageSize: number; unit: string; onPage: (page: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  return <div className="report-pagination"><span>{total ? `Exibindo ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total} ${unit}` : `Nenhum item para exibir`}</span><div><button type="button" className="button button-outline" aria-label="Página anterior" disabled={page <= 1} onClick={() => onPage(Math.max(1, page - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {page} de {pageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página" disabled={page >= pageCount} onClick={() => onPage(Math.min(pageCount, page + 1))}>Próxima <ChevronRight size={15} /></button></div></div>
}
