// Painel de assinaturas: resumo rápido + lista de pedidos dos planos, com a situação de cada cliente.
// Só solicitações (ainda não pagas) podem ser apagadas; assinatura paga, pendente, bloqueada ou expirada fica travada.
import '../subscriptions.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, BadgeCheck, Ban, Clock, Inbox, Lock, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { confirmAction } from './ConfirmDialog'
import { formatPrice } from '../lib/plans'
import { deleteSubscriptionRequest, getSubscriptionPanel, isRequest, type SubscriptionRow, type SubscriptionSituation } from '../lib/subscriptions'

type Filter = 'todas' | 'solicitacoes' | 'ativa' | 'pendente' | 'bloqueada' | 'expirada'

const situationLabels: Record<SubscriptionSituation, string> = {
  solicitacao: 'Solicitação',
  solicitacao_expirada: 'Solicitação expirada',
  solicitacao_cancelada: 'Solicitação cancelada',
  ativa: 'Ativa',
  pendente: 'Pagamento pendente',
  bloqueada: 'Bloqueada',
  expirada: 'Expirada',
}

const date = (value: string | null) => value ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('pt-BR') : '—'

function situationMessage(row: SubscriptionRow): string {
  switch (row.situacao) {
    case 'solicitacao': return `Aguardando o primeiro pagamento. Reservada até ${date(row.expira_em)}.`
    case 'solicitacao_expirada': return `Expirou em ${date(row.expira_em)} sem pagamento.`
    case 'solicitacao_cancelada': return row.erro ?? 'Cancelada antes do pagamento.'
    case 'ativa': return `Paga. Acesso garantido até ${date(row.periodo_fim)}.`
    case 'pendente': return `Mensalidade vencida${row.inadimplente_desde ? ` desde ${date(row.inadimplente_desde)}` : row.periodo_fim ? ` em ${date(row.periodo_fim)}` : ''}. Aguardando pagamento.`
    case 'bloqueada': return 'Conta bloqueada: o pagamento foi estornado.'
    case 'expirada': return `Plano expirado${row.cancelada_em ? ` em ${date(row.cancelada_em)}` : ''}. Esta assinatura não pode ser alterada.`
  }
}

function matches(row: SubscriptionRow, filter: Filter): boolean {
  if (filter === 'todas') return true
  if (filter === 'solicitacoes') return isRequest(row.situacao)
  return row.situacao === filter
}

