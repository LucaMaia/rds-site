/**
 * Os XML dos portais não apontam para a foto original: apontam para /integracoes/fotos/...,
 * que entrega a mesma foto com a logo da RDS aplicada como no site (api/foto.ts na Vercel).
 */
export const defaultPhotoBaseUrl = 'https://rds-site.vercel.app'
const storagePrefix = '/storage/v1/object/public/property-images/'

export function watermarkedPhotoUrl(url: string, baseUrl: string = defaultPhotoBaseUrl): string {
  const index = url.indexOf(storagePrefix)
  if (index < 0) return url
  const path = url.slice(index + storagePrefix.length).split(/[?#]/)[0]
  if (!path) return url
  return `${baseUrl.replace(/\/+$/, '')}/integracoes/fotos/${path}`
}
