import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, Check, CircleCheck, CreditCard, ExternalLink, Eye, EyeOff, KeyRound, LoaderCircle, UserRound } from 'lucide-react'
import { formatDocument, formatPrice, getOrderStatus, getPlans, startSignup, type OrderStatus, type Plan } from './lib/plans'
import './plans.css'

function usePlans() {
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { getPlans().then(setPlans).catch((reason: Error) => { setError(reason.message); setPlans([]) }) }, [])
  return { plans, error }
}

function PlanCard({ plan, action }: { plan: Plan; action: React.ReactNode }) {
  return <article className={plan.destaque ? 'plan-card is-featured' : 'plan-card'}>
    {plan.destaque && <span className="plan-flag">Mais escolhido</span>}
    <h2>{plan.nome}</h2>
    {plan.descricao && <p className="plan-description">{plan.descricao}</p>}
    <p className="plan-price"><strong>{formatPrice(plan.preco_mensal_centavos ?? 0)}</strong><span>/mês</span></p>
    <ul>{plan.itens.map((item) => <li key={item}><Check size={15} aria-hidden="true" />{item}</li>)}</ul>
    {action}
  </article>
}

/** Planos para imobiliárias e corretores anunciarem com a estrutura da RDS. */
export function PlansPage() {
  const { plans, error } = usePlans()
  useEffect(() => { document.title = 'Planos para imobiliárias e corretores · RDS Imóveis' }, [])
  return <main className="plans-page">
    <section className="plans-hero">
      <span className="eyebrow gold">PARA IMOBILIÁRIAS E CORRETORES</span>
      <h1>Sua carteira com a<br /><em>estrutura da RDS.</em></h1>
      <p>Cadastre seus imóveis, acompanhe os contatos e mostre resultados ao proprietário. Você só vê e gerencia os imóveis que cadastrar.</p>
    </section>
    {error && <div className="plans-alert" role="alert">{error}</div>}
    {!plans && <div className="plans-grid" aria-busy="true">{[0, 1, 2].map((index) => <div key={index} className="plan-card is-loading" />)}</div>}
    {plans && plans.length > 0 && <div className="plans-grid">
      {plans.map((plan) => <PlanCard key={plan.id} plan={plan} action={<Link className={plan.destaque ? 'button button-gold' : 'button button-dark'} to={`/planos/assinar?plano=${plan.id}`}>Assinar o {plan.nome} <ArrowRight size={15} /></Link>} />)}
    </div>}
    {plans && !plans.length && !error && <div className="plans-alert">Nenhum plano disponível no momento.</div>}
    <p className="plans-footnote">Valores mensais. O acesso ao painel é liberado assim que o pagamento é confirmado.</p>
  </main>
}

type Step = 'plano' | 'dados' | 'pagamento'

