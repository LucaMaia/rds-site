/**
 * Os XML dos portais não apontam para a foto original: apontam para /integracoes/fotos/...,
 * que entrega a mesma foto com a logo da RDS aplicada como no site (api/foto.ts na Vercel).
 */
export const defaultPhotoBaseUrl = 'https://rds-site.vercel.app'
const storagePrefix = '/storage/v1/object/public/property-images/'

/** version (ex.: 'v2') muda o endereço sem mudar a foto: o portal a trata como nova e baixa de novo. */
export function watermarkedPhotoUrl(url: string, baseUrl: string = defaultPhotoBaseUrl, version = ''): string {
  const index = url.indexOf(storagePrefix)
  if (index < 0) return url
  const path = url.slice(index + storagePrefix.length).split(/[?#]/)[0]
  if (!path) return url
  return `${baseUrl.replace(/\/+$/, '')}/integracoes/fotos/${version ? `${version}/` : ''}${path}`
}
