// Painel de assinaturas (administrador geral da RDS): pedidos dos planos Start, Pro e Business e a situação de cada cliente.
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type SubscriptionSituation =
  | 'solicitacao' | 'solicitacao_expirada' | 'solicitacao_cancelada'
  | 'ativa' | 'pendente' | 'bloqueada' | 'expirada'

export interface SubscriptionRow {
  id: string
  numero: number
  criado_em: string
  expira_em: string
  pago_em: string | null
  plano: string
  valor_centavos: number
  tipo: 'imobiliaria' | 'autonomo'
  nome_organizacao: string
  nome_responsavel: string
  email: string | null
  login: string
  erro: string | null
  periodo_fim: string | null
  inadimplente_desde: string | null
  cancelada_em: string | null
  situacao: SubscriptionSituation
  ultimo_pagamento: { status: string; vencimento: string; pago_em: string | null; metodo: string | null } | null
}

/** Só pedidos que ainda não foram pagos podem ser apagados. */
export const isRequest = (situation: SubscriptionSituation) => situation.startsWith('solicitacao')

export async function getSubscriptionPanel(): Promise<SubscriptionRow[]> {
  if (!supabase) return []
  const { data, error } = await (supabase as unknown as SupabaseClient).rpc('painel_assinaturas')
  if (error) throw new Error(error.code === '42501' ? 'Acesso restrito ao administrador da RDS.' : 'Não foi possível carregar as assinaturas agora.')
  return Array.isArray(data) ? data as SubscriptionRow[] : []
}

export async function deleteSubscriptionRequest(id: string): Promise<void> {
  if (!supabase) throw new Error('Indisponível no momento.')
  const { data, error } = await supabase.functions.invoke('assinatura-admin', { body: { acao: 'apagar_solicitacao', pedido: id } })
  if (error) {
    const context = (error as { context?: Response }).context
    const body = context ? await context.json().catch(() => null) as { error?: string } | null : null
    throw new Error(body?.error ?? 'Não foi possível apagar a solicitação agora.')
  }
  if ((data as { error?: string } | null)?.error) throw new Error((data as { error: string }).error)
}
