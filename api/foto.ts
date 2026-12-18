import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { applyWatermark, MAX_SIDE, PORTAL_OPACITY } from './_watermark.js'

/**
 * Foto de imóvel com a logo da RDS aplicada, para os XML dos portais.
 * Acesso público por /integracoes/fotos/<caminho no bucket property-images> (rewrite no vercel.json).
 * Só lê do bucket property-images do Supabase do projeto: não é um proxy aberto.
 * A resposta fica no cache da Vercel, então cada foto é processada uma vez.
 */
const STORAGE_BASE = 'https://hfkfmtibaezhocidxmdw.supabase.co/storage/v1/object/public/property-images/'
const SAFE_PATH = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9/_.-]*\.(jpe?g|png|webp)$/i

const SITE_SIZES: Record<string, number> = { mini: 480, media: 1000 }

let logoPromise: Promise<Buffer> | null = null

function loadLogo(origin: string): Promise<Buffer> {
  logoPromise ??= readFile(path.join(process.cwd(), 'public', 'rds-logo-wordmark.png')).catch(async () => {
    const response = await fetch(new URL('/rds-logo-wordmark.png', origin))
    if (!response.ok) throw new Error(`logo ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  })
  logoPromise.catch(() => { logoPromise = null })
  return logoPromise
}

function text(status: number, message: string) {
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const photoPath = (url.searchParams.get('path') ?? '').replace(/^\/+/, '')
    // /v2/..., /o1k9x2a/... ou /v2o1k9x2a/... são só versões no endereço, para o portal baixar a foto de novo (ver portalPhotos.ts).
    .replace(/^(?:v\d+)?(?:o[0-9a-z]{1,8})?\//, '')
  if (!SAFE_PATH.test(photoPath)) return text(400, 'Caminho de foto inválido.')

  const source = await fetch(STORAGE_BASE + photoPath.split('/').map(encodeURIComponent).join('/'))
  if (source.status === 404 || source.status === 400) return text(404, 'Foto não encontrada.')
  if (!source.ok) return text(502, `Não foi possível ler a foto (${source.status}).`)

  // ?w=mini|media: foto do site no tamanho da tela, sem a logo (no site ela é aplicada por cima). Só estes dois tamanhos.
  const side = SITE_SIZES[url.searchParams.get('w') ?? '']
  if (side) {
    try {
      const output = await sharp(Buffer.from(await source.arrayBuffer()), { failOn: 'none' }).rotate()
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toBuffer()
      return new Response(new Uint8Array(output), { status: 200, headers: { 'content-type': 'image/webp', 'content-length': String(output.length), 'cache-control': 'public, max-age=604800, s-maxage=31536000, stale-while-revalidate=604800' } })
    } catch (error) {
      console.error('Falha ao reduzir a foto', photoPath, error)
      return text(500, 'Não foi possível preparar a foto.')
    }
  }

  try {
    const [photo, logo] = await Promise.all([source.arrayBuffer().then((data) => Buffer.from(data)), loadLogo(url.origin)])
    // ?w=og: versão menor para a prévia de links (WhatsApp recusa imagens muito pesadas). Sem o parâmetro, é a foto dos portais.
    const preview = url.searchParams.get('w') === 'og'
    const output = preview ? await applyWatermark(photo, logo, 1200, 78) : await applyWatermark(photo, logo, MAX_SIDE, 85, PORTAL_OPACITY)
    return new Response(new Uint8Array(output), {
      status: 200,
      headers: {
        'content-type': 'image/jpeg',
        'content-length': String(output.length),
        'cache-control': 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800',
      },
    })
  } catch (error) {
    console.error('Falha ao aplicar a logo na foto', photoPath, error)
    return text(500, 'Não foi possível preparar a foto.')
  }
}

export const HEAD = GET