/** Assinatura em 3 passos: plano, dados de acesso e pagamento. Nada é liberado antes do pagamento. */
export function SignupPage() {
  const { plans, error: plansError } = usePlans()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const orderId = searchParams.get('pedido')
  const [step, setStep] = useState<Step>(orderId ? 'pagamento' : searchParams.get('plano') ? 'dados' : 'plano')
  const [form, setForm] = useState({ tipo: 'imobiliaria' as 'imobiliaria' | 'autonomo', organizacao: '', nome: '', login: '', senha: '', confirmacao: '', email: '', documento: '', telefone: '', aceite: false })
  const [showPassword, setShowPassword] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [order, setOrder] = useState<OrderStatus | null>(null)
  const [orderError, setOrderError] = useState('')
  useEffect(() => { document.title = 'Assinar · RDS Imóveis' }, [])

  const planId = searchParams.get('plano') ?? ''
  const plan = useMemo(() => plans?.find((item) => item.id === planId) ?? null, [plans, planId])
  // Plano inexistente no link: volta para a escolha.
  useEffect(() => { if (plans && planId && !plan && step === 'dados') setStep('plano') }, [plans, planId, plan, step])

  // Pagamento: acompanha o pedido (o Asaas avisa o servidor; a conta é criada lá) até ficar pago, cancelado ou vencido.
  useEffect(() => {
    if (step !== 'pagamento' || !orderId) return
    let active = true
    let timer = 0
    const check = async () => {
      try {
        const status = await getOrderStatus(orderId)
        if (!active) return
        if (!status) { setOrderError('Pedido não encontrado.'); return }
        setOrder(status); setOrderError('')
        if (status.status === 'aguardando_pagamento') timer = window.setTimeout(() => void check(), 5000)
      } catch (reason) {
        if (active) { setOrderError(reason instanceof Error ? reason.message : 'Não foi possível consultar o pedido.'); timer = window.setTimeout(() => void check(), 10000) }
      }
    }
    void check()
    return () => { active = false; window.clearTimeout(timer) }
  }, [step, orderId])

  function choose(id: string) {
    setSearchParams({ plano: id }, { replace: true })
    setStep('dados')
    setError('')
  }

  const loginHint = form.login.includes('@') ? 'Você vai entrar com este e-mail.' : 'Você vai entrar no painel com este usuário.'
  const passwordMismatch = form.confirmacao.length > 0 && form.confirmacao !== form.senha

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!plan) return
    if (form.senha !== form.confirmacao) { setError('As senhas não conferem.'); return }
    setSending(true); setError('')
    try {
      const response = await startSignup({ plano: plan.id, tipo: form.tipo, organizacao: form.organizacao, nome: form.nome, login: form.login, senha: form.senha, email: form.email, documento: form.documento, telefone: form.telefone, aceite: form.aceite })
      setForm((current) => ({ ...current, senha: '', confirmacao: '', documento: '' }))
      // O pedido fica no endereço: dá para fechar e voltar depois para acompanhar o pagamento.
      setSearchParams({ pedido: response.pedido.id }, { replace: true })
      setStep('pagamento')
      if (response.pagamento.url) window.open(response.pagamento.url, '_blank', 'noopener')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível registrar o pedido.')
    } finally { setSending(false) }
  }

  const steps: Array<[Step, string]> = [['plano', 'Plano'], ['dados', 'Seus dados'], ['pagamento', 'Pagamento']]
  const stepIndex = steps.findIndex(([key]) => key === step)
  return <main className="plans-page signup-page">
    <Link to="/planos" className="signup-back"><ArrowLeft size={15} /> Ver todos os planos</Link>
    <ol className="signup-steps" aria-label="Etapas da assinatura">
      {steps.map(([key, label], index) => <li key={key} className={index < stepIndex ? 'is-done' : index === stepIndex ? 'is-current' : ''} aria-current={index === stepIndex ? 'step' : undefined}><span>{index < stepIndex ? <Check size={13} /> : index + 1}</span>{label}</li>)}
    </ol>
    {plansError && <div className="plans-alert" role="alert">{plansError}</div>}

    {step === 'plano' && <section>
      <h1 className="signup-title">Escolha o seu plano</h1>
      {!plans && <div className="plans-grid" aria-busy="true">{[0, 1, 2].map((index) => <div key={index} className="plan-card is-loading" />)}</div>}
      {plans && <div className="plans-grid">{plans.map((item) => <PlanCard key={item.id} plan={item} action={<button type="button" className={item.destaque ? 'button button-gold' : 'button button-dark'} onClick={() => choose(item.id)}>Escolher o {item.nome} <ArrowRight size={15} /></button>} />)}</div>}
    </section>}

    {step === 'dados' && plan && <div className="signup-layout">
      <form className="signup-card" onSubmit={(event) => void submit(event)}>
        <h1 className="signup-title">Crie o seu acesso</h1>
        <p className="signup-lead">Você escolhe o nome, o login e a senha. A conta é criada assim que o pagamento for confirmado.</p>
        <fieldset className="signup-type">
          <legend>Você é</legend>
          <label className={form.tipo === 'imobiliaria' ? 'is-selected' : ''}><input type="radio" name="tipo" checked={form.tipo === 'imobiliaria'} onChange={() => setForm({ ...form, tipo: 'imobiliaria' })} /><Building2 size={17} />Imobiliária</label>
          <label className={form.tipo === 'autonomo' ? 'is-selected' : ''}><input type="radio" name="tipo" checked={form.tipo === 'autonomo'} onChange={() => setForm({ ...form, tipo: 'autonomo' })} /><UserRound size={17} />Corretor autônomo</label>
        </fieldset>
        <label className="admin-field">{form.tipo === 'imobiliaria' ? 'Nome da imobiliária' : 'Nome nos anúncios'}<input required minLength={2} maxLength={80} value={form.organizacao} onChange={(event) => setForm({ ...form, organizacao: event.target.value })} placeholder={form.tipo === 'imobiliaria' ? 'Ex.: Imobiliária Exemplo' : 'Ex.: Ana Souza Corretora'} /></label>
        <label className="admin-field">Seu nome<input required minLength={2} maxLength={80} autoComplete="name" value={form.nome} onChange={(event) => setForm({ ...form, nome: event.target.value })} /></label>
        <label className="admin-field">Login<input required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={120} value={form.login} onChange={(event) => setForm({ ...form, login: event.target.value.toLowerCase() })} placeholder="Usuário ou e-mail" /><small>{form.login ? loginHint : 'Letras minúsculas, números, ponto ou hífen, ou um e-mail.'}</small></label>
        <div className="signup-row">
          <label className="admin-field">Senha<span className="password-wrap"><input required type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={72} value={form.senha} onChange={(event) => setForm({ ...form, senha: event.target.value })} placeholder="Mínimo 8 caracteres" /><button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button></span></label>
          <label className="admin-field">Confirme a senha<input required type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={72} value={form.confirmacao} onChange={(event) => setForm({ ...form, confirmacao: event.target.value })} aria-invalid={passwordMismatch} />{passwordMismatch && <small className="signup-error-text">As senhas não conferem.</small>}</label>
        </div>
        <div className="signup-row">
          <label className="admin-field">E-mail<input required type="email" autoComplete="email" maxLength={120} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value.trim() })} /><small>As faturas mensais chegam neste e-mail.</small></label>
          <label className="admin-field">Celular (opcional)<input type="tel" autoComplete="tel" inputMode="tel" maxLength={16} placeholder="(61) 90000-0000" value={form.telefone} onChange={(event) => setForm({ ...form, telefone: event.target.value })} /></label>
        </div>
        <label className="admin-field">{form.tipo === 'imobiliaria' ? 'CNPJ (ou CPF do responsável)' : 'CPF'}<input required inputMode="numeric" autoComplete="off" maxLength={18} value={form.documento} onChange={(event) => setForm({ ...form, documento: formatDocument(event.target.value) })} placeholder={form.tipo === 'imobiliaria' ? '00.000.000/0000-00' : '000.000.000-00'} /><small>Exigido para emitir a cobrança. Vai só para o Asaas, nosso parceiro de pagamento.</small></label>
        <label className="signup-accept"><input type="checkbox" required checked={form.aceite} onChange={(event) => setForm({ ...form, aceite: event.target.checked })} /><span>Li e aceito a <Link to="/privacidade" target="_blank">Política de privacidade</Link>.</span></label>
        {error && <div className="plans-alert" role="alert">{error}</div>}
        <button className="button button-dark full-button" disabled={sending || passwordMismatch}><CreditCard size={16} />{sending ? 'Registrando...' : 'Continuar para o pagamento'}</button>
      </form>
      <aside className="signup-summary">
        <span className="eyebrow gold">SEU PLANO</span>
        <h2>{plan.nome}</h2>
        <p className="plan-price"><strong>{formatPrice(plan.preco_mensal_centavos ?? 0)}</strong><span>/mês</span></p>
        <ul>{plan.itens.map((item) => <li key={item}><Check size={14} aria-hidden="true" />{item}</li>)}</ul>
        <button type="button" className="text-link" onClick={() => setStep('plano')}>Trocar de plano</button>
      </aside>
    </div>}

    {step === 'pagamento' && <section className="signup-card signup-payment">
      {!order && !orderError && <div className="signup-waiting"><LoaderCircle className="spin" size={22} /> Abrindo o pedido...</div>}
      {orderError && !order && <div className="plans-alert" role="alert">{orderError}</div>}
      {order && <>
        <span className="eyebrow gold">PEDIDO Nº {order.numero}</span>
        {order.status === 'pago'
          ? <><h1 className="signup-title"><CircleCheck className="signup-ok" size={30} /> Pagamento confirmado</h1>
              <p className="signup-lead">Sua conta foi criada. Entre no painel com o login <strong>{order.login}</strong> e a senha que você escolheu.</p>
              <Link className="button button-gold full-button" to="/admin"><KeyRound size={16} />Entrar no painel</Link></>
          : order.status === 'aguardando_pagamento'
            ? <><h1 className="signup-title">Falta só o pagamento</h1>
                <dl className="signup-order">
                  <div><dt>Plano</dt><dd>{order.plano}</dd></div>
                  <div><dt>Valor</dt><dd>{formatPrice(order.valor_centavos)}/mês</dd></div>
                  <div><dt>Login</dt><dd>{order.login}</dd></div>
                  <div><dt>Reservado até</dt><dd>{new Date(order.expira_em).toLocaleDateString('pt-BR')}</dd></div>
                </dl>
                {order.fatura_url
                  ? <><a className="button button-gold full-button" href={order.fatura_url} target="_blank" rel="noopener noreferrer"><CreditCard size={16} />Pagar agora (Pix, boleto ou cartão) <ExternalLink size={14} /></a>
                      <div className="signup-waiting" role="status"><LoaderCircle className="spin" size={18} /> Aguardando a confirmação do pagamento. Esta página atualiza sozinha.</div></>
                  : <div className="plans-alert is-info" role="status"><KeyRound size={16} /> O pagamento online ainda está sendo ativado. Seu pedido e o seu login ficam reservados até a data acima; a conta é criada quando o pagamento for confirmado.</div>}</>
            : <><h1 className="signup-title">Pedido {order.status === 'expirado' ? 'vencido' : 'cancelado'}</h1>
                <p className="signup-lead">Este pedido não foi pago a tempo ou foi cancelado. Você pode escolher o plano de novo.</p>
                <Link className="button button-dark full-button" to="/planos">Ver os planos</Link></>}
      </>}
      <button type="button" className="button button-outline full-button" onClick={() => navigate('/')}>Voltar ao site</button>
    </section>}
  </main>
}
