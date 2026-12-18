// Central de Acompanhamento do imóvel: propostas, visitas, números reais e link do proprietário.
// Toda a proteção fica no banco (RLS e funções): aqui só chamamos o que o banco permite.
import { supabase } from './supabase'
import { dfImoveisMissingFields } from './dfimoveis'
import { vrsyncMissingFields } from './vrsync'
import { wimoveisMissingFields } from './wimoveis'
import type { IntegrationPortal, Property } from '../types'

export interface TrackingVideo {
  video_id: string; titulo: string | null; miniatura: string | null; publicado_em: string | null; disponivel: boolean
  visualizacoes: number | null; curtidas: number | null; comentarios: number | null; atualizado_em: string | null
}
export interface TrackingNumbers {
  periodo: { de: string; ate: string }
  visualizacoes: number; visualizacoes_total: number; visualizacoes_desde: string | null
  whatsapp: number; formulario: number; emails_entregues: number
  serie: Array<{ dia: string; visualizacoes: number; interacoes: number }>
  youtube: TrackingVideo[]
}
export type TrackingProperty = Pick<Property, 'id' | 'code' | 'title' | 'type' | 'purpose' | 'status' | 'state' | 'city' | 'neighborhood' | 'zip_code' | 'description'
  | 'sale_price' | 'rent_price' | 'private_area' | 'total_area' | 'land_area' | 'bedrooms' | 'bathrooms' | 'dfimoveis_type' | 'dfimoveis_subtype' | 'olx_property_type' | 'created_at'> & {
  anunciado_desde: string | null
  fotos: string[]
  portais: Array<{ portal: IntegrationPortal; ativo: boolean; desde: string }>
}
export interface TrackingInteraction { id: string; tipo: 'whatsapp_click' | 'contact_received' | 'email_sent'; quando: string; nome: string | null; email: string | null; telefone: string | null; origem: string | null }
export interface AdminTracking { imovel: TrackingProperty; numeros: TrackingNumbers; interacoes: TrackingInteraction[] }
export interface OwnerTracking { imovel: TrackingProperty; numeros: TrackingNumbers; propostas: Array<{ data: string; valor: number | null }>; visitas: Array<{ data: string }>; gerado_em: string }

export interface Proposal { id: string; imovel_id: string; recebida_em: string; interessado: string; valor: number; mostrar_valor: boolean; observacoes: string | null; criado_em: string; atualizado_em: string | null }
export interface Visit { id: string; imovel_id: string; visitada_em: string; interessado: string; observacoes: string | null; criado_em: string; atualizado_em: string | null }
export interface OwnerLink { id: string; token: string; criado_em: string; ultimo_acesso_em: string | null; acessos: number }
export interface TrackingLogEntry { id: number; registro: 'proposta' | 'visita' | 'link'; acao: 'criado' | 'alterado' | 'excluido' | 'revogado'; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; criado_em: string }

function client() {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}
function fail(error: { code?: string; message: string }): never {
  if (['PGRST202', '42883', 'PGRST205', '42P01'].includes(error.code ?? '')) throw new Error('O acompanhamento ainda não está disponível neste banco. Aplique a migration 20261218150000_acompanhamento_imovel.sql no Supabase.')
  if (error.code === '42501') throw new Error(error.message.startsWith('permission denied') ? 'Você não tem permissão para esta ação.' : error.message)
  if (error.code === '23514') throw new Error('Confira os campos: nome obrigatório (até 200 letras), valor maior que zero e observações com até 4.000 letras.')
  throw new Error(`Não foi possível concluir: ${error.message}`)
}

export async function getAdminTracking(propertyId: string, from?: string, to?: string): Promise<AdminTracking> {
  const { data, error } = await client().rpc('acompanhamento_admin', { p_imovel: propertyId, p_de: from || null, p_ate: to || null })
  if (error) fail(error)
  return data as AdminTracking
}

/** Visão do proprietário (sem conta). Devolve null para link inválido ou revogado. */
export async function getOwnerTracking(token: string): Promise<OwnerTracking | null> {
  const { data, error } = await client().rpc('acompanhamento_proprietario', { p_token: token })
  if (error) fail(error)
  return (data as OwnerTracking | null) ?? null
}

export async function listProposals(propertyId: string): Promise<Proposal[]> {
  const { data, error } = await client().from('imovel_propostas').select('*').eq('imovel_id', propertyId).order('recebida_em', { ascending: false }).order('criado_em', { ascending: false })
  if (error) fail(error)
  return (data ?? []) as Proposal[]
}
export type ProposalInput = Pick<Proposal, 'recebida_em' | 'interessado' | 'valor' | 'mostrar_valor' | 'observacoes'>
export async function saveProposal(propertyId: string, input: ProposalInput, id?: string) {
  const row = { ...input, interessado: input.interessado.trim(), observacoes: input.observacoes?.trim() || null }
  const { error } = id
    ? await client().from('imovel_propostas').update(row).eq('id', id).eq('imovel_id', propertyId)
    : await client().from('imovel_propostas').insert({ ...row, imovel_id: propertyId })
  if (error) fail(error)
}
export async function deleteProposal(propertyId: string, id: string) {
  const { error } = await client().from('imovel_propostas').delete().eq('id', id).eq('imovel_id', propertyId)
  if (error) fail(error)
}

