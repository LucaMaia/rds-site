// Avaliação Mercadológica: tipos e chamadas. Seleção de comparáveis e cálculos ficam no banco
// (supabase/migrations/20261217210000_avaliacao_mercadologica.sql); aqui nada é recalculado.
import { supabase } from './supabase'
import type { PropertyStatus, Purpose } from '../types'

export type ValuationPurpose = 'VENDA' | 'ALUGUEL'

/** Dados enviados ao banco. Os de "só relatório" não existem na base, por isso não entram no cálculo. */
export interface ValuationInput {
  imovel_id?: string
  codigo?: string
  foto?: string
  finalidade: ValuationPurpose
  categoria: string
  regiao: string
  bairro?: string
  endereco?: string
  area_privativa?: number
  area_construida?: number
  area_terreno?: number
  quartos?: number
  suites?: number
  banheiros?: number
  vagas?: number
  acabamento?: string
  conservacao?: string
  idade?: number
  valor_referencia?: number
}

export interface Comparable {
  id: string; codigo: string; titulo: string; categoria: string; regiao: string; bairro: string
  /** 1 = mesmo bairro, 2 = mesma região, 3 = região que faz divisa */
  nivel: 1 | 2 | 3
  area: number; quartos: number | null; suites: number | null; banheiros: number | null; vagas: number | null
  preco: number; preco_m2: number; semelhanca: number; foto: string | null
}

export type QualityClass = 'LIMITADA' | 'RAZOAVEL' | 'CONSISTENTE'

export interface ValuationResult {
  criterios_versao: string; avaliado_em: string
  finalidade: ValuationPurpose; categoria: string; regiao: string; bairro: string | null; imovel_codigo: string | null
  base_area: 'TERRENO' | 'PRIVATIVA'; area: number; nivel: 0 | 1 | 2 | 3; quantidade: number
  valor_conservador: number | null; valor_mercado: number | null; valor_superior: number | null
  preco_medio: number | null; preco_mediano: number | null; preco_min: number | null; preco_max: number | null
  m2_medio: number | null; m2_mediano: number | null; m2_q1: number | null; m2_q3: number | null; area_mediana: number | null
  qualidade: { classe: QualityClass; quantidade: number; proximidade: number; semelhanca: number; consistencia: number; mesmo_bairro: number | null; semelhanca_media: number | null; dispersao: number | null }
  comparaveis: Comparable[]
  desconsiderados: Array<{ id: string; codigo: string; bairro: string; motivo: string }>
  por_bairro: Array<{ regiao: string; bairro: string; quantidade: number; m2_mediano: number }>
}

export interface SavedValuation {
  id: string; numero: number; origem: 'CADASTRADO' | 'EXTERNO'; imovel_id: string | null; imovel_codigo: string | null; descricao: string
  dados: ValuationInput; resultado: ValuationResult
  valor_conservador: number; valor_mercado: number; valor_superior: number
  quantidade_comparaveis: number; qualidade: QualityClass; criterios_versao: string
  criado_por: string | null; criado_por_nome: string; criado_em: string
}
const SUMMARY: string = 'id,numero,origem,descricao,valor_mercado,quantidade_comparaveis,qualidade,criado_por_nome,criado_em,resultado->>finalidade'
export type ValuationSummary = Pick<SavedValuation, 'id' | 'numero' | 'origem' | 'descricao' | 'valor_mercado' | 'quantidade_comparaveis' | 'qualidade' | 'criado_por_nome' | 'criado_em'> & { finalidade: ValuationPurpose }

export interface PropertyOption {
  id: string; codigo: string; titulo: string; status: PropertyStatus; finalidade: Purpose; categoria: string; regiao: string; bairro: string
  endereco: string | null; preco_venda: number | null; preco_aluguel: number | null; area_privativa: number | null; area_terreno: number | null
  quartos: number | null; suites: number | null; banheiros: number | null; vagas: number | null; ano_construcao: number | null; foto: string | null
}

export interface ValuationOptions { categorias: string[]; bairros: Array<{ regiao: string; bairro: string }> }

