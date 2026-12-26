import { demoCaptors, demoProperties } from './demo'
import { currentVisitOrigin } from './visitOrigin'
import { isSupabaseConfigured, supabase } from './supabase'
import type { Captor, IntegrationPortal, KenloListingLink, KenloSyncRun, PortalHighlightLevel, Property, PropertyImage, PropertyInput, PropertyInquiryInput, PropertyIntegration, PropertyInteraction, PropertyInteractionType, PropertyLink, PropertyVideo, SiteSettings } from '../types'

function requireSupabase() {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}

async function attachPublicDetails(properties: Property[]): Promise<Property[]> {
  if (!properties.length) return properties
  const client = requireSupabase()
  const ids = properties.map((property) => property.id)
  const [images, videos, links, captors, brokers] = await Promise.all([
    client.from('property_images').select('*').in('property_id', ids).order('display_order'),
    client.from('property_videos').select('*').in('property_id', ids).order('display_order'),
    client.from('property_links').select('*').in('property_id', ids).eq('is_public', true).order('display_order'),
    client.from('public_captors').select('*'),
    client.from('public_brokers').select('*'),
  ])
  for (const result of [images, videos, links, captors, brokers]) {
    if (result.error) throw result.error
  }
  const captorMap = new Map((captors.data ?? []).map((captor) => [captor.id, captor]))
  const brokerMap = new Map((brokers.data ?? []).map((broker) => [broker.id, broker]))
  return properties.map((property) => ({
    ...property,
    captor: property.captor_id ? captorMap.get(property.captor_id) ?? null : null,
    broker: property.broker_id ? brokerMap.get(property.broker_id) ?? null : null,
    property_images: images.data?.filter((image) => image.property_id === property.id) ?? [],
    property_videos: videos.data?.filter((video) => video.property_id === property.id) ?? [],
    property_links: links.data?.filter((link) => link.property_id === property.id) ?? [],
  }))
}

// Início → resultados → imóvel → voltar usam a mesma lista: guarda por 1 minuto em vez de buscar tudo a cada página.
const PUBLIC_CACHE_MS = 60_000
let publicCache: { at: number; list: Promise<Property[]> } | null = null

export function getPublicProperties(): Promise<Property[]> {
  if (publicCache && Date.now() - publicCache.at < PUBLIC_CACHE_MS) return publicCache.list
  const entry = { at: Date.now(), list: loadPublicProperties() }
  publicCache = entry
  entry.list.catch(() => { if (publicCache === entry) publicCache = null })
  return entry.list
}

async function loadPublicProperties(): Promise<Property[]> {
  if (!supabase) return demoProperties
  const { data, error } = await supabase.from('public_properties').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return attachPublicDetails(data ?? [])
}

export async function getAdminProperties(): Promise<Property[]> {
  publicCache = null // a equipe pode ter acabado de alterar um imóvel
  const client = requireSupabase()
  const { data, error } = await client.from('properties').select('*').order('created_at', { ascending: false })
  if (error) throw error
  if (!data?.length) return []
  const ids = data.map((property) => property.id)
  const [images, videos, links, captors, brokers, history, profiles, integrations] = await Promise.all([
    client.from('property_images').select('*').in('property_id', ids).order('display_order'),
    client.from('property_videos').select('*').in('property_id', ids).order('display_order'),
    client.from('property_links').select('*').in('property_id', ids).order('display_order'),
    client.from('captors').select('*').order('name'),
    client.from('brokers').select('*').order('name'),
    client.from('property_status_history').select('*').in('property_id', ids).order('changed_at', { ascending: false }),
    client.from('profiles').select('id, full_name'),
    client.from('imovel_integracoes').select('*').in('imovel_id', ids),
  ])
  for (const result of [images, videos, links, captors, brokers, history, profiles, integrations]) {
    if (result.error) throw result.error
  }
  const kenloLinks = await getKenloLinks(ids)
  const captorMap = new Map((captors.data ?? []).map((captor) => [captor.id, captor]))
  const brokerMap = new Map((brokers.data ?? []).map((broker) => [broker.id, broker]))
  const profileMap = new Map((profiles.data ?? []).map((profile) => [profile.id, profile.full_name]))
  return data.map((property) => ({
    ...property,
    captor: property.captor_id ? captorMap.get(property.captor_id) ?? null : null,
    broker: property.broker_id ? brokerMap.get(property.broker_id) ?? null : null,
    property_images: images.data?.filter((image) => image.property_id === property.id) ?? [],
    property_videos: videos.data?.filter((video) => video.property_id === property.id) ?? [],
    property_links: links.data?.filter((link) => link.property_id === property.id) ?? [],
    status_history: history.data?.filter((entry) => entry.property_id === property.id).map((entry) => ({ ...entry, changed_by_name: entry.changed_by ? profileMap.get(entry.changed_by) ?? null : null })) ?? [],
    integrations: integrations.data?.filter((integration) => integration.imovel_id === property.id) ?? [],
    kenlo: kenloLinks.get(property.id) ?? null,
  }))
}

