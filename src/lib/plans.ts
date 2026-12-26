// Planos à venda no site e início da assinatura (pedido aguardando pagamento). Preços e recursos vêm do banco.
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from './supabase'

export interface Plan {
  id: string
  nome: string
  descricao: string | null
  preco_mensal_centavos: number | null
  limite_imoveis_ativos: number | null
  limite_usuarios: number | null
  destaque: boolean
  itens: string[]
}

export interface SignupInput {
  plano: string
  tipo: 'imobiliaria' | 'autonomo'
  organizacao: string
  nome: string
  login: string
  senha: string
  aceite: boolean
}

export interface SignupOrder {
  numero: number
  expira_em: string
  plano: string
  valor_centavos: number
  login: string
}

export interface SignupResult {
  pedido: SignupOrder
  pagamento: { disponivel: boolean; url?: string }
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 2 })
export const formatPrice = (cents: number) => currency.format(cents / 100)

export async function getPlans(): Promise<Plan[]> {
  if (!supabase) return []
  // planos não está no tipo gerado do banco: consulta sem tipo, com o formato conferido abaixo.
  const { data, error } = await (supabase as unknown as SupabaseClient).from('planos').select('id, nome, descricao, preco_mensal_centavos, limite_imoveis_ativos, limite_usuarios, destaque, recursos, ordem').eq('ativo', true).order('ordem')
  if (error) throw new Error('Não foi possível carregar os planos agora.')
  return ((data ?? []) as Array<Omit<Plan, 'itens'> & { recursos: { itens?: unknown } | null }>)
    .filter((plan) => plan.preco_mensal_centavos != null)
    .map(({ recursos, ...plan }) => ({ ...plan, destaque: Boolean(plan.destaque), itens: Array.isArray(recursos?.itens) ? recursos.itens.filter((item): item is string => typeof item === 'string') : [] }))
}

/** Registra o pedido (a conta só é criada depois do pagamento confirmado). */
export async function startSignup(input: SignupInput): Promise<SignupResult> {
  if (!supabase) throw new Error('Cadastro indisponível no momento.')
  const { data, error } = await supabase.functions.invoke('assinatura-cadastro', { body: input })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? 'Não foi possível registrar o pedido. Tente novamente.')
  }
  if (!data?.pedido) throw new Error('Não foi possível registrar o pedido. Tente novamente.')
  return data as SignupResult
}