export const MIN_COMPARABLES = 3
export const GOOD_SAMPLE = 5
export const HISTORY_PAGE = 10
export const qualityNames: Record<QualityClass, string> = { LIMITADA: 'Amostra limitada', RAZOAVEL: 'Amostra razoável', CONSISTENTE: 'Amostra consistente' }
export const levelNames: Record<number, string> = { 1: 'Mesmo bairro', 2: 'Mesma região', 3: 'Região vizinha' }
/** Terreno, chácara e área são comparados pela área do terreno; os demais, pela privativa. */
export const usesLandArea = (category: string) => ['Terreno', 'Chácara', 'Área'].includes(category)
export const DISCLAIMER = 'Esta avaliação é uma estimativa mercadológica elaborada com base nos preços anunciados de imóveis semelhantes disponíveis na base de dados da RDS Imóveis na data da consulta. Os valores anunciados não representam necessariamente os valores efetivos de transação. Este documento não substitui laudo técnico de avaliação imobiliária elaborado por profissional habilitado.'

/** De onde vieram os comparáveis, em uma frase. Usada na tela e no PDF. */
export function scopeText(result: ValuationResult): string {
  const total = (level: number) => result.comparaveis.filter((item) => item.nivel === level).length
  const parts = [[total(1), 'do mesmo bairro'], [total(2), `de outros bairros de ${result.regiao}`], [total(3), 'de regiões que fazem divisa']].filter(([amount]) => amount) as Array<[number, string]>
  return parts.map(([amount, place]) => `${amount} ${place}`).join(', ').replace(/, ([^,]*)$/, ' e $1')
}

function client() {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}

function fail(error: { code?: string; message: string }): never {
  if (['PGRST202', 'PGRST205', '42883', '42P01'].includes(error.code ?? '')) throw new Error('A avaliação ainda não está disponível neste banco. Aplique a migration 20261217210000_avaliacao_mercadologica.sql no Supabase.')
  // 22023 e 42501 já vêm do banco com mensagem em português.
  throw new Error(['22023', '42501'].includes(error.code ?? '') ? error.message : `Não foi possível concluir: ${error.message}`)
}

export async function getValuationOptions(): Promise<ValuationOptions> {
  const { data, error } = await client().rpc('opcoes_avaliacao')
  if (error) fail(error)
  return data as unknown as ValuationOptions
}

export async function searchValuationProperties(term: string): Promise<PropertyOption[]> {
  const { data, error } = await client().rpc('buscar_imoveis_avaliacao', { p_termo: term })
  if (error) fail(error)
  return data as unknown as PropertyOption[]
}

export async function evaluateProperty(input: ValuationInput): Promise<ValuationResult> {
  const { data, error } = await client().rpc('avaliar_imovel', { p_dados: input })
  if (error) fail(error)
  return data as unknown as ValuationResult
}

export async function saveValuation(input: ValuationInput): Promise<SavedValuation> {
  const { data, error } = await client().rpc('salvar_avaliacao', { p_dados: input })
  if (error) fail(error)
  return data as unknown as SavedValuation
}

export async function listValuations(term: string, page: number): Promise<{ rows: ValuationSummary[]; total: number }> {
  let query = client().from('avaliacoes_mercadologicas').select(SUMMARY, { count: 'exact' })
  const clean = term.trim().replace(/[\\%_]/g, '\\$&')
  if (clean) query = query.ilike('descricao', `%${clean}%`)
  const { data, error, count } = await query.order('numero', { ascending: false }).range((page - 1) * HISTORY_PAGE, page * HISTORY_PAGE - 1)
  // Página além do fim (a busca mudou): volta vazia e a tela se ajusta pelo total.
  if (error?.code === 'PGRST103') return { rows: [], total: 0 }
  if (error) fail(error)
  return { rows: data as unknown as ValuationSummary[], total: count ?? 0 }
}

export async function getValuation(id: string): Promise<SavedValuation> {
  const { data, error } = await client().from('avaliacoes_mercadologicas').select('*').eq('id', id).single()
  if (error) fail(error)
  return data as unknown as SavedValuation
}