function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

// Vínculos com o Kenlo. Se a migration ainda não foi aplicada, o painel segue funcionando sem eles.
async function getKenloLinks(propertyIds: string[]): Promise<Map<string, KenloListingLink>> {
  const client = requireSupabase()
  const links = new Map<string, KenloListingLink>()
  for (let index = 0; index < propertyIds.length; index += 200) {
    const { data, error } = await client.from('kenlo_listings').select('*').in('property_id', propertyIds.slice(index, index + 200))
    if (isMissingTable(error)) return links
    if (error) throw error
    for (const link of data ?? []) if (link.property_id) links.set(link.property_id, link)
  }
  return links
}

export interface KenloSyncStatus {
  available: boolean
  lastRun: KenloSyncRun | null
  lastSuccess: KenloSyncRun | null
  linkedCount: number
  // Fotos que ainda apontam para fora do site (ex.: Kenlo) e precisam ser copiadas.
  externalImages: number
}

export async function getKenloSyncStatus(): Promise<KenloSyncStatus> {
  const client = requireSupabase()
  const [runs, success, linked, externalResult] = await Promise.all([
    client.from('kenlo_sync_runs').select('*').order('started_at', { ascending: false }).limit(1),
    client.from('kenlo_sync_runs').select('*').eq('status', 'success').order('started_at', { ascending: false }).limit(1),
    client.from('kenlo_listings').select('listing_id', { count: 'exact', head: true }).not('property_id', 'is', null).is('removed_at', null),
    client.from('property_images').select('id', { count: 'exact', head: true }).not('url', 'like', `%${storageImageMarker}%`),
  ])
  if (isMissingTable(runs.error) || isMissingTable(linked.error)) return { available: false, lastRun: null, lastSuccess: null, linkedCount: 0, externalImages: 0 }
  for (const result of [runs, success, linked, externalResult]) if (result.error) throw result.error
  return { available: true, lastRun: runs.data?.[0] ?? null, lastSuccess: success.data?.[0] ?? null, linkedCount: linked.count ?? 0, externalImages: externalResult.count ?? 0 }
}

const storageImageMarker = '/storage/v1/object/public/property-images/'

export interface ImageCopyResult {
  copied: number
  failed: number
  remaining: number
}

// Copia para o Storage do site as fotos que ainda estão fora (Kenlo), em lotes.
export async function copyExternalImages(onProgress?: (progress: ImageCopyResult) => void): Promise<ImageCopyResult> {
  const client = requireSupabase()
  const total: ImageCopyResult = { copied: 0, failed: 0, remaining: 0 }
  let after: string | null = null
  for (;;) {
    const { data, error } = await client.functions.invoke('kenlo-images-copy', { body: after ? { after } : {} })
    if (error) {
      let message = ''
      if ('context' in error && error.context instanceof Response) {
        if (error.context.status === 404) throw new Error('A função kenlo-images-copy ainda não foi publicada no Supabase. Rode supabase functions deploy kenlo-images-copy.')
        try {
          const body: unknown = await error.context.clone().json()
          if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') message = body.error
        } catch {
          message = ''
        }
      }
      throw new Error(message || 'Não foi possível copiar as fotos. Confira os logs da Edge Function kenlo-images-copy.')
    }
    const batch = data as { processed: number; copied: number; failed: unknown[]; nextAfter: string | null; remaining: number | null }
    total.copied += batch.copied
    total.failed += batch.failed.length
    total.remaining = batch.remaining ?? total.remaining
    onProgress?.({ ...total })
    if (!batch.processed || !batch.nextAfter) return total
    after = batch.nextAfter
  }
}

