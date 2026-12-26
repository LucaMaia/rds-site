// Organização (imobiliária ou corretor autônomo) do usuário logado, com papel, plano e uso. Tudo calculado no banco.
import { supabase } from './supabase'

export type OrganizationRole = 'proprietario' | 'administrador' | 'gerente' | 'corretor' | 'leitura'
export type SubscriptionStatus = 'teste' | 'ativa' | 'inadimplente' | 'suspensa' | 'cancelada' | 'cortesia'

export interface MyOrganization {
  id: string
  nome: string
  slug: string
  tipo: 'imobiliaria' | 'autonomo'
  /** Organização padrão (a RDS): só ela tem site público, portais, YouTube e inteligência de mercado por enquanto. */
  padrao?: boolean
  papel: OrganizationRole | null
  plano: { id: string; nome: string; limite_imoveis_ativos: number | null; limite_usuarios: number | null } | null
  assinatura: { status: SubscriptionStatus; teste_ate: string | null; periodo_fim: string | null } | null
  uso: { imoveis_ativos: number; imoveis_total: number; usuarios: number }
}

export const roleNames: Record<OrganizationRole, string> = {
  proprietario: 'Proprietário', administrador: 'Administrador', gerente: 'Gerente', corretor: 'Corretor', leitura: 'Somente leitura',
}

export const subscriptionNames: Record<SubscriptionStatus, string> = {
  teste: 'Período de teste', ativa: 'Ativa', inadimplente: 'Pagamento em atraso', suspensa: 'Suspensa', cancelada: 'Cancelada', cortesia: 'Cortesia',
}

/** null quando o banco ainda não tem a estrutura de organizações (migration 20261227120000) ou o usuário não é membro. */
export async function getMyOrganization(): Promise<MyOrganization | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('minha_organizacao')
  if (error) {
    if (['PGRST202', '42883'].includes(error.code ?? '')) return null
    throw new Error(`Não foi possível carregar a organização: ${error.message}`)
  }
  return (data as unknown as MyOrganization | null) ?? null
}

/** O que o usuário pode fazer no painel, pelo papel na organização. O banco aplica as mesmas regras (RLS). */
export interface PanelAccess {
  role: OrganizationRole
  /** Organização padrão (RDS): módulos do site, portais, YouTube e mercado. */
  defaultOrg: boolean
  /** Cadastra e edita imóveis. */
  canEdit: boolean
  /** Exclui imóveis e cuida da equipe (captadores, corretores e membros). */
  canManage: boolean
  /** Configurações do site, portais, YouTube e notificações (administração geral da RDS). */
  siteAdmin: boolean
}

export function panelAccess(role: OrganizationRole, defaultOrg: boolean): PanelAccess {
  const canManage = ['proprietario', 'administrador', 'gerente'].includes(role)
  return {
    role, defaultOrg,
    canEdit: role !== 'leitura',
    canManage,
    siteAdmin: defaultOrg && (role === 'proprietario' || role === 'administrador'),
  }
}

/** Papel vindo do perfil antigo (admin/consultor), para quando o banco ainda não tem organizações. */
export function legacyRole(role: string | null | undefined): OrganizationRole | null {
  return role === 'admin' ? 'proprietario' : role === 'consultor' ? 'leitura' : null
}

/** Papéis que quem gerencia pode dar (o banco confere de novo). */
export function assignableRoles(mine: OrganizationRole): OrganizationRole[] {
  if (mine === 'proprietario') return ['proprietario', 'administrador', 'gerente', 'corretor', 'leitura']
  if (mine === 'administrador') return ['administrador', 'gerente', 'corretor', 'leitura']
  if (mine === 'gerente') return ['gerente', 'corretor', 'leitura']
  return []
}

export const roleDescriptions: Record<OrganizationRole, string> = {
  proprietario: 'Tudo, inclusive dar acesso de administrador',
  administrador: 'Tudo, exceto mexer no proprietário',
  gerente: 'Imóveis, exclusões e equipe',
  corretor: 'Cadastra e edita imóveis',
  leitura: 'Só consulta',
}

export interface OrganizationMember {
  user_id: string
  nome: string
  login: string
  papel: OrganizationRole
  desde: string
  eu: boolean
  ultimo_acesso: string | null
}

function requireClient() {
  if (!supabase) throw new Error('Supabase não configurado.')
  return supabase
}

/** null quando o banco ainda não tem a gestão de membros (migration 20261228120000). */
export async function listMembers(): Promise<OrganizationMember[] | null> {
  const { data, error } = await requireClient().rpc('membros_da_organizacao')
  if (error) {
    if (['PGRST202', '42883'].includes(error.code ?? '')) return null
    throw new Error(error.message)
  }
  return (data as unknown as OrganizationMember[] | null) ?? []
}

export async function changeMemberRole(userId: string, role: OrganizationRole): Promise<void> {
  const { error } = await requireClient().rpc('alterar_papel_membro', { p_user: userId, p_papel: role })
  if (error) throw new Error(error.message)
}

export async function removeMember(userId: string): Promise<void> {
  const { error } = await requireClient().rpc('remover_membro', { p_user: userId })
  if (error) throw new Error(error.message)
}

/** Cria a conta (login + senha) e coloca na equipe. Login sem @ vira usuário do painel (como no login). */
export async function createMember(member: { nome: string; login: string; senha: string; papel: OrganizationRole }): Promise<void> {
  const { data, error } = await requireClient().functions.invoke('organizacao-membros', { body: member })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? error.message)
  }
  if (data && typeof data === 'object' && 'error' in data) throw new Error(String((data as { error: unknown }).error))
}
