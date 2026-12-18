/**
 * Os XML dos portais não apontam para a foto original: apontam para /integracoes/fotos/...,
 * que entrega a mesma foto com a logo da RDS aplicada como no site (api/foto.ts na Vercel).
 */
export const defaultPhotoBaseUrl = 'https://rds-site.vercel.app'
const storagePrefix = '/storage/v1/object/public/property-images/'

/**
 * Marca curta da lista de fotos na ordem atual (ex.: 'o1k9x2a'). Muda quando uma foto entra, sai ou troca de posição.
 * Vai no endereço de cada foto: os portais identificam a foto pelo endereço e, com os mesmos endereços,
 * não percebem a nova ordem nem a nova capa. Com endereços novos, baixam as fotos de novo na ordem certa.
 */
export function photoSetVersion(urls: string[]): string {
  let hash = 0x811c9dc5
  for (const char of urls.join('|')) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0
  return `o${hash.toString(36)}`
}

/** version (ex.: 'v2') muda o endereço sem mudar a foto: o portal a trata como nova e baixa de novo. */
export function watermarkedPhotoUrl(url: string, baseUrl: string = defaultPhotoBaseUrl, version = ''): string {
  const index = url.indexOf(storagePrefix)
  if (index < 0) return url
  const path = url.slice(index + storagePrefix.length).split(/[?#]/)[0]
  if (!path) return url
  return `${baseUrl.replace(/\/+$/, '')}/integracoes/fotos/${version ? `${version}/` : ''}${path}`
}