export interface KenloSyncResult {
  listingsFound: number
  created: number
  updated: number
  unchanged: number
  paused: number
  republished: number
  skipped: number
}

export async function runKenloSync(): Promise<KenloSyncResult> {
  const client = requireSupabase()
  const { data, error } = await client.functions.invoke('kenlo-sync', { body: {} })
  if (!error) return data as KenloSyncResult
  if ('context' in error && error.context instanceof Response) {
    const status = error.context.status
    let message = ''
    try {
      const body: unknown = await error.context.clone().json()
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') message = body.error
    } catch {
      message = ''
    }
    if (message) throw new Error(message)
    if (status === 404) throw new Error('A função kenlo-sync ainda não foi publicada no Supabase. Rode supabase functions deploy kenlo-sync.')
    throw new Error(`A sincronização com o Kenlo falhou (erro ${status}). Confira os logs da Edge Function kenlo-sync.`)
  }
  throw new Error('Não foi possível conectar à função kenlo-sync. Verifique se ela foi publicada.')
}

export async function getTeam(): Promise<Captor[]> {
  if (!supabase) return demoCaptors
  const [captors, brokers] = await Promise.all([
    supabase.from('captors').select('*').order('name'),
    supabase.from('brokers').select('*').order('name'),
  ])
  if (captors.error) throw captors.error
  if (brokers.error) throw brokers.error
  return [...(captors.data ?? []), ...(brokers.data ?? []).map((broker) => ({ ...broker, name: `${broker.name} · corretor` }))]
}

export async function getPropertyInteractions(
  from?: string,
  toExclusive?: string,
  interactionType?: Extract<PropertyInteractionType, 'email_sent' | 'whatsapp_click'>,
): Promise<PropertyInteraction[]> {
  const client = requireSupabase()
  const pageSize = 500
  const interactions: PropertyInteraction[] = []
  const interactionTypes: PropertyInteractionType[] = interactionType ? [interactionType] : ['email_sent', 'whatsapp_click']
  for (let fromIndex = 0; ; fromIndex += pageSize) {
    let query = client.from('property_interactions').select('*').in('interaction_type', interactionTypes).order('occurred_at', { ascending: false })
    if (from) query = query.gte('occurred_at', from)
    if (toExclusive) query = query.lt('occurred_at', toExclusive)
    const { data, error } = await query.range(fromIndex, fromIndex + pageSize - 1)
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        throw new Error('O histórico de e-mails ainda não está disponível. Aplique a migration do histórico de interações no Supabase e publique novamente a função property-inquiry.')
      }
      throw error
    }
    interactions.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return interactions
}

/** Apaga registros de e-mail/clique. O banco só permite apagar os de imóveis já excluídos; devolve os ids apagados. */
export async function deleteOrphanInteractions(ids: string[]): Promise<string[]> {
  const client = requireSupabase()
  if (!ids.length) return []
  const { data, error } = await client.from('property_interactions').delete().in('id', ids).select('id')
  if (error) throw error
  return (data ?? []).map((row) => row.id)
}

export async function registerPropertyVisit(interaction: PropertyInteraction, type: Extract<PropertyInteractionType, 'visit_requested' | 'visit_completed'>): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('property_interactions').insert({
    property_id: interaction.property_id,
    property_code: interaction.property_code,
    property_title: interaction.property_title,
    property_neighborhood: interaction.property_neighborhood,
    property_city: interaction.property_city,
    property_state: interaction.property_state,
    property_type: interaction.property_type,
    property_purpose: interaction.property_purpose,
    property_status: interaction.property_status,
    property_captor_id: interaction.property_captor_id,
    property_captor_name: interaction.property_captor_name,
    property_created_at: interaction.property_created_at,
    interested_name: interaction.interested_name,
    interested_email: interaction.interested_email,
    interested_phone: interaction.interested_phone,
    interaction_type: type,
    interaction_source: 'admin_panel',
  })
  if (error) throw error
}

