// Regras do feed XML OpenNavent (Wimóveis / Imovelweb, Grupo QuintoAndar).
// Documentação: https://open-classifieds.notion.site/arg/bra/
// Os códigos de tipo e de características vêm dos catálogos da API OpenNavent Brasil
// (/v1/tipopropriedade e /v1/tipopropriedade/{id}/caracteristicas).
// Usado pelo painel (validação) e pela Edge Function wimoveis-feed.
import type { Property } from '../types'
import { vrsyncType, type VrsyncPropertyType } from './vrsync.ts'

// O tipo do Wimóveis é derivado do tipo já escolhido para o Grupo OLX (VRSync),
// assim a cliente só precisa ajustar o tipo em um lugar.
const typeCodes: Record<VrsyncPropertyType, [idTipo: string, idSubTipo: string]> = {
  'Residential / Apartment': ['2', '1'],
  'Residential / Penthouse': ['2', '26'],
  'Residential / Flat': ['2', '4'],
  'Residential / Kitnet': ['2', '2'],
  'Residential / Studio': ['2', '2'],
  'Residential / Loft': ['2', '3'],
  'Residential / Home': ['1', '5'],
  'Residential / Sobrado': ['1', '33'],
  'Residential / Condo': ['1', '6'],
  'Residential / Village House': ['1', '7'],
  'Residential / Farm Ranch': ['1004', '10'],
  'Residential / Agricultural': ['1004', '12'],
  'Residential / Land Lot': ['1003', '8'],
  'Commercial / Office': ['1005', '16'],
  'Commercial / Consultorio': ['1005', '28'],
  'Commercial / Corporate Floor': ['1005', '30'],
  'Commercial / Business': ['1005', '19'],
  'Commercial / Building': ['1005', '17'],
  'Commercial / Edificio Comercial': ['1005', '15'],
  'Commercial / Edificio Residencial': ['1005', '15'],
  'Commercial / Industrial': ['1005', '20'],
  'Commercial / Garage': ['1005', '14'],
  'Commercial / Hotel': ['1005', '22'],
  'Commercial / Land Lot': ['1005', '32'],
}

type TypeSource = Parameters<typeof vrsyncType>[0]

export function wimoveisType(property: TypeSource): { idTipo: string; idSubTipo: string } {
  const [idTipo, idSubTipo] = typeCodes[vrsyncType(property)]
  return { idTipo, idSubTipo }
}

