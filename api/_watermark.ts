import sharp from 'sharp'

/** Lado maior da foto entregue aos portais (fotos maiores são reduzidas). */
export const MAX_SIDE = 1920

/**
 * Mesmo padrão visual do site (src/components/Watermark.tsx + .wm-overlay no CSS):
 * canto inferior direito, largura = 30% do menor lado da foto, margem = 4% do menor lado,
 * 30% de opacidade (50% nas fotos dos portais, ver PORTAL_OPACITY) e uma sombra suave (drop-shadow 0 1px 3px rgba(0,0,0,.35)).
 */
const LOGO_RATIO = 240 / 523
const LOGO_WIDTH = 0.3
const MARGIN = 0.04
const OPACITY = 0.3
/** Nos portais a foto aparece menor: a logo vai mais forte que no site. */
export const PORTAL_OPACITY = 0.5
const SHADOW_ALPHA = 0.35

async function watermarkLayer(logo: Buffer, logoWidth: number, opacity: number) {
  const logoHeight = Math.max(1, Math.round(logoWidth * LOGO_RATIO))
  // No site a logo tem ~90–200px e a sombra 3px de desfoque e 1px de deslocamento: mantém a proporção.
  const blur = Math.max(1, logoWidth * 3 / 150)
  const offsetY = Math.max(1, Math.round(logoWidth / 150))
  const pad = Math.ceil(blur * 2) + offsetY

  const resizedLogo = await sharp(logo).resize(logoWidth, logoHeight, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
  const width = logoWidth + pad * 2
  const height = logoHeight + pad * 2

  const shadow = Buffer.alloc(width * height * 4)
  for (let y = 0; y < logoHeight; y++) {
    for (let x = 0; x < logoWidth; x++) {
      const alpha = resizedLogo[(y * logoWidth + x) * 4 + 3]
      const target = ((y + pad + offsetY) * width + (x + pad)) * 4
      shadow[target + 3] = Math.round(alpha * SHADOW_ALPHA)
    }
  }

  const combined = await sharp(shadow, { raw: { width, height, channels: 4 } })
    .blur(blur / 2)
    .composite([{ input: resizedLogo, raw: { width: logoWidth, height: logoHeight, channels: 4 }, left: pad, top: pad }])
    .raw()
    .toBuffer()

  // opacity no CSS vale para logo + sombra juntas
  for (let index = 3; index < combined.length; index += 4) combined[index] = Math.round(combined[index] * opacity)

  return { buffer: combined, width, height, pad, logoHeight }
}

/** Devolve a foto em JPEG com a logo da RDS aplicada como no site. */
export async function applyWatermark(photo: Buffer, logo: Buffer, maxSide = MAX_SIDE, quality = 85, opacity = OPACITY): Promise<Buffer> {
  const resized = await sharp(photo, { failOn: 'none' })
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .toBuffer({ resolveWithObject: true })
  const { width, height } = resized.info
  const minSide = Math.min(width, height)
  const logoWidth = Math.max(30, Math.round(minSide * LOGO_WIDTH))
  const margin = Math.round(minSide * MARGIN)
  const layer = await watermarkLayer(logo, logoWidth, opacity)

  let left = width - margin - logoWidth - layer.pad
  let top = height - margin - layer.logoHeight - layer.pad
  let input = layer.buffer
  let layerWidth = layer.width
  let layerHeight = layer.height
  if (left < 0 || top < 0 || layerWidth > width || layerHeight > height) {
    // foto muito pequena: recorta a camada para caber
    const cropLeft = Math.max(0, -left)
    const cropTop = Math.max(0, -top)
    layerWidth = Math.min(layerWidth - cropLeft, width)
    layerHeight = Math.min(layerHeight - cropTop, height)
    input = await sharp(layer.buffer, { raw: { width: layer.width, height: layer.height, channels: 4 } })
      .extract({ left: cropLeft, top: cropTop, width: layerWidth, height: layerHeight })
      .raw()
      .toBuffer()
    left = Math.max(0, left)
    top = Math.max(0, top)
  }

  return sharp(resized.data)
    .composite([{ input, raw: { width: layerWidth, height: layerHeight, channels: 4 }, left, top }])
    .jpeg({ quality, mozjpeg: true })
    .toBuffer()
}
