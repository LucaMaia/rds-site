// Regras do feed VRSync (Grupo OLX: ZAP Imóveis, Viva Real e OLX via Canal Pro).
// Documentação: https://developers.grupozap.com/feeds/vrsync/
// Este arquivo é usado pelo painel (validação) e pela Edge Function olx-feed.
import type { Property } from '../types'

export const vrsyncPropertyTypes = [
  ['Residential / Apartment', 'Apartamento'],
  ['Residential / Penthouse', 'Cobertura'],
  ['Residential / Flat', 'Flat'],
  ['Residential / Kitnet', 'Kitnet / Conjugado'],
  ['Residential / Studio', 'Studio'],
  ['Residential / Loft', 'Loft'],
  ['Residential / Home', 'Casa'],
  ['Residential / Sobrado', 'Sobrado'],
  ['Residential / Condo', 'Casa de condomínio'],
  ['Residential / Village House', 'Casa de vila'],
  ['Residential / Farm Ranch', 'Chácara'],
  ['Residential / Agricultural', 'Fazenda / Sítio'],
  ['Residential / Land Lot', 'Terreno / Lote residencial'],
  ['Commercial / Office', 'Sala / Conjunto comercial'],
  ['Commercial / Consultorio', 'Consultório'],
  ['Commercial / Corporate Floor', 'Andar / Laje corporativa'],
  ['Commercial / Business', 'Loja / Ponto comercial'],
  ['Commercial / Building', 'Imóvel comercial'],
  ['Commercial / Edificio Comercial', 'Prédio comercial inteiro'],
  ['Commercial / Edificio Residencial', 'Prédio residencial inteiro'],
  ['Commercial / Industrial', 'Galpão / Depósito / Armazém'],
  ['Commercial / Garage', 'Garagem'],
  ['Commercial / Hotel', 'Hotel / Pousada'],
  ['Commercial / Land Lot', 'Terreno / Lote comercial'],
] as const

export type VrsyncPropertyType = typeof vrsyncPropertyTypes[number][0]

const vrsyncTypeValues = new Set<string>(vrsyncPropertyTypes.map(([value]) => value))

// Tipos em que a área principal é a do terreno (LotArea) e não há banheiro obrigatório.
const lotAreaTypes = new Set<string>([
  'Residential / Land Lot', 'Commercial / Land Lot', 'Residential / Farm Ranch', 'Residential / Agricultural', 'Commercial / Industrial',
])

type TypeSource = Pick<Property, 'type' | 'dfimoveis_type' | 'dfimoveis_subtype'> & { olx_property_type?: string | null }

/** Tipo deduzido a partir do tipo do site e, quando houver, do tipo/subtipo do DF Imóveis. */
export function suggestedVrsyncType(property: TypeSource): VrsyncPropertyType {
  const dfType = property.dfimoveis_type ?? ''
  const dfSubtype = property.dfimoveis_subtype ?? ''
  switch (property.type) {
    case 'Apartamento':
      if (dfSubtype === 'Cobertura') return 'Residential / Penthouse'
      if (dfSubtype === 'Loft') return 'Residential / Loft'
      if (dfType === 'Hotel-Flat') return 'Residential / Flat'
      return 'Residential / Apartment'
    case 'Casa':
      return dfSubtype === 'Sobrado' ? 'Residential / Sobrado' : 'Residential / Home'
    case 'Casa em condomínio': return 'Residential / Condo'
    case 'Cobertura': return 'Residential / Penthouse'
    case 'Kitnet': return 'Residential / Kitnet'
    case 'Chácara': return dfSubtype === 'Fazenda' ? 'Residential / Agricultural' : 'Residential / Farm Ranch'
    case 'Terreno':
      return ['Comercial', 'Industrial'].includes(dfSubtype) ? 'Commercial / Land Lot' : 'Residential / Land Lot'
    case 'Comercial':
      if (dfType === 'Sala') {
        if (['Clínica', 'Consultório'].includes(dfSubtype)) return 'Commercial / Consultorio'
        if (dfSubtype === 'Andar') return 'Commercial / Corporate Floor'
        return 'Commercial / Office'
      }
      if (dfType === 'Galpao' || dfSubtype === 'Galpão') return 'Commercial / Industrial'
      if (dfType === 'Predio' || dfSubtype === 'Prédio') {
        return dfSubtype === 'Residencial' ? 'Commercial / Edificio Residencial' : 'Commercial / Edificio Comercial'
      }
      if (dfType === 'Garagem') return 'Commercial / Garage'
      if (dfType === 'Hotel-Flat' || ['Hotel', 'Pousada'].includes(dfSubtype)) return 'Commercial / Hotel'
      if (dfType === 'Lote' || dfType === 'Loteamento') return 'Commercial / Land Lot'
      return 'Commercial / Business'
    default:
      // Tipos fora da lista do site (ex.: "AREA", vindo do Kenlo).
      if (/area|terreno|lote/i.test(property.type.normalize('NFD').replace(/[̀-ͯ]/g, ''))) return 'Residential / Land Lot'
      return 'Residential / Home'
  }
}

