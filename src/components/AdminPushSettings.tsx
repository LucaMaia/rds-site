import { useEffect, useState } from 'react'
import { Bell, BellOff, Check, LoaderCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'

type PushState = 'checking' | 'enabled' | 'disabled' | 'blocked' | 'unsupported'
type PushResponse = { publicKey?: string }

async function invokePush(body: Record<string, unknown>): Promise<PushResponse> {
  if (!supabase) throw new Error('O Supabase não está configurado.')
  const { data, error } = await supabase.functions.invoke('admin-push', { body })
  if (error) {
    let message = ''
    if ('context' in error && error.context instanceof Response) {
      try {
        const response = await error.context.clone().json() as { error?: unknown }
        if (typeof response.error === 'string') message = response.error
      } catch {
        message = ''
      }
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

  return <section className="admin-panel settings-form">
    <div className="panel-heading"><div><h2>Notificações no celular</h2><p>Receba um aviso quando chegar um novo contato por e-mail ou houver um clique no WhatsApp.</p></div></div>
    <div className="settings-accordion-body">
      {state === 'checking'
        ? <p className="integration-notice">Verificando este aparelho…</p>
        : state === 'unsupported'
          ? <p className="integration-notice">Este navegador não oferece notificações push. Use o app instalado em um navegador compatível.</p>
          : state === 'blocked'
            ? <p className="integration-notice">A permissão está bloqueada. Ative as notificações nas configurações do navegador para poder recebê-las.</p>
            : <p className="integration-notice">{state === 'enabled' ? 'Notificações ativadas neste aparelho.' : 'Ative para receber avisos neste aparelho. A permissão é solicitada pelo navegador.'}</p>}
      {state !== 'unsupported' && state !== 'checking' && state !== 'blocked' && <button type="button" className="button button-dark" disabled={busy} onClick={() => void (state === 'enabled' ? disable() : enable())}>
        {busy ? <LoaderCircle size={15} /> : state === 'enabled' ? <BellOff size={15} /> : <Bell size={15} />}
        {busy ? 'Atualizando…' : state === 'enabled' ? 'Desativar neste aparelho' : 'Ativar neste aparelho'}
      </button>}
      {state === 'enabled' && !busy && <span className="integration-notice"><Check size={14} /> Somente administradores recebem esses avisos; perfis de consulta ficam excluídos.</span>}
      {error && <div className="admin-alert error-alert" role="alert">{error}</div>}
    </div>
  </section>
}
