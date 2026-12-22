import { useEffect, useState } from 'react'
import { Bell, BellOff, Check, ChevronDown, LoaderCircle, Mail, MessageCircle, Volume2, VolumeX } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isAlarmMuted, setAlarmMuted } from '../lib/alarmSound'

type PushState = 'checking' | 'enabled' | 'disabled' | 'blocked' | 'unsupported'
type PushResponse = { publicKey?: string }

async function invokePush(body: Record<string, unknown>): Promise<PushResponse> {
  if (!supabase) throw new Error('O Supabase não está configurado.')
  const { data, error } = await supabase.functions.invoke('admin-push', { body })
  if (error) {
    let message = ''
    if ('context' in error && error.context instanceof Response) {
      const status = error.context.status
      try {
        const response = await error.context.clone().json() as { error?: unknown; message?: unknown }
        if (typeof response.error === 'string') message = response.error
        else if (typeof response.message === 'string') message = response.message
      } catch {
        message = ''
      }
      if (!message && status === 404) message = 'A função admin-push não foi publicada no Supabase. Publique-a e tente novamente.'
      if (!message && status === 401) message = 'Sua sessão expirou. Saia do painel, entre novamente como administrador e tente de novo.'
      if (!message && status === 403) message = 'Somente uma conta com permissão de administrador pode ativar notificações.'
      if (!message && status === 503) message = 'O servidor ainda não está configurado. Confira as chaves VAPID e a migration das notificações no Supabase.'
      if (!message) message = `A função admin-push respondeu com erro HTTP ${status}. Confira o deploy e os logs da função no Supabase.`
    }
    if (!message && /non-2xx status code/i.test(error.message)) {
      message = 'O Supabase recusou a solicitação. Confira se a função admin-push foi publicada e se as chaves VAPID e a migration foram configuradas.'
    }
    throw new Error(message || error.message || 'Não foi possível configurar as notificações.')
  }
  return data as PushResponse
}

function decodeApplicationServerKey(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0))
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isInstalledOnIos(): boolean {
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  return isIos() && standalone
}

async function activeServiceWorker(): Promise<ServiceWorkerRegistration> {
  let registration = await navigator.serviceWorker.getRegistration()
  if (!registration) registration = await navigator.serviceWorker.register('/sw.js')
  if (!registration.active) registration = await navigator.serviceWorker.ready
  return registration
}

