/**
 * Foto de imóvel no tamanho em que ela aparece. As originais têm até 2 MB; o serviço api/foto.ts entrega
 * versões menores (480 e 1000 px), guardadas no cache da Vercel. Se a versão menor falhar, carrega a original.
 */
const STORAGE_MARKER = '/storage/v1/object/public/property-images/'
/** No computador de desenvolvimento não existe o serviço de fotos: usa a original. */
const canResize = import.meta.env.PROD

export function photoVariant(url: string, size: 'mini' | 'media'): string {
  const index = url.indexOf(STORAGE_MARKER)
  if (!canResize || index < 0 || !/\.(jpe?g|png|webp)$/i.test(url)) return url
  return `/integracoes/fotos/${url.slice(index + STORAGE_MARKER.length)}?w=${size}`
}

export const photoFallback = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1400&q=85'

/** `sizes` diz a largura da foto na tela; `full` inclui a original, para áreas grandes. */
export function SizedPhoto({ url, sizes, full = false, alt = '', className, eager = false }: { url: string; sizes: string; full?: boolean; alt?: string; className?: string; eager?: boolean }) {
  const mini = photoVariant(url, 'mini')
  const srcSet = mini === url ? undefined : `${mini} 480w, ${photoVariant(url, 'media')} 1000w${full ? `, ${url} 2000w` : ''}`
  return <img key={url} className={className} src={url} srcSet={srcSet} sizes={srcSet && sizes} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
    onError={(event) => {
      const image = event.currentTarget
      if (image.srcset) { image.removeAttribute('srcset'); return }
      if (image.src !== photoFallback) image.src = photoFallback
    }} />
}
