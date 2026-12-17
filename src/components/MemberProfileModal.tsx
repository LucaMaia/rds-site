import { ArrowUpRight, ChevronDown, CircleUserRound, Mail, MessageCircle, Phone } from 'lucide-react'
import type { Captor, Property, PropertyStatus } from '../types'
import { AdminModal } from './AdminModal'

/** Perfil do captador/corretor: contatos, totais por status e os imóveis dele em um acordeão. */
export function MemberProfileModal({ member, properties, statuses, statusNames, formatPrice, renderPhoto, onOpenProperty, onClose }: {
  member: Captor
  /** Só os imóveis deste integrante. */
  properties: Property[]
  statuses: PropertyStatus[]
  statusNames: Record<PropertyStatus, string>
  formatPrice: (value: number | null) => string
  renderPhoto: (property: Property) => React.ReactNode
  onOpenProperty: (property: Property) => void
  onClose: () => void
}) {
  const broker = member.name.includes('· corretor')
  const contacts = [[member.phone, Phone], [member.whatsapp, MessageCircle], [member.email, Mail]] as const
  return <AdminModal title={member.name.replace(' · corretor', '')} eyebrow="PERFIL DO INTEGRANTE" onClose={onClose}>
    <div className="member-modal-intro">
      <span className="agent-avatar">{member.photo_url ? <img src={member.photo_url} alt="" /> : <CircleUserRound size={28} />}</span>
      <div><p>{broker ? 'Corretor de atendimento' : 'Captador'} · {member.active ? 'Ativo' : 'Inativo'}</p>
        <div className="member-modal-contacts">{contacts.map(([value, Icon], index) => value ? <span key={index}><Icon size={13} aria-hidden="true" />{value}</span> : null)}</div></div>
    </div>
    <div className="member-modal-stats">{statuses.map((status) => <div key={status}><strong>{properties.filter((property) => property.status === status).length}</strong><span>{statusNames[status]}</span></div>)}</div>
    {properties.length ? <details className="member-modal-properties">
      <summary><strong>Imóveis vinculados</strong><span className="admin-count">{properties.length} {properties.length === 1 ? 'imóvel' : 'imóveis'}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
      <ul>{properties.map((property) => <li key={property.id}><button type="button" onClick={() => onOpenProperty(property)} title="Abrir imóvel">
        {renderPhoto(property)}
        <span className="member-modal-property"><strong>{property.title}</strong><small>{property.code} · {property.neighborhood}</small><span><b>{formatPrice(property.sale_price ?? property.rent_price)}</b><em className={`status-select status-${property.status.toLowerCase()} status-readonly`}>{statusNames[property.status]}</em></span></span>
        <ArrowUpRight size={16} aria-hidden="true" />
      </button></li>)}</ul>
    </details> : <p className="muted-empty">Nenhum imóvel vinculado a este integrante.</p>}
  </AdminModal>
}