export function AdminPushSettings() {
  const [state, setState] = useState<PushState>('checking')
  const [muted, setMuted] = useState(isAlarmMuted)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function checkSubscription() {
      if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
        if (active) setState('unsupported')
        return
      }
      if (Notification.permission === 'denied') {
        if (active) setState('blocked')
        return
      }
      try {
        const registration = await navigator.serviceWorker.getRegistration()
        const subscription = await registration?.pushManager.getSubscription()
        if (active) setState(subscription ? 'enabled' : 'disabled')
      } catch {
        if (active) setState('disabled')
      }
    }
    void checkSubscription()
    return () => { active = false }
  }, [])

  async function enable() {
    setBusy(true)
    setError('')
    try {
      if (!window.isSecureContext || !('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
        throw new Error('Este navegador não oferece notificações push. Abra o app em um navegador compatível e seguro (HTTPS).')
      }
      if (isIos() && !isInstalledOnIos()) {
        throw new Error('No iPhone ou iPad, instale o app na Tela de Início e abra-o por lá antes de ativar notificações.')
      }
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'disabled')
        throw new Error(permission === 'denied'
          ? 'As notificações foram bloqueadas. Altere a permissão nas configurações do navegador e tente novamente.'
          : 'Permita as notificações para receber avisos neste aparelho.')
      }
      const registration = await activeServiceWorker()
      const { publicKey } = await invokePush({ action: 'public_key' })
      if (!publicKey) throw new Error('O servidor não retornou a chave pública das notificações.')
      const subscription = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeApplicationServerKey(publicKey),
        })
      await invokePush({ action: 'subscribe', subscription: subscription.toJSON() })
      setState('enabled')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível ativar as notificações.')
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setError('')
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) {
        await invokePush({ action: 'unsubscribe', endpoint: subscription.endpoint })
        await subscription.unsubscribe()
      }
      setState('disabled')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível desativar as notificações.')
    } finally {
      setBusy(false)
    }
  }

  const stateLabel: Record<PushState, string> = {
    checking: 'Verificando',
    enabled: 'Ativadas neste aparelho',
    disabled: 'Desativadas',
    blocked: 'Permissão bloqueada',
    unsupported: 'Indisponível neste navegador',
  }
  const stateDescription: Record<PushState, string> = {
    checking: 'Verificando se este aparelho já está inscrito para receber avisos.',
    enabled: 'Este aparelho receberá avisos de novos contatos e cliques no WhatsApp. Com o painel aberto, cada aviso toca um alarme; toque na tela para silenciar. No iPhone, deixe Sons ligado em Ajustes → Notificações → RDS.',
    disabled: 'Ative as notificações para acompanhar novos contatos e cliques no WhatsApp.',
    blocked: 'A permissão foi bloqueada pelo navegador. Altere-a nas configurações do navegador para ativar.',
    unsupported: 'Este navegador não oferece notificações push. Abra o app instalado em um navegador compatível.',
  }

  return <details className={`admin-panel settings-form settings-accordion admin-push-card is-${state}`} aria-labelledby="admin-push-title">
    <summary className="admin-push-header">
      <span className="admin-push-mark" aria-hidden="true"><Bell size={21} /></span>
      <div className="admin-push-heading">
        <div className="admin-push-title-row">
          <h2 id="admin-push-title">Notificações no celular</h2>
          <span className="admin-push-status"><span aria-hidden="true" />{stateLabel[state]}</span>
        </div>
        <p>Receba atualizações importantes do atendimento diretamente neste aparelho.</p>
      </div>
      <ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" />
    </summary>

    <div className="admin-push-content">
      <p className="admin-push-description">{stateDescription[state]}</p>
      <div className="admin-push-events" aria-label="Tipos de notificação">
        <div className="admin-push-event">
          <span className="admin-push-event-icon"><Mail size={17} /></span>
          <span><strong>Novos contatos</strong><small>Solicitações enviadas pelo formulário do imóvel</small></span>
        </div>
        <div className="admin-push-event">
          <span className="admin-push-event-icon"><MessageCircle size={17} /></span>
          <span><strong>Cliques no WhatsApp</strong><small>Quando alguém toca no botão de contato</small></span>
        </div>
      </div>
      <div className="admin-push-actions">
        {state === 'checking'
          ? <span className="admin-push-loading"><LoaderCircle className="admin-push-spinner" size={16} /> Verificando aparelho…</span>
          : state !== 'unsupported' && state !== 'blocked' && <button type="button" className="button button-dark admin-push-toggle" disabled={busy} onClick={() => void (state === 'enabled' ? disable() : enable())}>
            {busy ? <LoaderCircle className="admin-push-spinner" size={16} /> : state === 'enabled' ? <BellOff size={16} /> : <Bell size={16} />}
            {busy ? 'Salvando preferência…' : state === 'enabled' ? 'Desativar neste aparelho' : 'Ativar notificações'}
          </button>}
        {state === 'enabled' && <button type="button" className="button button-light admin-push-toggle" aria-pressed={muted} onClick={() => { setAlarmMuted(!muted); setMuted(!muted) }}>
          {muted ? <Volume2 size={16} /> : <VolumeX size={16} />}
          {muted ? 'Ligar alarme' : 'Silenciar alarme'}
        </button>}
        <p className="admin-push-footnote">
          {state === 'enabled' && !busy && <Check size={14} aria-hidden="true" />}
          Somente administradores recebem avisos. A ativação é feita separadamente em cada aparelho.
        </p>
      </div>
      {error && <div className="admin-alert error-alert admin-push-error" role="alert">{error}</div>}
    </div>
  </details>
}
