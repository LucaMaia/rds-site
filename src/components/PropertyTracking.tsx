// Central de Acompanhamento (painel): só para administradores com edição. O banco confere a permissão de novo em cada chamada.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Eye, CalendarCheck, Check, Copy, ExternalLink, FileText, Handshake, History, LayoutGrid, Link2, Pencil, Plus, Share2, Trash2, BarChart3, Globe } from 'lucide-react'
import { confirmAction } from './ConfirmDialog'
import { AdminModal } from './AdminModal'
import { TrackingChart, TrackingKpis, TrackingPortals, TrackingTimeline, numberText } from './TrackingShared'
import { OwnerTrackingView } from './OwnerTrackingView'
import { localDay } from '../lib/marketHistory'
import { statusNames } from '../shared'
import {
  daysSince, dateText, deleteProposal, deleteVisit, generateOwnerLink, getAdminTracking, getOwnerLink, getTrackingLog, listProposals, listVisits,
  ownerLinkUrl, proposalMoney, saveProposal, saveVisit, type AdminTracking, type OwnerLink, type OwnerTracking, type Proposal, type ProposalInput, type TrackingLogEntry, type Visit, type VisitInput,
} from '../lib/propertyTracking'

type Tab = 'resumo' | 'propostas' | 'visitas' | 'metricas' | 'portais' | 'historico'
const tabs: Array<[Tab, string, React.ReactNode]> = [
  ['resumo', 'Resumo', <LayoutGrid size={15} />], ['propostas', 'Propostas', <Handshake size={15} />], ['visitas', 'Visitas', <CalendarCheck size={15} />],
  ['metricas', 'Métricas', <BarChart3 size={15} />], ['portais', 'Portais', <Globe size={15} />], ['historico', 'Histórico', <History size={15} />],
]
const interactionNames = { whatsapp_click: 'Clique no WhatsApp', contact_received: 'Contato pelo formulário', email_sent: 'E-mail entregue à equipe' }
const recordNames = { proposta: 'Proposta', visita: 'Visita', link: 'Link do proprietário' }
const actionNames = { criado: 'registrada', alterado: 'alterada', excluido: 'excluída', revogado: 'revogado' }

/** canManage = administrador com edição: exclui propostas e visitas e gera o link, se faltar.
 *  O consultor (canManage false) vê tudo, cadastra e edita propostas e visitas e copia o link. O banco aplica as mesmas regras. */