export async function listVisits(propertyId: string): Promise<Visit[]> {
  const { data, error } = await client().from('imovel_visitas').select('*').eq('imovel_id', propertyId).order('visitada_em', { ascending: false }).order('criado_em', { ascending: false })
  if (error) fail(error)
  return (data ?? []) as Visit[]
}
export type VisitInput = Pick<Visit, 'visitada_em' | 'interessado' | 'observacoes'>
export async function saveVisit(propertyId: string, input: VisitInput, id?: string) {
  const row = { ...input, interessado: input.interessado.trim(), observacoes: input.observacoes?.trim() || null }
  const { error } = id
    ? await client().from('imovel_visitas').update(row).eq('id', id).eq('imovel_id', propertyId)
    : await client().from('imovel_visitas').insert({ ...row, imovel_id: propertyId })
  if (error) fail(error)
}
export async function deleteVisit(propertyId: string, id: string) {
  const { error } = await client().from('imovel_visitas').delete().eq('id', id).eq('imovel_id', propertyId)
  if (error) fail(error)
}

export async function getOwnerLink(propertyId: string): Promise<OwnerLink | null> {
  const { data, error } = await client().from('imovel_links_proprietario').select('id,token,criado_em,ultimo_acesso_em,acessos').eq('imovel_id', propertyId).is('revogado_em', null).maybeSingle()
  if (error) fail(error)
  return (data as OwnerLink | null) ?? null
}
/** Cria um link novo; se já havia um, o anterior para de funcionar. */
export async function generateOwnerLink(propertyId: string): Promise<void> {
  const { error } = await client().rpc('gerar_link_acompanhamento', { p_imovel: propertyId })
  if (error) fail(error)
}
export async function revokeOwnerLink(propertyId: string): Promise<void> {
  const { error } = await client().rpc('revogar_link_acompanhamento', { p_imovel: propertyId })
  if (error) fail(error)
}
export const ownerLinkUrl = (token: string) => `${window.location.origin}/acompanhamento/${token}`

export async function getTrackingLog(propertyId: string): Promise<TrackingLogEntry[]> {
  const { data, error } = await client().from('imovel_acompanhamento_historico').select('id,registro,acao,antes,depois,criado_em').eq('imovel_id', propertyId).order('criado_em', { ascending: false }).limit(200)
  if (error) fail(error)
  return (data ?? []) as TrackingLogEntry[]
}

// ---- Portais: situação real, com as mesmas regras que montam os XML enviados aos portais.
export type PortalState = 'publicado' | 'pendente' | 'erro' | 'nao_publicado'
export const portalStateNames: Record<PortalState, string> = { publicado: 'Publicado', pendente: 'Pendente', erro: 'Erro na publicação', nao_publicado: 'Não publicado' }
export const trackingPortals: Array<{ portal: IntegrationPortal; name: string; detail: string; logo: string }> = [
  { portal: 'olx', name: 'Grupo OLX', detail: 'ZAP Imóveis, Viva Real e OLX', logo: '/portals/olx.png' },
  { portal: 'dfimoveis', name: 'DF Imóveis', detail: 'dfimoveis.com.br', logo: '/portals/dfimoveis.png' },
  { portal: 'wimoveis', name: 'Wimóveis', detail: 'wimoveis.com.br', logo: '/portals/wimoveis.png' },
]
export interface PortalSituation { portal: IntegrationPortal; state: PortalState; since: string | null; missing: string[]; reason: string }

export function portalSituations(property: TrackingProperty): PortalSituation[] {
  const base = { ...property, description: property.description ?? '', property_images: property.fotos.map((url) => ({ url })) }
  return trackingPortals.map(({ portal }) => {
    const row = property.portais.find((item) => item.portal === portal)
    if (!row?.ativo) return { portal, state: 'nao_publicado', since: null, missing: [], reason: 'O imóvel não foi enviado a este portal.' }
    const missing = portal === 'dfimoveis' ? dfImoveisMissingFields(base) : portal === 'olx' ? vrsyncMissingFields(base) : wimoveisMissingFields(base)
    if (property.status === 'VENDIDO' || property.status === 'ALUGADO') return { portal, state: 'nao_publicado', since: null, missing: [], reason: 'Imóvel encerrado: saiu do arquivo enviado ao portal.' }
    if (property.status !== 'PUBLICADO') return { portal, state: missing.length ? 'erro' : 'pendente', since: row.desde, missing, reason: missing.length ? 'Faltam dados exigidos pelo portal.' : 'Será enviado quando o imóvel voltar a ficar publicado.' }
    if (missing.length) return { portal, state: 'erro', since: row.desde, missing, reason: 'Faltam dados exigidos pelo portal: o imóvel fica fora do arquivo enviado.' }
    return { portal, state: 'publicado', since: row.desde, missing: [], reason: 'No arquivo enviado ao portal.' }
  })
}

/** Dias corridos desde a data (no fuso de Brasília). */
export function daysSince(iso: string | null): number | null {
  if (!iso) return null
  const day = (value: number | string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(value))
  return Math.max(0, Math.round((Date.parse(day(Date.now())) - Date.parse(day(iso))) / 86_400_000))
}
export const dateText = (iso: string | null) => iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso.length === 10 ? `${iso}T12:00:00-03:00` : iso)) : '—'
export const interactionsOf = (numbers: TrackingNumbers) => numbers.whatsapp + numbers.formulario
/** Soma de um número do YouTube; null quando nenhum vídeo tem esse dado. */
export function youtubeTotal(videos: TrackingVideo[], key: 'visualizacoes' | 'curtidas' | 'comentarios'): number | null {
  const values = videos.filter((video) => video.disponivel && video[key] != null).map((video) => Number(video[key]))
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null
}
/** Valor de proposta: mostra centavos só quando existem. */
export const proposalMoney = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(value)