/** Tipo enviado ao portal: o escolhido no cadastro ou, se não houver, o deduzido. */
export function vrsyncType(property: TypeSource): VrsyncPropertyType {
  const chosen = property.olx_property_type
  return chosen && vrsyncTypeValues.has(chosen) ? chosen as VrsyncPropertyType : suggestedVrsyncType(property)
}

export function vrsyncUsesLotArea(type: string): boolean {
  return lotAreaTypes.has(type)
}

export function isVrsyncImage(url: string): boolean {
  return /^https?:\/\/.+\.jpe?g$/i.test(url.split('?')[0])
}

export const VRSYNC_MIN_IMAGES = 5

type ValidationProperty = TypeSource & Pick<
  Property,
  'code' | 'title' | 'description' | 'zip_code' | 'state' | 'city' | 'neighborhood' | 'purpose' | 'sale_price' | 'rent_price'
  | 'private_area' | 'total_area' | 'land_area' | 'bathrooms'
> & { property_images?: Array<{ url: string }> | null }

export function vrsyncMissingFields(property: ValidationProperty): string[] {
  const missing: string[] = []
  const type = vrsyncType(property)
  if (!property.code.trim() || property.code.length > 50) missing.push('Código do imóvel (até 50 caracteres)')
  if (property.title.trim().length < 10) missing.push('Título (mínimo 10 caracteres)')
  if (property.description.trim().length < 50) missing.push('Descrição (mínimo 50 caracteres)')
  if (String(property.zip_code ?? '').replace(/\D/g, '').length !== 8) missing.push('CEP')
  if (!property.state?.trim()) missing.push('Estado')
  if (!property.city?.trim()) missing.push('Cidade')
  if (!property.neighborhood?.trim()) missing.push('Bairro')
  if (property.private_area == null && property.total_area == null && property.land_area == null) missing.push('Área')
  if (!vrsyncUsesLotArea(type) && type.startsWith('Residential') && !(property.bathrooms > 0)) missing.push('Banheiros')
  if (property.purpose === 'VENDA' && property.sale_price == null) missing.push('Preço de venda')
  if (property.purpose === 'ALUGUEL' && property.rent_price == null) missing.push('Preço de locação')
  if (property.purpose === 'AMBOS' && property.sale_price == null && property.rent_price == null) {
    missing.push('Preço de venda ou locação')
  }
  const images = (property.property_images ?? []).filter((image) => isVrsyncImage(image.url)).length
  if (images < VRSYNC_MIN_IMAGES) missing.push(`Fotos JPG (mínimo ${VRSYNC_MIN_IMAGES}, há ${images})`)
  return missing
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').trim()
}

