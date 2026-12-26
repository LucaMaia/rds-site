import { useEffect, useState } from 'react'
import { Building2 } from 'lucide-react'
import { getMyOrganization, roleNames, subscriptionNames, type MyOrganization } from '../lib/organization'

/** Barra de uso de um limite do plano; sem limite mostra só o número. */
function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return <div className="org-usage">
    <div><span>{label}</span><strong>{used}{limit ? ` de ${limit}` : ''}</strong></div>
    {limit ? <div className="bar-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}><div className={`bar-fill${percent >= 90 ? ' is-near' : ''}`} style={{ width: `${percent}%` }} /></div> : <small>Sem limite no plano</small>}
  </div>
}

/** Organização, papel do usuário, plano e uso real. Some se o banco ainda não tiver a estrutura de organizações. */
export function OrganizationPlan() {
  const [org, setOrg] = useState<MyOrganization | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { getMyOrganization().then(setOrg).catch((reason: Error) => setError(reason.message)) }, [])
  if (error) return <div className="admin-alert error-alert" role="alert">{error}</div>
  if (!org) return null
  const status = org.assinatura?.status
  return <section className="admin-panel org-plan">
    <div className="panel-heading"><div><h2><Building2 size={18} /> Organização e plano</h2><p>{org.nome} · {org.tipo === 'autonomo' ? 'Corretor autônomo' : 'Imobiliária'}{org.papel ? ` · você é ${roleNames[org.papel].toLowerCase()}` : ''}</p></div>
      {org.plano && <span className={`org-plan-badge${status === 'inadimplente' || status === 'suspensa' ? ' is-alert' : ''}`}>{org.plano.nome}{status ? ` · ${subscriptionNames[status]}` : ''}</span>}</div>
    <div className="org-usage-grid">
      <Usage label="Imóveis publicados" used={org.uso.imoveis_ativos} limit={org.plano?.limite_imoveis_ativos ?? null} />
      <Usage label="Usuários" used={org.uso.usuarios} limit={org.plano?.limite_usuarios ?? null} />
      <div className="org-usage"><div><span>Imóveis cadastrados</span><strong>{org.uso.imoveis_total}</strong></div><small>Inclui rascunhos, pausados, vendidos e alugados</small></div>
    </div>
  </section>
}