export async function trackPropertyWhatsAppClick(propertyId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.functions.invoke('property-inquiry', {
    body: { action: 'track_whatsapp_click', propertyId, visitOrigin: currentVisitOrigin() },
  })
  if (error) throw error
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const defaults: SiteSettings = { id: true, company_name: 'RDS Imóveis', whatsapp: '', contact_email: '', instagram_url: '' }
  if (!supabase) return defaults
  const { data, error } = await supabase.from('public_site_settings').select('*').eq('id', true).maybeSingle()
  if (error) throw error
  return data ?? defaults
}

export async function sendPropertyInquiry(inquiry: PropertyInquiryInput): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.functions.invoke('property-inquiry', { body: { ...inquiry, visitOrigin: currentVisitOrigin() } })
  if (!error) return

  if ('context' in error && error.context instanceof Response) {
    const status = error.context.status
    let body: unknown = null
    try {
      body = await error.context.clone().json()
    } catch {
      try {
        body = await error.context.text()
      } catch {
        body = null
      }
    }
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') throw new Error(body.error)
    if (status === 404) throw new Error('A função de envio ainda não foi publicada no Supabase. Faça o deploy de property-inquiry e tente novamente.')
    if (status === 401) throw new Error('O Supabase recusou a chamada da função. Verifique se property-inquiry foi publicada com verify_jwt = false.')
    if (status === 403) throw new Error('A origem deste site não está autorizada. Confira o secret ALLOWED_ORIGINS da função no Supabase.')
    if (status === 429) throw new Error('Muitas solicitações. Aguarde alguns minutos e tente novamente.')
    if (status === 503) throw new Error('O envio ainda não está configurado. Confira se a migration e os secrets do Resend foram configurados no Supabase.')
    if (status >= 500) throw new Error(`O serviço de envio retornou erro (${status}). Confira os logs da Edge Function property-inquiry no Supabase.`)
    throw new Error(`Não foi possível enviar a solicitação (erro ${status}). Confira os logs da Edge Function property-inquiry no Supabase.`)
  }
  console.error('Property inquiry function request failed:', error)
  throw new Error('Não foi possível conectar à função de envio do Supabase. Verifique se ela foi publicada e tente novamente.')
}

export async function saveSiteSettings(settings: Omit<SiteSettings, 'id'>): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('site_settings').upsert({ id: true, ...settings })
  if (error) throw error
}

const siteLogoFolder = 'site'
const siteLogoTypes = ['image/png', 'image/jpeg', 'image/webp']