export default function PropertyTracking({ propertyId, onBack, onEdit, onView, canManage }: { propertyId: string; onBack: () => void; onEdit?: () => void; onView?: () => void; canManage: boolean }) {
  const [tab, setTab] = useState<Tab>('resumo')
  const [data, setData] = useState<AdminTracking | null>(null)
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [visits, setVisits] = useState<Visit[]>([])
  const [link, setLink] = useState<OwnerLink | null>(null)
  const [log, setLog] = useState<TrackingLogEntry[]>([])
  const [period, setPeriod] = useState<{ from: string; to: string }>({ from: '', to: '' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [editingProposal, setEditingProposal] = useState<Proposal | 'new' | null>(null)
  const [editingVisit, setEditingVisit] = useState<Visit | 'new' | null>(null)
  const [copied, setCopied] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  const loadRecords = useCallback(async () => {
    const [nextProposals, nextVisits, nextLink, nextLog] = await Promise.all([listProposals(propertyId), listVisits(propertyId), getOwnerLink(propertyId), getTrackingLog(propertyId)])
    setProposals(nextProposals); setVisits(nextVisits); setLink(nextLink); setLog(nextLog)
  }, [propertyId])
  const loadNumbers = useCallback(async () => {
    setData(await getAdminTracking(propertyId, period.from || undefined, period.to || undefined))
  }, [propertyId, period])

  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    Promise.all([loadNumbers(), loadRecords()]).catch((reason: Error) => { if (active) setError(reason.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [loadNumbers, loadRecords])

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true); setError(''); setNotice('')
    try { await action(); await loadRecords(); setNotice(done) } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
  }

  const property = data?.imovel
  const days = daysSince(property?.anunciado_desde ?? null)
  const sortedVisits = useMemo(() => [...visits].sort((a, b) => a.visitada_em.localeCompare(b.visitada_em) || a.criado_em.localeCompare(b.criado_em)), [visits])

  if (loading && !data) return <div className="admin-loading-inline"><span className="spinner" />Abrindo o acompanhamento...</div>
  if (!property || !data) return <section className="pt-root"><button type="button" className="back-button" onClick={onBack}><ArrowLeft size={15} /> Todos os imóveis</button><div className="admin-alert error-alert" role="alert">{error || 'Imóvel não encontrado.'}</div></section>

  return <section className="pt-root pt-admin">
    <div className="admin-page-heading pt-heading">
      <div><button type="button" className="back-button" onClick={onBack}><ArrowLeft size={15} /> Todos os imóveis</button>
        <span className="eyebrow gold">CENTRAL DE ACOMPANHAMENTO</span><h1>{property.title}</h1>
        <p>{property.code} · {property.type} · {property.neighborhood}, {property.city} · <span className={`pt-status pt-status-${property.status.toLowerCase()}`}>{statusNames[property.status]}</span></p></div>
      <div className="pt-heading-actions">{onEdit && <button type="button" className="button button-light" onClick={onEdit}><Pencil size={15} /> Editar imóvel</button>}{onView && <button type="button" className="button button-light" onClick={onView}><ExternalLink size={15} /> Ver imóvel</button>}</div>
    </div>
    <div className="pt-tabs" role="tablist" aria-label="Seções do acompanhamento">{tabs.map(([id, label, icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{icon}{label}{id === 'propostas' ? <em>{proposals.length}</em> : id === 'visitas' ? <em>{visits.length}</em> : null}</button>)}</div>
    {error && <div className="admin-alert error-alert" role="alert">{error}</div>}
    {notice && <div className="admin-alert success-alert" role="status">{notice}</div>}

    {tab === 'resumo' && <>
      <div className="pt-period-line"><span>Anunciado desde <b>{property.anunciado_desde ? dateText(property.anunciado_desde) : 'ainda não publicado'}</b></span>{days != null && <span>Tempo de anúncio <b>{days} {days === 1 ? 'dia' : 'dias'}</b></span>}<span>Números de <b>{dateText(data.numeros.periodo.de)}</b> a <b>{dateText(data.numeros.periodo.ate)}</b></span></div>
      <TrackingKpis numbers={data.numeros} />
      <div className="pt-kpis pt-kpis-small"><div className="pt-kpi"><span className="pt-kpi-label">Propostas</span><strong>{proposals.length}</strong></div><div className="pt-kpi"><span className="pt-kpi-label">Visitas</span><strong>{visits.length}</strong></div></div>
      <ShareCard link={link} busy={busy} copied={copied} canManage={canManage} onPreview={() => setPreviewOpen(true)}
        onGenerate={() => void run(() => generateOwnerLink(propertyId), 'Link criado. Copie e envie ao proprietário.')}
        onCopy={async () => { if (!link) return; try { await navigator.clipboard.writeText(ownerLinkUrl(link.token)); setCopied(true); window.setTimeout(() => setCopied(false), 2000) } catch { setError('Não foi possível copiar. Selecione o link e copie manualmente.') } }} />
    </>}

    {tab === 'propostas' && <div className="admin-panel pt-panel">
      <div className="pt-panel-head"><div><h2>Propostas</h2><p>{proposals.length} {proposals.length === 1 ? 'proposta registrada' : 'propostas registradas'}. O proprietário vê só a data e, se você marcar, o valor.</p></div><button type="button" className="button button-dark" onClick={() => setEditingProposal('new')}><Plus size={15} /> Nova proposta</button></div>
      {proposals.length ? <div className="table-scroll"><table className="property-table stack-on-mobile pt-table"><thead><tr><th>Data da proposta</th><th>Interessado</th><th>Valor</th><th>Observações</th><th>Registrada em</th><th aria-label="Ações" /></tr></thead><tbody>
        {proposals.map((item) => <tr key={item.id}><td data-label="Data">{dateText(item.recebida_em)}</td><td data-label="Interessado">{item.interessado}</td><td data-label="Valor">{proposalMoney(item.valor)}{item.mostrar_valor && <small className="pt-flag">Visível ao proprietário</small>}</td><td data-label="Observações" className="pt-notes">{item.observacoes || '—'}</td><td data-label="Registrada em">{dateText(item.criado_em)}{item.atualizado_em && <small>Alterada em {dateText(item.atualizado_em)}</small>}</td>
          <td><div className="table-actions"><button type="button" className="icon-button" onClick={() => setEditingProposal(item)} aria-label={`Editar proposta de ${item.interessado}`}><Pencil size={15} /></button>{canManage && <button type="button" className="icon-button danger" disabled={busy} aria-label={`Excluir proposta de ${item.interessado}`} onClick={async () => { if (await confirmAction({ title: 'Excluir proposta?', message: `A proposta de ${item.interessado} (${dateText(item.recebida_em)}) será excluída. A exclusão fica registrada no histórico.`, confirmLabel: 'Excluir', tone: 'danger' })) void run(() => deleteProposal(propertyId, item.id), 'Proposta excluída.') }}><Trash2 size={15} /></button>}</div></td></tr>)}
      </tbody></table></div> : <p className="pt-empty"><Handshake size={16} />Nenhuma proposta registrada ainda.</p>}
    </div>}

    {tab === 'visitas' && <div className="admin-panel pt-panel">
      <div className="pt-panel-head"><div><h2>Visitas</h2><p>Total: {visits.length} {visits.length === 1 ? 'visita' : 'visitas'}, em ordem de data. O proprietário vê só a data.</p></div><button type="button" className="button button-dark" onClick={() => setEditingVisit('new')}><Plus size={15} /> Nova visita</button></div>
      {sortedVisits.length ? <div className="table-scroll"><table className="property-table stack-on-mobile pt-table"><thead><tr><th>Data da visita</th><th>Interessado</th><th>Observações</th><th>Registrada em</th><th aria-label="Ações" /></tr></thead><tbody>
        {sortedVisits.map((item) => <tr key={item.id}><td data-label="Data">{dateText(item.visitada_em)}</td><td data-label="Interessado">{item.interessado}</td><td data-label="Observações" className="pt-notes">{item.observacoes || '—'}</td><td data-label="Registrada em">{dateText(item.criado_em)}</td>
          <td><div className="table-actions"><button type="button" className="icon-button" onClick={() => setEditingVisit(item)} aria-label={`Editar visita de ${item.interessado}`}><Pencil size={15} /></button>{canManage && <button type="button" className="icon-button danger" disabled={busy} aria-label={`Excluir visita de ${item.interessado}`} onClick={async () => { if (await confirmAction({ title: 'Excluir visita?', message: `A visita de ${item.interessado} (${dateText(item.visitada_em)}) será excluída. A exclusão fica registrada no histórico.`, confirmLabel: 'Excluir', tone: 'danger' })) void run(() => deleteVisit(propertyId, item.id), 'Visita excluída.') }}><Trash2 size={15} /></button>}</div></td></tr>)}
      </tbody></table></div> : <p className="pt-empty"><CalendarCheck size={16} />Nenhuma visita registrada ainda.</p>}
    </div>}

    {tab === 'metricas' && <>
      <div className="admin-panel pt-panel pt-filters">
        <label>De<input type="date" value={period.from || data.numeros.periodo.de} max={period.to || localDay()} onChange={(event) => setPeriod((current) => ({ ...current, from: event.target.value }))} /></label>
        <label>Até<input type="date" value={period.to || data.numeros.periodo.ate} max={localDay()} onChange={(event) => setPeriod((current) => ({ ...current, to: event.target.value }))} /></label>
        <div className="pt-presets">{[[7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([size, label]) => <button key={size} type="button" onClick={() => setPeriod({ from: localDay(Number(size) - 1), to: localDay() })}>{label}</button>)}<button type="button" onClick={() => setPeriod({ from: '', to: '' })}>Desde o anúncio</button></div>
        {loading && <span className="spinner" aria-label="Atualizando" />}
      </div>
      <TrackingKpis numbers={data.numeros} />
      <div className="admin-panel pt-panel"><div className="pt-panel-head"><div><h2>Visualizações e interações por dia</h2><p>Interações = cliques no WhatsApp + contatos pelo formulário. {data.numeros.emails_entregues} e-mails de contato entregues à equipe no período.</p></div></div><TrackingChart numbers={data.numeros} /></div>
      <div className="admin-panel pt-panel"><div className="pt-panel-head"><div><h2>YouTube</h2><p>Números da última sincronização das métricas do YouTube. Não dependem do período.</p></div></div>
        {data.numeros.youtube.length ? <ul className="pt-videos">{data.numeros.youtube.map((video) => <li key={video.video_id}>{video.miniatura ? <img src={video.miniatura} alt="" loading="lazy" /> : <span className="pt-video-blank" />}<div><a href={`https://www.youtube.com/watch?v=${video.video_id}`} target="_blank" rel="noreferrer">{video.titulo || video.video_id} <ExternalLink size={12} /></a>
          {video.disponivel ? <p>{numberText(video.visualizacoes)} visualizações · {numberText(video.curtidas)} curtidas · {numberText(video.comentarios)} comentários</p> : <p>Métricas indisponíveis (vídeo ainda não sincronizado ou fora do ar).</p>}
          {video.atualizado_em && <small>Atualizado em {dateText(video.atualizado_em)}</small>}</div></li>)}</ul> : <p className="pt-empty"><FileText size={16} />Este imóvel não tem vídeo no YouTube.</p>}
      </div>
      <div className="admin-panel pt-panel"><div className="pt-panel-head"><div><h2>Detalhe das interações</h2><p>Visível só para administradores. O proprietário vê apenas o total.</p></div></div>
        {data.interacoes.length ? <div className="table-scroll"><table className="property-table stack-on-mobile pt-table"><thead><tr><th>Quando</th><th>Tipo</th><th>Nome</th><th>Contato</th><th>Origem</th></tr></thead><tbody>
          {data.interacoes.map((item) => <tr key={item.id}><td data-label="Quando">{new Date(item.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}</td><td data-label="Tipo">{interactionNames[item.tipo]}</td><td data-label="Nome">{item.nome || '—'}</td><td data-label="Contato">{[item.telefone, item.email].filter(Boolean).join(' · ') || '—'}</td><td data-label="Origem">{item.origem || '—'}</td></tr>)}
        </tbody></table></div> : <p className="pt-empty"><FileText size={16} />Nenhuma interação no período.</p>}
      </div>
    </>}

    {tab === 'portais' && <div className="admin-panel pt-panel"><div className="pt-panel-head"><div><h2>Portais de publicação</h2><p>Situação calculada com as mesmas regras que montam os arquivos enviados aos portais. Recusas feitas pelo próprio portal não chegam até aqui.</p></div></div><TrackingPortals property={property} showMissing /></div>}

    {tab === 'historico' && <div className="admin-panel pt-panel"><div className="pt-panel-head"><div><h2>Histórico do acompanhamento</h2><p>Tudo o que foi registrado, alterado ou excluído neste imóvel.</p></div></div>
      <TrackingTimeline empty="Nada registrado ainda." items={log.map((entry) => {
        const row = (entry.depois ?? entry.antes ?? {}) as Record<string, string>
        const when = row.recebida_em || row.visitada_em
        return { key: String(entry.id), date: entry.criado_em, label: `${recordNames[entry.registro]} ${actionNames[entry.acao]}${entry.registro === 'link' && entry.acao === 'criado' ? ' (criado)' : ''}`, extra: entry.registro === 'link' ? null : `${row.interessado ?? ''}${when ? ` · ${dateText(when)}` : ''}` }
      })} />
    </div>}

    {previewOpen && <OwnerPreview propertyId={propertyId} proposals={proposals} visits={visits} onClose={() => setPreviewOpen(false)} />}
    {editingProposal && <ProposalForm proposal={editingProposal === 'new' ? null : editingProposal} onClose={() => setEditingProposal(null)} onSave={async (input) => { await saveProposal(propertyId, input, editingProposal === 'new' ? undefined : editingProposal.id); setEditingProposal(null); await loadRecords(); setNotice('Proposta salva.') }} />}
    {editingVisit && <VisitForm visit={editingVisit === 'new' ? null : editingVisit} onClose={() => setEditingVisit(null)} onSave={async (input) => { await saveVisit(propertyId, input, editingVisit === 'new' ? undefined : editingVisit.id); setEditingVisit(null); await loadRecords(); setNotice('Visita salva.') }} />}
  </section>
}

function ShareCard({ link, busy, copied, canManage, onGenerate, onCopy, onPreview }: { link: OwnerLink | null; busy: boolean; copied: boolean; canManage: boolean; onGenerate: () => void; onCopy: () => void; onPreview: () => void }) {
  return <div className="admin-panel pt-panel pt-share">
    <div className="pt-panel-head"><div><h2><Share2 size={18} /> Compartilhar acompanhamento</h2><p>Link individual para o proprietário, sem senha e só para consulta: mostra fotos, números, datas de propostas e visitas e os portais. Nunca mostra nomes, contatos ou observações. Vale enquanto o imóvel estiver cadastrado, mesmo pausado, vendido ou alugado, e deixa de existir quando o imóvel é excluído.</p></div></div>
    {link ? <>
      <div className="pt-share-link"><input readOnly value={ownerLinkUrl(link.token)} onFocus={(event) => event.target.select()} aria-label="Link do proprietário" /><button type="button" className="button button-dark" onClick={onCopy}>{copied ? <><Check size={15} /> Copiado</> : <><Copy size={15} /> Copiar link</>}</button></div>
      <p className="pt-share-meta">Criado em {dateText(link.criado_em)} · aberto {link.acessos} {link.acessos === 1 ? 'vez' : 'vezes'}{link.ultimo_acesso_em ? ` · último acesso em ${dateText(link.ultimo_acesso_em)}` : ''}</p>
      <div className="pt-share-actions"><button type="button" className="button button-light" onClick={onPreview}><Eye size={15} /> Ver como o proprietário</button></div>
    </> : canManage ? <button type="button" className="button button-dark" disabled={busy} onClick={onGenerate}><Link2 size={15} /> Gerar link do proprietário</button> : <p className="pt-empty"><Link2 size={16} />Este imóvel está sem link ativo. Peça a um administrador para gerar um novo.</p>}
  </div>
}

/** Prévia do que o proprietário vê, numa modal: o administrador continua no acompanhamento.
 *  Monta os mesmos dados da página do link (desde o anúncio, só datas e valores liberados), sem contar um acesso ao link. */
function OwnerPreview({ propertyId, proposals, visits, onClose }: { propertyId: string; proposals: Proposal[]; visits: Visit[]; onClose: () => void }) {
  const [tracking, setTracking] = useState<AdminTracking | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setError('')
    getAdminTracking(propertyId).then((result) => { if (active) setTracking(result) }).catch((reason: Error) => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [propertyId, attempt])
  const data: OwnerTracking | null = tracking && {
    imovel: tracking.imovel,
    numeros: tracking.numeros,
    propostas: [...proposals].sort((a, b) => a.recebida_em.localeCompare(b.recebida_em) || a.criado_em.localeCompare(b.criado_em)).map((item) => ({ data: item.recebida_em, valor: item.mostrar_valor ? item.valor : null })),
    visitas: [...visits].sort((a, b) => a.visitada_em.localeCompare(b.visitada_em) || a.criado_em.localeCompare(b.criado_em)).map((item) => ({ data: item.visitada_em })),
    gerado_em: new Date().toISOString(),
  }
  return <AdminModal className="owner-preview-modal" eyebrow="PRÉVIA · VISÃO DO PROPRIETÁRIO" title="Como o proprietário vê este imóvel" onClose={onClose}>
    {error ? <div className="admin-alert error-alert" role="alert">{error} <button type="button" className="button button-light" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</button></div>
      : !data ? <div className="admin-loading-inline"><span className="spinner" />Carregando a prévia...</div>
      : <div className="pt-root ot-page owner-preview"><OwnerTrackingView data={data} /></div>}
    <div className="owner-preview-actions"><button type="button" className="button button-dark" onClick={onClose}><ArrowLeft size={15} /> Voltar ao acompanhamento</button></div>
  </AdminModal>
}

function FormError({ message }: { message: string }) { return message ? <div className="admin-alert error-alert" role="alert">{message}</div> : null }

function ProposalForm({ proposal, onClose, onSave }: { proposal: Proposal | null; onClose: () => void; onSave: (input: ProposalInput) => Promise<void> }) {
  const [values, setValues] = useState({ recebida_em: proposal?.recebida_em ?? localDay(), interessado: proposal?.interessado ?? '', valor: proposal ? proposal.valor.toLocaleString('pt-BR') : '', mostrar_valor: proposal?.mostrar_valor ?? false, observacoes: proposal?.observacoes ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const valor = Number(values.valor.replace(/\./g, '').replace(',', '.'))
    if (!values.interessado.trim()) return setError('Informe o nome do interessado.')
    if (!Number.isFinite(valor) || valor <= 0) return setError('Informe um valor maior que zero.')
    setSaving(true); setError('')
    try { await onSave({ ...values, valor }) } catch (reason) { setError((reason as Error).message); setSaving(false) }
  }
  return <AdminModal eyebrow="ACOMPANHAMENTO" title={proposal ? 'Editar proposta' : 'Nova proposta'} onClose={onClose}>
    <form className="pt-form" onSubmit={submit}>
      <label className="admin-field">Data da proposta<input type="date" required max={localDay()} value={values.recebida_em} onChange={(event) => setValues({ ...values, recebida_em: event.target.value })} /></label>
      <label className="admin-field">Nome do interessado<input required maxLength={200} value={values.interessado} onChange={(event) => setValues({ ...values, interessado: event.target.value })} /></label>
      <label className="admin-field">Valor da proposta (R$)<input required inputMode="decimal" placeholder="Ex.: 650.000" value={values.valor} onChange={(event) => setValues({ ...values, valor: event.target.value })} /></label>
      <label className="pt-check"><input type="checkbox" checked={values.mostrar_valor} onChange={(event) => setValues({ ...values, mostrar_valor: event.target.checked })} /> Mostrar o valor ao proprietário</label>
      <label className="admin-field">Observações internas<textarea rows={4} maxLength={4000} value={values.observacoes} onChange={(event) => setValues({ ...values, observacoes: event.target.value })} /><small>Nunca aparecem para o proprietário.</small></label>
      <FormError message={error} />
      <div className="pt-form-actions"><button type="button" className="button button-light" onClick={onClose}>Cancelar</button><button type="submit" className="button button-dark" disabled={saving}>{saving ? 'Salvando...' : 'Salvar proposta'}</button></div>
    </form>
  </AdminModal>
}

function VisitForm({ visit, onClose, onSave }: { visit: Visit | null; onClose: () => void; onSave: (input: VisitInput) => Promise<void> }) {
  const [values, setValues] = useState({ visitada_em: visit?.visitada_em ?? localDay(), interessado: visit?.interessado ?? '', observacoes: visit?.observacoes ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!values.interessado.trim()) return setError('Informe o nome do interessado.')
    setSaving(true); setError('')
    try { await onSave(values) } catch (reason) { setError((reason as Error).message); setSaving(false) }
  }
  return <AdminModal eyebrow="ACOMPANHAMENTO" title={visit ? 'Editar visita' : 'Nova visita'} onClose={onClose}>
    <form className="pt-form" onSubmit={submit}>
      <label className="admin-field">Data da visita<input type="date" required value={values.visitada_em} onChange={(event) => setValues({ ...values, visitada_em: event.target.value })} /></label>
      <label className="admin-field">Nome do interessado<input required maxLength={200} value={values.interessado} onChange={(event) => setValues({ ...values, interessado: event.target.value })} /></label>
      <label className="admin-field">Observações internas<textarea rows={4} maxLength={4000} value={values.observacoes} onChange={(event) => setValues({ ...values, observacoes: event.target.value })} /><small>Nunca aparecem para o proprietário.</small></label>
      <FormError message={error} />
      <div className="pt-form-actions"><button type="button" className="button button-light" onClick={onClose}>Cancelar</button><button type="submit" className="button button-dark" disabled={saving}>{saving ? 'Salvando...' : 'Salvar visita'}</button></div>
    </form>
  </AdminModal>
}
