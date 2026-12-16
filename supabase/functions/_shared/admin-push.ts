import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

export type AdminPushMessage = {
  title: string
  body: string
  url: string
  tag: string
  image?: string
}

export function vapidConfiguration() {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim() ?? ''
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim() ?? ''
  const subject = Deno.env.get('VAPID_SUBJECT')?.trim() ?? ''
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
}

export async function sendAdminPush(message: AdminPushMessage): Promise<void> {
  const configuration = vapidConfiguration()
  const baseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!configuration || !baseUrl || !serviceKey) {
    console.warn('Push admin: configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT e as variáveis internas do Supabase.')
    return
  }

  webpush.setVapidDetails(configuration.subject, configuration.publicKey, configuration.privateKey)
  const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: admins, error: adminsError } = await db.from('profiles').select('id').eq('role', 'admin')
  if (adminsError) throw new Error(`Não foi possível localizar os administradores para push: ${adminsError.message}`)
  const adminIds = (admins ?? []).map((admin) => admin.id)
  if (!adminIds.length) return

  const { data: subscriptions, error: subscriptionsError } = await db
    .from('admin_push_subscriptions')
    .select('endpoint, subscription')
    .in('user_id', adminIds)
  if (subscriptionsError) throw new Error(`Não foi possível ler as inscrições push: ${subscriptionsError.message}`)
  if (!subscriptions?.length) return

  await Promise.all(subscriptions.map(async ({ endpoint, subscription }) => {
    try {
      await webpush.sendNotification(subscription, JSON.stringify(message), { TTL: 60 * 60 })
    } catch (reason) {
      const statusCode = reason && typeof reason === 'object' && 'statusCode' in reason
        ? Number(reason.statusCode)
        : 0
      if (statusCode === 404 || statusCode === 410) {
        const { error } = await db.from('admin_push_subscriptions').delete().eq('endpoint', endpoint)
        if (error) console.error('Push admin: não foi possível limpar uma inscrição expirada:', error.message)
      } else {
        console.error('Push admin: falha ao enviar notificação:', reason instanceof Error ? reason.message : reason)
      }
    }
  }))
}
