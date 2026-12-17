/**
 * Inteligência Imobiliária: leitura agregada da carteira. Os cálculos ficam todos na função SQL
 * inteligencia_imobiliaria (migration 20261217180000); o navegador recebe só os totais já prontos.
 */
import { supabase } from './supabase'
import type { PropertyStatus } from '../types'

/** Com menos imóveis que isso, a média não é exibida: um ou dois anúncios não representam uma região. */
export const MIN_SAMPLE = 3
export const UNKNOWN_REGION = 'Região não identificada'

export type PriceKind = 'VENDA' | 'ALUGUEL'
export type AreaBasis = 'CONSTRUIDA' | 'TERRENO'

const LAND_TYPES = ['Terreno', 'Chácara', 'Área']
export const basisForType = (type: string): AreaBasis => LAND_TYPES.includes(type) ? 'TERRENO' : 'CONSTRUIDA'

export interface MarketFilters { region: string; neighborhood: string; type: string; purpose: PriceKind | ''; status: PropertyStatus | ''; from: string; to: string }
export const emptyMarketFilters: MarketFilters = { region: '', neighborhood: '', type: '', purpose: '', status: '', from: '', to: '' }

export interface MarketGroup {
  regiao: string
  /** null nos totais por região. */
  bairro: string | null
  no_df: boolean
  total: number
  disponiveis: number
  preco_medio: number | null
  preco_min: number | null
  preco_max: number | null
  n_preco: number
  m2_medio: number | null
  n_m2: number
  tipos: Array<{ tipo: string; total: number }>
}

export interface MarketReport {
  opcoes: {
    regioes: string[] | null
    bairros: Array<{ regiao: string; bairro: string }> | null
    tipos: string[] | null
    status: PropertyStatus[] | null
    venda: number
    aluguel: number
    primeiro_cadastro: string | null
  }
  geral: { total: number; disponiveis: number; na_media: number; preco_medio: number | null; preco_mediano: number | null; n_preco: number; m2_medio: number | null; n_m2: number }
  regioes: MarketGroup[]
  bairros: MarketGroup[]
  tipos: Array<{ tipo: string; total: number }>
  finalidades: { venda: number; aluguel: number; ambos: number }
  qualidade: { sem_regiao: string[]; sem_preco: string[]; sem_area: string[]; repetidos: string[] }
}

export async function getMarketReport(filters: MarketFilters, priceKind: PriceKind, basis: AreaBasis): Promise<MarketReport> {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  const { data, error } = await supabase.rpc('inteligencia_imobiliaria', {
    p_regiao: filters.region || null,
    p_bairro: filters.neighborhood || null,
    p_tipo: filters.type || null,
    p_finalidade: filters.purpose || null,
    p_status: filters.status || null,
    p_de: filters.from || null,
    p_ate: filters.to || null,
    p_valores: priceKind,
    p_base_area: basis,
  })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error('A análise ainda não está disponível neste banco. Aplique a migration 20261217180000_inteligencia_imobiliaria.sql no Supabase.')
    throw new Error(`Não foi possível carregar a análise: ${error.message}`)
  }
  return data as unknown as MarketReport
}