export function SubscriptionPanel() {
  const [rows, setRows] = useState<SubscriptionRow[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState('')
  const [filter, setFilter] = useState<Filter>('todas')
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try { setRows(await getSubscriptionPanel()) } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as assinaturas.') } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const counts = useMemo(() => {
    const list = rows ?? []
    return {
      ativa: list.filter((row) => row.situacao === 'ativa').length,
      solicitacoes: list.filter((row) => row.situacao === 'solicitacao').length,
      pendente: list.filter((row) => row.situacao === 'pendente').length,
      bloqueada: list.filter((row) => row.situacao === 'bloqueada').length,
      expirada: list.filter((row) => row.situacao === 'expirada').length,
      receita: list.filter((row) => row.situacao === 'ativa').reduce((sum, row) => sum + row.valor_centavos, 0),
    }
  }, [rows])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (rows ?? []).filter((row) => matches(row, filter) && (!term || [row.nome_organizacao, row.nome_responsavel, row.login, row.email ?? '', String(row.numero)].some((value) => value.toLowerCase().includes(term))))
  }, [rows, filter, search])

  async function remove(row: SubscriptionRow) {
    const confirmed = await confirmAction({
      title: 'Apagar solicitação?',
      message: <>A solicitação nº {row.numero} de <strong>{row.nome_organizacao}</strong> ({row.plano}) será apagada e a fatura enviada ao cliente deixará de valer. Essa ação não pode ser desfeita.</>,
      confirmLabel: 'Apagar solicitação',
      tone: 'danger',
    })
    if (!confirmed) return
    setDeleting(row.id)
    setError('')
    setNotice('')
    try {
      await deleteSubscriptionRequest(row.id)
      setRows((current) => current?.filter((item) => item.id !== row.id) ?? null)
      setNotice(`Solicitação nº ${row.numero} apagada.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível apagar a solicitação.')
      void load()
    } finally { setDeleting('') }
  }

  const cards: Array<{ key: Filter; label: string; value: number; icon: React.ReactNode; tone: string; caption: string }> = [
    { key: 'ativa', label: 'Contas ativas', value: counts.ativa, icon: <BadgeCheck />, tone: 'green', caption: `${formatPrice(counts.receita)}/mês em planos pagos` },
    { key: 'solicitacoes', label: 'Solicitações', value: counts.solicitacoes, icon: <Inbox />, tone: 'gold', caption: 'aguardando o 1º pagamento' },
    { key: 'pendente', label: 'Pagamento pendente', value: counts.pendente, icon: <Clock />, tone: 'amber', caption: 'mensalidade vencida' },
    { key: 'bloqueada', label: 'Bloqueadas', value: counts.bloqueada, icon: <Ban />, tone: 'red', caption: 'pagamento estornado' },
    { key: 'expirada', label: 'Expiradas', value: counts.expirada, icon: <AlertTriangle />, tone: 'muted', caption: 'assinatura encerrada' },
  ]

  return <section className="subscription-panel">
    <div className="admin-page-heading"><div><span className="eyebrow gold">CORRETORES PARCEIROS</span><h1>Assinaturas</h1><p>Acompanhe as solicitações e a situação dos planos Start, Pro e Business.</p></div><button type="button" className="button button-outline" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : undefined} /> Atualizar</button></div>
    {error && <div className="admin-alert error-alert">{error}<button onClick={() => setError('')} aria-label="Fechar"><X size={15} /></button></div>}
    {notice && <div className="admin-alert success-alert">{notice}<button onClick={() => setNotice('')} aria-label="Fechar"><X size={15} /></button></div>}
    <div className="metric-grid subscription-metrics">
      {cards.map((card) => <button type="button" key={card.key} className={`metric-card subscription-metric ${card.tone}${filter === card.key ? ' is-selected' : ''}`} aria-pressed={filter === card.key} onClick={() => setFilter((current) => current === card.key ? 'todas' : card.key)}>
        <div className="metric-head"><span>{card.label}</span><span className="metric-icon">{card.icon}</span></div><strong>{rows ? card.value : '—'}</strong><span className="metric-caption">{card.caption}</span>
      </button>)}
    </div>
    <div className="admin-panel subscription-list-panel">
      <div className="panel-heading subscription-toolbar">
        <div className="subscription-tabs" role="tablist" aria-label="Filtrar por situação">
          {(['todas', 'solicitacoes', 'ativa', 'pendente', 'bloqueada', 'expirada'] as Filter[]).map((key) => <button type="button" role="tab" key={key} aria-selected={filter === key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{key === 'todas' ? 'Todas' : key === 'solicitacoes' ? 'Solicitações' : situationLabels[key]}</button>)}
        </div>
        <label className="subscription-search"><Search size={15} aria-hidden="true" /><input type="search" placeholder="Buscar por nome, login, e-mail ou nº" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      </div>
      {!rows && loading && <div className="admin-loading-inline"><span className="spinner" />Carregando assinaturas...</div>}
      {rows && !visible.length && <p className="muted-empty subscription-empty">{rows.length ? 'Nenhuma assinatura nesse filtro.' : 'Nenhuma solicitação de assinatura ainda. Elas aparecem aqui assim que alguém escolhe um plano no site.'}</p>}
      <ul className="subscription-list">
        {visible.map((row) => {
          const request = isRequest(row.situacao)
          return <li key={row.id} className={`subscription-row is-${row.situacao}`}>
            <div className="subscription-who">
              <span className="subscription-number">Nº {row.numero} · {date(row.criado_em)}</span>
              <strong>{row.nome_organizacao}</strong>
              <span>{row.nome_responsavel} · {row.tipo === 'imobiliaria' ? 'Imobiliária' : 'Corretor autônomo'}</span>
              <span className="subscription-contact">Login <b>{row.login}</b>{row.email ? <> · {row.email}</> : null}</span>
            </div>
            <div className="subscription-plan"><span>Plano</span><strong>{row.plano}</strong><small>{formatPrice(row.valor_centavos)}/mês</small></div>
            <div className="subscription-state">
              <span className={`subscription-badge is-${row.situacao}`}>{situationLabels[row.situacao]}</span>
              <p>{situationMessage(row)}</p>
              {row.ultimo_pagamento && <small>Último pagamento: {row.ultimo_pagamento.status === 'pago' ? `pago em ${date(row.ultimo_pagamento.pago_em)}` : `${row.ultimo_pagamento.status}, vence ${date(row.ultimo_pagamento.vencimento)}`}{row.ultimo_pagamento.metodo ? ` · ${row.ultimo_pagamento.metodo}` : ''}</small>}
            </div>
            <div className="subscription-action">
              {request
                ? <button type="button" className="button button-outline danger-outline" disabled={deleting === row.id} onClick={() => void remove(row)}><Trash2 size={15} /> {deleting === row.id ? 'Apagando...' : 'Apagar'}</button>
                : <span className="subscription-locked" title="Assinaturas pagas não podem ser alteradas pelo painel"><Lock size={14} /> Sem alterações</span>}
            </div>
          </li>
        })}
      </ul>
    </div>
  </section>
}

export default SubscriptionPanel
