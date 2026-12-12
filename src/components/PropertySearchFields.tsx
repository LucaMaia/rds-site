// Filtros padronizados das listagens do painel: cada campo pesquisa uma única informação.
// Nome (título do imóvel), Código e Região (bairros e cidades dos imóveis cadastrados).
// Usado em "Todos os imóveis", "Portais" e "Métricas do YouTube". Os campos se combinam (todos precisam bater).
import { Search } from 'lucide-react'
import type { Property } from '../types'

export interface PropertySearch { name: string; code: string; region: string }
export const emptyPropertySearch: PropertySearch = { name: '', code: '', region: '' }

/** Ignora acentos e maiúsculas (o Kenlo enviou bairros sem acento, ex.: "Jardim Botanico"). */
const normalize = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLocaleLowerCase('pt-BR')

export const hasPropertySearch = (search: PropertySearch) => Boolean(search.name.trim() || search.code.trim() || search.region)

/** Regiões tiradas dos próprios imóveis (não existe tabela de regiões): uma opção por bairro e por cidade. */
export function regionOptions(properties: Property[]): Array<[string, string]> {
  const options = new Map<string, string>()
  for (const property of properties) {
    const neighborhood = normalize(property.neighborhood), city = normalize(property.city)
    if (neighborhood && !options.has(`neighborhood:${neighborhood}`)) options.set(`neighborhood:${neighborhood}`, `Bairro — ${property.neighborhood.trim()}, ${property.city} - ${property.state}`)
    if (city && !options.has(`city:${city}`)) options.set(`city:${city}`, `Cidade — ${property.city.trim()} - ${property.state}`)
  }
  return [...options.entries()].sort((left, right) => left[1].localeCompare(right[1], 'pt-BR'))
}

export function matchesPropertySearch(property: Property, search: PropertySearch): boolean {
  if (search.name.trim() && !normalize(property.title).includes(normalize(search.name))) return false
  if (search.code.trim() && !normalize(property.code).includes(normalize(search.code))) return false
  if (search.region) {
    const [kind, value] = search.region.split(':', 2)
    const current = kind === 'neighborhood' ? normalize(property.neighborhood) : kind === 'city' ? normalize(property.city) : ''
    if (current !== value) return false
  }
  return true
}

/** Os três campos, para entrar dentro de um `.admin-filters` já existente. */
export function PropertySearchFields({ value, onChange, regions }: { value: PropertySearch; onChange: (next: PropertySearch) => void; regions: Array<[string, string]> }) {
  return <>
    <label className="admin-search property-search-name"><Search size={16} /><input value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} placeholder="Nome do imóvel" aria-label="Nome do imóvel" /></label>
    <label className="admin-search property-search-code"><Search size={16} /><input value={value.code} onChange={(event) => onChange({ ...value, code: event.target.value })} placeholder="Código do imóvel" aria-label="Código do imóvel" /></label>
    <select className="property-search-region" value={value.region} onChange={(event) => onChange({ ...value, region: event.target.value })} aria-label="Região"><option value="">Todas as regiões</option>{regions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
  </>
}
