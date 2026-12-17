// Peças usadas pelo site público e pelo painel.
import { defaultLogoUrl, useSiteLogo } from './lib/siteLogo'
import { SizedPhoto, photoFallback } from './components/SizedPhoto'
import type { Property, PropertyStatus } from './types'


export const propertyTypes = ['Apartamento', 'Casa', 'Casa em condomínio', 'Cobertura', 'Kitnet', 'Terreno', 'Comercial', 'Chácara']

export const propertyFeatureGroups = [
  ['Infraestrutura', 'infrastructure'],
  ['Área de serviço', 'service_areas'],
  ['Lazer e áreas externas', 'leisure_areas'],
  ['Área íntima', 'intimate_features'],
  ['Armários', 'closets'],
  ['Tipos de piso', 'floor_types'],
] as const

export const statuses: PropertyStatus[] = ['CRIADO', 'PUBLICADO', 'PAUSADO', 'VENDIDO', 'ALUGADO']

export const statusNames: Record<PropertyStatus, string> = {
  CRIADO: 'Criado', PUBLICADO: 'Publicado', PAUSADO: 'Pausado',
  VENDIDO: 'Vendido', ALUGADO: 'Alugado',
}

export const imageFallback = photoFallback

export function SiteLogo() {
  const logoUrl = useSiteLogo()
  return <img className="brand-wordmark" src={logoUrl} alt="" width={523} height={240} onError={(event) => { if (!event.currentTarget.src.endsWith(defaultLogoUrl)) event.currentTarget.src = defaultLogoUrl }} />
}

/** Foto de capa. `sizes`: largura na tela (o padrão serve às miniaturas das listagens). */
export function Photo({ property, className = '', sizes = '96px' }: { property: Property; className?: string; sizes?: string }) {
  const photo = property.property_images?.find((image) => image.is_cover)?.url ?? property.property_images?.[0]?.url ?? imageFallback
  return <SizedPhoto url={photo} sizes={sizes} alt={property.title} className={className} />
}

export function Loading({ message = 'Carregando...' }: { message?: string }) {
  return <div className="loading-state"><span className="spinner" />{message}</div>
}