/** Envia a nova logo do site, grava em Configurações e apaga o arquivo da logo anterior. Devolve a URL pública. */
export async function uploadSiteLogo(file: File, previousUrl?: string | null): Promise<string> {
  const client = requireSupabase()
  if (!siteLogoTypes.includes(file.type)) throw new Error('Envie a logo em PNG, JPG ou WEBP. Para fundo transparente, use PNG.')
  if (file.size > 5 * 1024 * 1024) throw new Error('A logo precisa ter no máximo 5 MB.')
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${siteLogoFolder}/logo-${Date.now()}.${extension}`
  const { error: uploadError } = await client.storage.from('property-images').upload(path, file, { contentType: file.type, upsert: false })
  if (uploadError) throw uploadError
  const { data } = client.storage.from('property-images').getPublicUrl(path)
  try {
    await saveSiteLogo(data.publicUrl, previousUrl)
  } catch (reason) {
    await client.storage.from('property-images').remove([path])
    throw reason
  }
  return data.publicUrl
}

/** Grava a logo (null = volta para a logo padrão) e remove o arquivo antigo enviado pelo painel. */
export async function saveSiteLogo(url: string | null, previousUrl?: string | null): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('site_settings').update({ logo_url: url }).eq('id', true)
  if (error) throw error
  const marker = `/property-images/${siteLogoFolder}/`
  if (previousUrl && previousUrl !== url && previousUrl.includes(marker)) {
    const oldPath = `${siteLogoFolder}/${previousUrl.split(marker)[1]}`
    await client.storage.from('property-images').remove([oldPath])
  }
}

export async function getDfImoveisCustomerCode(): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('portal_configurations')
    .select('customer_code')
    .eq('portal', 'dfimoveis')
    .maybeSingle()
  if (error) throw error
  return data?.customer_code ?? ''
}

export async function saveDfImoveisCustomerCode(customerCode: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('portal_configurations').upsert({
    portal: 'dfimoveis',
    customer_code: customerCode.trim(),
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function getOlxContactEmail(): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('portal_configurations')
    .select('contact_email')
    .eq('portal', 'olx')
    .maybeSingle()
  if (error) throw error
  return data?.contact_email ?? ''
}

export async function saveOlxContactEmail(contactEmail: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('portal_configurations').upsert({
    portal: 'olx',
    contact_email: contactEmail.trim(),
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function updateTeamMember(kind: 'captor' | 'broker', id: string, active: boolean): Promise<void> {
  const client = requireSupabase()
  const table = kind === 'captor' ? 'captors' : 'brokers'
  const { error } = await client.from(table).update({ active }).eq('id', id)
  if (error) throw error
}

export async function deleteTeamMember(kind: 'captor' | 'broker', id: string): Promise<void> {
  const client = requireSupabase()
  const table = kind === 'captor' ? 'captors' : 'brokers'
  const { error } = await client.from(table).delete().eq('id', id)
  if (error) throw error
}

/** Pasta das fotos da equipe: "team/" é da RDS; outras organizações gravam em "org/<id>/team/" (regra do banco). */
let teamFolder = 'team'
export function setTeamPhotoFolder(organization: { id: string; padrao?: boolean } | null) {
  teamFolder = !organization || organization.padrao !== false ? 'team' : `org/${organization.id}/team`
}

export async function saveTeamMember(kind: 'captor' | 'broker', member: Partial<Captor> & Pick<Captor, 'name'>, id?: string, photo?: File, sourceKind?: 'captor' | 'broker'): Promise<void> {
  const client = requireSupabase()
  let uploadedPath: string | null = null
  let payload = member
  if (photo) {
    const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
    const extension = extensions[photo.type]
    if (!extension) throw new Error('A foto deve estar no formato JPG, PNG ou WEBP.')
    if (photo.size > 12 * 1024 * 1024) throw new Error('A foto deve ter no máximo 12 MB.')
    uploadedPath = `${teamFolder}/${kind}/${crypto.randomUUID()}.${extension}`
    const { error } = await client.storage.from('property-images').upload(uploadedPath, photo, { contentType: photo.type })
    if (error) throw error
    const { data } = client.storage.from('property-images').getPublicUrl(uploadedPath)
    payload = { ...member, photo_url: data.publicUrl }
  }

  try {
    if (id && sourceKind && sourceKind !== kind) {
      const { error } = await client.rpc('move_team_member', {
        p_from_kind: sourceKind,
        p_to_kind: kind,
        p_member_id: id,
        p_name: payload.name,
        p_photo_url: payload.photo_url ?? null,
        p_phone: payload.phone ?? null,
        p_whatsapp: payload.whatsapp ?? null,
        p_email: payload.email ?? null,
        p_description: payload.description ?? null,
        p_active: payload.active ?? true,
      })
      if (error) throw error
    } else {
      const result = kind === 'captor'
        ? id ? await client.from('captors').update(payload).eq('id', id) : await client.from('captors').insert(payload)
        : id ? await client.from('brokers').update(payload).eq('id', id) : await client.from('brokers').insert(payload)
      if (result.error) throw result.error
    }
  } catch (reason) {
    if (uploadedPath) {
      const { error } = await client.storage.from('property-images').remove([uploadedPath])
      if (error) {
        const saveMessage = reason instanceof Error ? reason.message : 'Não foi possível salvar o integrante.'
        throw new Error(`${saveMessage} Também não foi possível remover a foto enviada: ${error.message}`)
      }
    }
    throw reason
  }
}

export async function savePropertyVideos(propertyId: string, videoUrls: string[]): Promise<void> {
  const client = requireSupabase()
  const cleared = await client.from('property_videos').delete().eq('property_id', propertyId)
  if (cleared.error) throw cleared.error
  if (!videoUrls.length) return
  const rows: Omit<PropertyVideo, 'id'>[] = videoUrls.map((url, display_order) => ({ property_id: propertyId, url, display_order }))
  const result = await client.from('property_videos').insert(rows)
  if (result.error) throw result.error
}

export async function saveProperty(input: PropertyInput, id: string | null, photoFiles: File[], videoUrls: string[], links: PropertyLink[], keptImages: PropertyImage[] = [], duplicateImageUrls: string[] = [], activePortals: IntegrationPortal[] = [], newId?: string, positions?: { kept: number[]; added: number[] }): Promise<void> {
  // positions: lugar de cada foto (já salvas e novas) na ordem final; sem ele, as novas vão para o fim.
  const keptPosition = (index: number) => positions?.kept[index] ?? index
  const addedPosition = (index: number) => positions?.added[index] ?? keptImages.length + index
  const client = requireSupabase()
  // O rascunho do editor pode trazer campos que não são colunas (ex.: kenlo, de versões anteriores).
  const { code, kenlo: _kenlo, ...fields } = input as PropertyInput & { kenlo?: unknown }
  void _kenlo
  const payload = code.trim() ? { ...fields, code: code.trim() } : fields
  const saved = id
    ? await client.from('properties').update(payload).eq('id', id).select('id').single()
    // newId: o cadastro já reservou o id, mantendo estável a URL pública do imóvel.
    // upsert para que, se o salvamento falhar no meio e for repetido, não crie um imóvel duplicado.
    : newId
      ? await client.from('properties').upsert({ ...payload, id: newId }).select('id').single()
      : await client.from('properties').insert(payload).select('id').single()
  if (saved.error) throw saved.error
  const propertyId = saved.data.id

  if (videoUrls.length || id) await savePropertyVideos(propertyId, videoUrls)

  const currentLinks = await client.from('property_links').select('id').eq('property_id', propertyId)
  if (currentLinks.error) throw currentLinks.error
  const retainedLinkIds = links.map((link) => link.id).filter(Boolean)
  const removedLinkIds = (currentLinks.data ?? []).map((link) => link.id).filter((linkId) => !retainedLinkIds.includes(linkId))
  if (removedLinkIds.length) {
    const clearedLinks = await client.from('property_links').delete().in('id', removedLinkIds)
    if (clearedLinks.error) throw clearedLinks.error
  }
  if (links.length) {
    const rows = links.map((link, display_order) => ({
      ...(link.id ? { id: link.id } : {}),
      property_id: propertyId,
      name: link.name,
      url: link.url,
      image_url: link.image_url,
      is_public: link.is_public,
      display_order,
    }))
    const result = await client.from('property_links').upsert(rows)
    if (result.error) throw result.error
  }

  const currentImages = await client.from('property_images').select('*').eq('property_id', propertyId)
  if (currentImages.error) throw currentImages.error
  const retainedImageIds = keptImages.map((image) => image.id)
  const removedImages = (currentImages.data ?? []).filter((image) => !retainedImageIds.includes(image.id))
  if (removedImages.length) {
    const removedRows = await client.from('property_images').delete().in('id', removedImages.map((image) => image.id))
    if (removedRows.error) throw removedRows.error
    const paths = removedImages.flatMap((image) => {
      const marker = '/storage/v1/object/public/property-images/'
      const location = image.url.split(marker)[1]
      return location ? [decodeURIComponent(location)] : []
    })
    const unusedPaths: string[] = []
    for (const [index, image] of removedImages.entries()) {
      const { data: references, error } = await client.from('property_images').select('id').eq('url', image.url).limit(1)
      if (error) throw error
      if (!references?.length && paths[index]) unusedPaths.push(paths[index])
    }
    if (unusedPaths.length) {
      const removedFiles = await client.storage.from('property-images').remove(unusedPaths)
      if (removedFiles.error) throw removedFiles.error
    }
  }
  if (keptImages.length) {
    const updatedImages = await Promise.all(keptImages.map((image, index) =>
      client.from('property_images').update({ display_order: keptPosition(index), is_cover: keptPosition(index) === 0 }).eq('id', image.id),
    ))
    const failedUpdate = updatedImages.find((result) => result.error)
    if (failedUpdate?.error) throw failedUpdate.error
  }
  if (photoFiles.length) {
    const rows = await Promise.all(photoFiles.map(async (file, index) => {
      const path = `${propertyId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`
      const uploaded = await client.storage.from('property-images').upload(path, file, { upsert: false })
      if (uploaded.error) throw uploaded.error
      const { data } = client.storage.from('property-images').getPublicUrl(path)
      return { property_id: propertyId, url: data.publicUrl, display_order: addedPosition(index), is_cover: addedPosition(index) === 0 }
    }))
    const result = await client.from('property_images').insert(rows)
    if (result.error) throw result.error
  }
  if (!id && duplicateImageUrls.length) {
    const rows = duplicateImageUrls.map((url, display_order) => ({ property_id: propertyId, url, display_order, is_cover: display_order === 0 }))
    const result = await client.from('property_images').insert(rows)
    if (result.error) throw result.error
  }

  const existingIntegrations = await client.from('imovel_integracoes').select('id, portal, ativo').eq('imovel_id', propertyId)
  if (existingIntegrations.error) throw existingIntegrations.error
  const selectedPortals = new Set(activePortals)
  const existingPortals = new Set((existingIntegrations.data ?? []).map((integration) => integration.portal))
  const updates = (existingIntegrations.data ?? [])
    .filter((integration) => integration.ativo !== selectedPortals.has(integration.portal))
    .map((integration) => client.from('imovel_integracoes').update({ ativo: selectedPortals.has(integration.portal) }).eq('id', integration.id))
  const updateResults = await Promise.all(updates)
  const failedUpdate = updateResults.find((result) => result.error)
  if (failedUpdate?.error) throw failedUpdate.error
  const newIntegrations = activePortals
    .filter((portal) => !existingPortals.has(portal))
    .map((portal) => ({ imovel_id: propertyId, portal, ativo: true, nivel_destaque: 'basico' as const }))
  if (newIntegrations.length) {
    const result = await client.from('imovel_integracoes').insert(newIntegrations)
    if (result.error) throw result.error
  }
}

export async function deleteProperty(id: string): Promise<void> {
  const client = requireSupabase()
  const { data: images, error: imageError } = await client.from('property_images').select('url').eq('property_id', id)
  if (imageError) throw imageError
  const { error } = await client.from('properties').delete().eq('id', id)
  if (error) throw error
  const urls = [...new Set((images ?? []).map((image) => image.url))]
  const unusedPaths: string[] = []
  for (const url of urls) {
    const { data: references, error: referenceError } = await client.from('property_images').select('id').eq('url', url).limit(1)
    if (referenceError) throw referenceError
    const marker = '/storage/v1/object/public/property-images/'
    const location = url.split(marker)[1]
    if (!references?.length && location) unusedPaths.push(decodeURIComponent(location))
  }
  if (unusedPaths.length) {
    const { error: storageError } = await client.storage.from('property-images').remove(unusedPaths)
    if (storageError) throw storageError
  }
}

export interface PortalListing {
  integration: PropertyIntegration
  property: Property
}

export async function getPortalListings(portal: IntegrationPortal): Promise<PortalListing[]> {
  const client = requireSupabase()
  const integrations = await client.from('imovel_integracoes').select('*').eq('portal', portal).eq('ativo', true)
  if (integrations.error) throw integrations.error
  const uniqueIntegrations = [...new Map((integrations.data ?? []).map((integration) => [integration.imovel_id, integration])).values()]
  if (!uniqueIntegrations.length) return []
  const ids = uniqueIntegrations.map((integration) => integration.imovel_id)
  const [properties, images] = await Promise.all([
    client.from('properties').select('*').in('id', ids),
    client.from('property_images').select('*').in('property_id', ids).order('display_order'),
  ])
  if (properties.error) throw properties.error
  if (images.error) throw images.error
  const propertyMap = new Map((properties.data ?? []).map((property) => [property.id, {
    ...property,
    property_images: images.data?.filter((image) => image.property_id === property.id) ?? [],
  } as Property]))
  return uniqueIntegrations.flatMap((integration) => {
    const property = propertyMap.get(integration.imovel_id)
    return property ? [{ integration, property }] : []
  })
}

export async function updatePortalHighlightLevel(integrationId: string, level: PortalHighlightLevel): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('imovel_integracoes').update({ nivel_destaque: level }).eq('id', integrationId)
  if (error) throw error
}

export async function updatePropertyStatus(id: string, status: Property['status']): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('properties').update({ status }).eq('id', id)
  if (error) throw error
}

export { isSupabaseConfigured }