// Características marcáveis (checkbox) por tipo: nome usado no site → id do Wimóveis.
const featureCodes: Record<string, Record<string, string>> = {
  '1': { 'piscina': '20140', 'churrasqueira': '20048', 'varanda': '20199', 'varanda gourmet': '20199', 'academia': '10090', 'elevador': '20071', 'portaria 24h': '10208', 'playground': '20152', 'salao de festas': '10181', 'ar-condicionado': '20012', 'area de servico': '20017', 'jardim': '20110', 'alarme': '20184', 'sistema de alarme': '20184', 'mobiliado': '20126', 'internet': '20109', 'despensa': '20065', 'lavanderia': '20117', 'sauna': '10183', 'quintal': '20166', 'hidromassagem': '20106', 'closet': '20050', 'escritorio': '20077', 'lareira': '20114', 'solario': '10187', 'quadra poliesportiva': '10165', 'campo de futebol': '10031', 'vestiario': '10206', 'salao de jogos': '10182', 'brinquedoteca': '10028', 'espaco gourmet': '20080', 'cozinha gourmet': '20057', 'cozinha americana': '20056', 'dependencia de empregada': '20062', 'dependencia de empregado': '20062', 'dormitorio de empregada': '20062', 'guarita': '10103', 'cameras de seguranca': '10030', 'area de lazer': '10016', 'aceita pets': '20135', 'spa': '10189', 'aquecimento de agua': '20010', 'sala de jantar': '20177', 'biblioteca': '20026', 'mezanino': '20124' },
  '2': { 'piscina': '20140', 'churrasqueira': '20048', 'varanda': '20199', 'varanda gourmet': '20199', 'academia': '10090', 'elevador': '10071', 'portaria 24h': '10208', 'playground': '20152', 'salao de festas': '10181', 'ar-condicionado': '20012', 'area de servico': '20017', 'alarme': '20184', 'sistema de alarme': '20184', 'mobiliado': '20126', 'internet': '20109', 'despensa': '20065', 'lavanderia': '20117', 'sauna': '10183', 'hidromassagem': '20106', 'closet': '20050', 'escritorio': '20077', 'lareira': '20114', 'solario': '10187', 'quadra poliesportiva': '10165', 'campo de futebol': '10031', 'vestiario': '10206', 'salao de jogos': '10182', 'brinquedoteca': '10028', 'espaco gourmet': '20080', 'cozinha gourmet': '20057', 'cozinha americana': '20056', 'dependencia de empregada': '20062', 'dependencia de empregado': '20062', 'dormitorio de empregada': '20062', 'guarita': '10103', 'cameras de seguranca': '10030', 'area de lazer': '10016', 'aceita pets': '20135', 'spa': '10189', 'aquecimento de agua': '20010', 'sala de jantar': '20177', 'biblioteca': '20026', 'mezanino': '20124' },
  '1003': { 'piscina': '30027', 'portaria 24h': '10208', 'alarme': '20184', 'sistema de alarme': '20184', 'guarita': '10103', 'cameras de seguranca': '10030' },
  '1004': { 'piscina': '30027', 'churrasqueira': '20048', 'portaria 24h': '10208', 'playground': '10152', 'alarme': '20184', 'sistema de alarme': '20184', 'guarita': '10103', 'cameras de seguranca': '10030' },
  '1005': { 'piscina': '30027', 'portaria 24h': '10208', 'ar-condicionado': '20012', 'alarme': '20184', 'sistema de alarme': '20184', 'internet': '20109', 'guarita': '10103', 'cameras de seguranca': '10030', 'aquecimento de agua': '20010', 'mezanino': '20124' },
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').trim()
}

type FeatureSource = Partial<Pick<Property,
  'features' | 'infrastructure' | 'service_areas' | 'leisure_areas' | 'intimate_features' | 'closets' | 'social_balcony' | 'furnished'
>>

/** Ids das características marcadas, válidos para o tipo do imóvel. */
export function wimoveisFeatures(idTipo: string, property: FeatureSource): string[] {
  const codes = featureCodes[idTipo] ?? {}
  const names = [
    ...(property.features ?? []), ...(property.infrastructure ?? []), ...(property.service_areas ?? []),
    ...(property.leisure_areas ?? []), ...(property.intimate_features ?? []),
    ...((property.closets ?? []).some((room) => normalize(room) === 'closet') ? ['closet'] : []),
    ...(property.social_balcony ? ['varanda'] : []),
    ...(property.furnished ? ['mobiliado'] : []),
  ]
  return [...new Set(names.map((name) => codes[normalize(name)]).filter(Boolean))]
}

type ValidationProperty = TypeSource & Pick<
  Property, 'code' | 'description' | 'state' | 'city' | 'neighborhood' | 'purpose' | 'sale_price' | 'rent_price'
> & { property_images?: Array<{ url: string }> | null }

export function wimoveisMissingFields(property: ValidationProperty): string[] {
  const missing: string[] = []
  if (!property.code.trim() || property.code.length > 100) missing.push('Código do imóvel')
  if (!property.description.trim()) missing.push('Descrição')
  if (!property.city?.trim() || !property.neighborhood?.trim()) missing.push('Cidade e bairro')
  const sale = property.purpose !== 'ALUGUEL' && Number(property.sale_price) > 0
  const rent = property.purpose !== 'VENDA' && Number(property.rent_price) > 0
  if (!sale && !rent) missing.push(property.purpose === 'ALUGUEL' ? 'Preço de locação' : property.purpose === 'VENDA' ? 'Preço de venda' : 'Preço de venda ou locação')
  if (!(property.property_images ?? []).some((image) => /^https?:\/\//i.test(image.url))) missing.push('Pelo menos 1 foto')
  return missing
}
