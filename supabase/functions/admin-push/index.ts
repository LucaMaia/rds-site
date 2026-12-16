import { createClient } from 'npm:@supabase/supabase-js@2'
import { vapidConfiguration } from '../_shared/admin-push.ts'

const origins = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://rds-site.vercel.app,http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

type StoredPushSubscription = {
  endpoint: string
  expirationTime?: number | null
  keys: { p256dh: string; auth: string }
}

function respond(body: Record<string, unknown>, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Vary': 'Origin',
    },
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function validSubscription(value: unknown): value is StoredPushSubscription {
  if (!isRecord(value) || !isRecord(value.keys)) return false
  return typeof value.endpoint === 'string'
    && value.endpoint.startsWith('https://')
    && value.endpoint.length <= 4096
    && typeof value.keys.p256dh === 'string'
    && value.keys.p256dh.length <= 256
    && typeof value.keys.auth === 'string'
    && value.keys.auth.length <= 256
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  if (!origins.includes(origin)) return new Response('Origem não autorizada.', { status: 403 })
  if (request.method === 'OPTIONS') return respond({ ok: true }, 200, origin)
  if (request.method !== 'POST') return respond({ error: 'Método não permitido.' }, 405, origin)

  try {
    if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      return respond({ error: 'Formato de solicitação não suportado.' }, 415, origin)
    }
    const baseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const authorization = request.headers.get('authorization') ?? ''
    const token = /^Bearer\s+(.+)$/i.exec(authorization)?.[1]
    if (!baseUrl || !serviceKey || !token) return respond({ error: 'Sessão administrativa inválida.' }, 401, origin)

    const db = createClient(baseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: authData, error: authError } = await db.auth.getUser(token)
    if (authError || !authData.user) return respond({ error: 'Faça login novamente para configurar as notificações.' }, 401, origin)

    const { data: profile, error: profileError } = await db.from('profiles').select('role').eq('id', authData.user.id).maybeSingle()
    if (profileError) throw new Error(`Não foi possível verificar o perfil: ${profileError.message}`)
    if (profile?.role !== 'admin') return respond({ error: 'Somente usuários administradores podem ativar notificações.' }, 403, origin)

    const rawBody = await request.text()
    if (rawBody.length > 12_000) return respond({ error: 'A solicitação excede o tamanho permitido.' }, 413, origin)
    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(rawBody)
      if (!isRecord(parsed)) return respond({ error: 'O conteúdo da solicitação é inválido.' }, 400, origin)
      body = parsed
    } catch {
      return respond({ error: 'O conteúdo da solicitação é inválido.' }, 400, origin)
    }
    if (body.action === 'public_key') {
      const configuration = vapidConfiguration()
      if (!configuration) return respond({ error: 'As chaves VAPID ainda não foram configuradas no Supabase.' }, 503, origin)
      return respond({ publicKey: configuration.publicKey }, 200, origin)
    }

    if (body.action === 'subscribe') {
      if (!validSubscription(body.subscription)) return respond({ error: 'A inscrição de notificações é inválida.' }, 400, origin)
      const { error } = await db.from('admin_push_subscriptions').upsert({
        endpoint: body.subscription.endpoint,
        user_id: authData.user.id,
        subscription: body.subscription,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'endpoint' })
      if (error) throw new Error(`Não foi possível salvar a inscrição: ${error.message}`)
      return respond({ ok: true }, 200, origin)
    }

    if (body.action === 'unsubscribe') {
      if (typeof body.endpoint !== 'string' || !body.endpoint.startsWith('https://') || body.endpoint.length > 4096) {
        return respond({ error: 'O endereço da inscrição é inválido.' }, 400, origin)
      }
      const { error } = await db.from('admin_push_subscriptions').delete()
        .eq('user_id', authData.user.id)
        .eq('endpoint', body.endpoint)
      if (error) throw new Error(`Não foi possível remover a inscrição: ${error.message}`)
      return respond({ ok: true }, 200, origin)
    }

    return respond({ error: 'Ação inválida.' }, 400, origin)
  } catch (reason) {
    console.error('Admin push:', reason instanceof Error ? reason.message : reason)
    return respond({ error: reason instanceof Error ? reason.message : 'Não foi possível configurar as notificações.' }, 500, origin)
  }
})
