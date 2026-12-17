// Histórico e Tendências: tipos e chamadas. Todos os números vêm agregados do banco
// (supabase/migrations/20261218100000_historico_mercado.sql); o navegador nunca recebe eventos individuais.
import { supabase } from './supabase'
import type { AreaBasis, PriceKind } from './marketIntelligence'
import type { PropertyStatus } from '../types'

export interface HistoryFilters { from: string; to: string; region: string; neighborhood: string; type: string; purpose: '' | PriceKind; status: '' | PropertyStatus }
export interface PricePoint { dia: string; regiao: string | null; n: number; n_m2: number; medio: number | null; mediano: number | null; m2: number | null }
export interface CountPoint { dia: string; n: number }
export interface NamedTotal { nome: string; total: number; regiao?: string }
export interface RankedProperty {
  id: string; codigo: string; tipo: string; bairro: string; regiao: string; status: PropertyStatus; finalidade: string; preco_venda: number | null; preco_aluguel: number | null
  visualizacoes: number; antes: number | null; whatsapp: number; solicitacoes: number; foto: string | null
}
export interface Performance { por: 'regiao' | 'tipo' | 'finalidade' | 'geral'; nome: string; visualizacoes: number; whatsapp: number; solicitacoes: number; taxa: number | null }
export type DemandClass = 'MAIOR' | 'MENOR' | 'EQUILIBRADO' | 'SEM_OFERTA'
export interface RegionDemand { regiao: string; oferta: number; pesquisas: number; visualizacoes: number; preco_medio: number | null; m2_medio: number | null; relacao: number | null; maior_oferta: boolean; classe: DemandClass | null }

export interface HistoryReport {
  de: string; ate: string; passo: 'day' | 'week' | 'month'; gerado_em: string
  coleta: { precos: string | null; pesquisas: string | null; visualizacoes: string | null; contatos: string | null }
  opcoes: { bairros: Array<{ regiao: string; bairro: string | null }> | null; tipos: string[] | null }
  precos: {
    series: PricePoint[]; oferta: CountPoint[]; acompanhados: number; alterados: number; aumentaram: number; reduziram: number
    mudancas: Array<{ imovel_id: string; codigo: string; bairro: string; antes: number; preco: number; em: string }>
  }
  pesquisas: { total: number; sem_local: number; nao_reconhecidas: number; regioes: NamedTotal[]; bairros: NamedTotal[]; tipos: NamedTotal[]; finalidades: NamedTotal[]; faixas: Array<{ minimo: number | null; maximo: number | null; finalidade: string | null; total: number }>; serie: CountPoint[] }
  visualizacoes: { total: number; imoveis: number; antes: number | null; ranking: RankedProperty[]; desempenho: Performance[]; origens: NamedTotal[]; dispositivos: NamedTotal[]; serie: CountPoint[] }
  oferta: RegionDemand[]
}

export interface PriceHistory { imovel_id: string; codigo: string; registros: Array<{ preco: number; anterior: number | null; em: string; origem: string; usuario: string | null }> }

export const MIN_RATE_VIEWS = 30
export const MIN_SEARCHES = 30
export const MAX_COMPARE = 4
export const demandNames: Record<DemandClass, string> = { MAIOR: 'Maior interesse', MENOR: 'Menor interesse', EQUILIBRADO: 'Equilibrado', SEM_OFERTA: 'Procura sem oferta' }
export const purposeLabel = (value: string) => value === 'VENDA' ? 'Venda' : value === 'ALUGUEL' ? 'Aluguel' : 'Venda e aluguel'
export const sourceNames: Record<string, string> = { direto: 'Direto ou do próprio site', google: 'Google', bing: 'Bing', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', youtube: 'YouTube', 'outro-site': 'Outros sites' }
export const REPORT_NOTICE = 'Os indicadores apresentados representam os dados registrados pela plataforma RDS Imóveis no período selecionado. Os preços correspondem a valores anunciados, não necessariamente aos valores efetivamente negociados. As informações de pesquisas e visualizações refletem o comportamento observado dentro da plataforma e não representam necessariamente todo o mercado imobiliário da região.'
/** "2026-12-18" -> "18/12/2026", sem passar por fuso. */
export const dayText = (day: string) => day.slice(0, 10).split('-').reverse().join('/')
export const localDay = (daysAgo = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() - daysAgo * 86_400_000)
export const contactsOf = (item: { whatsapp: number; solicitacoes: number }) => item.whatsapp + item.solicitacoes

function client() {
  if (!supabase) throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para acessar o banco de dados.')
  return supabase
}
function fail(error: { code?: string; message: string }): never {
  if (['PGRST202', '42883'].includes(error.code ?? '')) throw new Error('O histórico ainda não está disponível neste banco. Aplique a migration 20261218100000_historico_mercado.sql no Supabase.')
  throw new Error(['22023', '42501'].includes(error.code ?? '') ? error.message : `Não foi possível carregar o histórico: ${error.message}`)
}

export async function getHistoryReport(filters: HistoryFilters, kind: PriceKind, basis: AreaBasis, compare: string[]): Promise<HistoryReport> {
  const { data, error } = await client().rpc('historico_tendencias', {
    p_de: filters.from, p_ate: filters.to, p_regiao: filters.region || null, p_bairro: filters.neighborhood || null, p_tipo: filters.type || null,
    p_finalidade: filters.purpose || null, p_status: filters.status || null, p_valores: kind, p_base_area: basis, p_comparar: compare.length ? compare : null,
  })
  if (error) fail(error)
  return data as unknown as HistoryReport
}

export async function getPriceHistory(ids: string[], kind: PriceKind): Promise<PriceHistory[]> {
  const { data, error } = await client().rpc('historico_precos_imoveis', { p_ids: ids, p_finalidade: kind })
  if (error) fail(error)
  return data as unknown as PriceHistory[]
}