// Nomes usados no cadastro do site (e na importação do Kenlo) → códigos VRSync.
const featureCodes: Record<string, string> = {
  'piscina': 'Pool', 'piscina aquecida': 'Heated Pool', 'piscina infantil': 'Childrens Pool', 'piscina privativa': 'Private Pool',
  'churrasqueira': 'BBQ', 'varanda': 'Balcony', 'varanda gourmet': 'Gourmet Balcony', 'espaco gourmet': 'Gourmet Area',
  'cozinha gourmet': 'Gourmet Kitchen', 'cozinha americana': 'American Kitchen', 'cozinha': 'Kitchen', 'copa': 'Copa',
  'academia': 'Gym', 'elevador': 'Elevator', 'portaria 24h': 'Concierge 24h', 'playground': 'Playground',
  'salao de festas': 'Party Room', 'salao de jogos': 'Game room', 'ar-condicionado': 'Cooling', 'ar condicionado': 'Cooling',
  'ar-condicionado central': 'Cooling', 'armarios planejados': 'Planned Furniture', 'armarios embutidos': 'Builtin Wardrobe',
  'armarios na cozinha': 'Kitchen Cabinets', 'armarios no quarto': 'Bedroom Wardrobe', 'armarios no banheiro': 'Bathroom Cabinets',
  'area de servico': "Maid's Quarters", 'jardim': 'Garden Area', 'alarme': 'Alarm System', 'sistema de alarme': 'Alarm System',
  'aquecimento de agua': 'Heating', 'aquecimento': 'Heating', 'aquecimento solar': 'Solar Energy', 'energia solar': 'Solar Energy',
  'placas fotovoltaicas': 'Solar Energy', 'imovel em condominio': 'Fenced Yard', 'condominio fechado': 'Fenced Yard',
  'interfone': 'Intercom', 'internet': 'Internet Connection', 'mobiliado': 'Furnished', 'portao eletrico': 'Electronic Gate',
  'portao eletronico': 'Electronic Gate', 'tv a cabo': 'Cable Television', 'banheiro de empregado': 'Service Bathroom',
  'banheiro de servico': 'Service Bathroom', 'despensa': 'Pantry', 'dormitorio de empregada': 'Service Room',
  'dependencia de empregada': 'Employee Dependency', 'dependencia de empregado': 'Employee Dependency', 'lavanderia': 'Laundry',
  'adega': 'Bar', 'campo de futebol': 'Football Field', 'ofuro': 'Hot Tub', 'quadra de tenis': 'Tennis court',
  'quadra poliesportiva': 'Sports Court', 'quintal': 'Backyard', 'sauna': 'Sauna', 'solario': 'Solarium',
  'hidromassagem': 'Whirlpool', 'lavabo': 'Lavabo', 'dormitorio reversivel': 'Reversible Room', 'closet': 'Closet',
  'escritorio': 'Home Office', 'home theater/cinema': 'Media Room', 'cinema': 'Media Room', 'lareira': 'Fireplace',
  'banheira': 'Bathtub', 'spa': 'Spa', 'deck': 'Deck', 'brinquedoteca': 'Toys Place', 'bicicletario': 'Bicycles Place',
  'coworking': 'Coworking', 'quadra de squash': 'Squash', 'guarita': 'Armored Security Cabin', 'vigia': 'Controlled Access',
  'cameras de seguranca': 'Security Camera', 'circuito de tv': 'TV Security', 'fechadura digital': 'Digital Locker',
  'aceita pets': 'Pets Allowed', 'espaco pet': 'Pet Space', 'gerador': 'Generator', 'poco artesiano': 'Artesian Well',
  "caixa d'agua": 'Water Tank', 'acessibilidade': 'Disabled Access', 'vista panoramica': 'Panoramic View',
  'vista para o mar': 'Ocean View', 'vista para o lago': 'Lake View', 'vista para as montanhas': 'Mountain View',
  'estacionamento para visitantes': 'Guest Parking', 'deposito': 'Warehouse', 'esquina': 'Corner Property',
  'area de lazer': 'Recreation Area', 'cobertura coletiva': 'Coverage', 'sala de massagem': 'Spa',
  // Pisos
  'carpete': 'Carpet', 'madeira': 'Wood Floor', 'piso de madeira': 'Wood Floor', 'taco de madeira': 'Wood Floor', 'tabua': 'Wood Floor',
  'laminado': 'Laminated Floor', 'piso laminado': 'Laminated Floor', 'porcelanato': 'Porcelain', 'vinilico': 'Vinyl Floor',
  'cimento queimado': 'Burn Cement', 'ceramica': 'Cold Floor', 'piso ceramico': 'Cold Floor', 'granito': 'Cold Floor', 'marmore': 'Cold Floor',
}

type FeatureSource = Partial<Pick<Property,
  'features' | 'infrastructure' | 'service_areas' | 'leisure_areas' | 'intimate_features' | 'closets' | 'floor_types' | 'social_balcony' | 'furnished'
>>

export function vrsyncFeatures(property: FeatureSource): string[] {
  const names = [
    ...(property.features ?? []), ...(property.infrastructure ?? []), ...(property.service_areas ?? []),
    ...(property.leisure_areas ?? []), ...(property.intimate_features ?? []), ...(property.floor_types ?? []),
  ]
  const codes = new Set(names.map((name) => featureCodes[normalize(name)]).filter(Boolean))
  // Em "Armários", o cadastro guarda o cômodo; só alguns têm código próprio.
  for (const room of (property.closets ?? []).map(normalize)) {
    if (room === 'cozinha') codes.add('Kitchen Cabinets')
    else if (room === 'banheiro') codes.add('Bathroom Cabinets')
    else if (room === 'dormitorio') codes.add('Bedroom Wardrobe')
    else if (room === 'closet') codes.add('Closet')
    else codes.add('Builtin Wardrobe')
  }
  if (property.social_balcony) codes.add('Balcony')
  if (property.furnished) codes.add('Furnished')
  return [...codes]
}
