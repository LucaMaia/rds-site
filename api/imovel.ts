/**
 * Página de imóvel com prévia de link (WhatsApp, Instagram, Facebook, etc.).
 * O site é uma SPA: sem isto, todo link /imoveis/<id> mostrava só a logo da RDS na prévia.
 * Aqui entregamos o mesmo index.html do site, trocando o bloco <!-- og:start -->…<!-- og:end -->
 * pelo título, resumo e foto principal do imóvel. O visitante vê o site normal (o React assume).
 * Só lê dados públicos (view public_properties = imóveis publicados); se algo falhar, entrega o index.html padrão.
 */
const SUPABASE_URL = 'https://hfkfmtibaezhocidxmdw.supabase.co'
const STORAGE_MARKER = '/storage/v1/object/public/property-images/'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PURPOSE: Record<string, string> = { VENDA: 'Venda', ALUGUEL: 'Aluguel', AMBOS: 'Venda e aluguel' }

interface PublicProperty {
  id: string
  title: string | null
  type: string | null
  purpose: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  sale_price: number | null
  rent_price: number | null
  private_area: number | null
  total_area: number | null
  bedrooms: number | null
  suites: number | null
  parking_spaces: number | null
  code: string | null
}

let indexCache: { html: string; at: number } | null = null

async function loadIndex(origin: string): Promise<string> {
  if (indexCache && Date.now() - indexCache.at < 60_000) return indexCache.html
  const response = await fetch(new URL('/index.html', origin), { headers: { accept: 'text/html' } })
  if (!response.ok) throw new Error(`index.html ${response.status}`)
  const html = await response.text()
  indexCache = { html, at: Date.now() }
  return html
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value)

async function supabaseGet<T>(path: string, key: string): Promise<T[]> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: key, authorization: `Bearer ${key}`, accept: 'application/json' },
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) throw new Error(`supabase ${response.status}`)
  return response.json() as Promise<T[]>
}

function summary(property: PublicProperty): string {
  const place = [property.neighborhood, property.city].filter(Boolean).join(', ')
  const price = property.purpose !== 'ALUGUEL' && property.sale_price != null
    ? money(property.sale_price)
    : property.rent_price != null ? `${money(property.rent_price)}/mês` : ''
  const area = property.private_area ?? property.total_area
  return [
    [PURPOSE[property.purpose ?? ''], property.type].filter(Boolean).join(' · '),
    price,
    [place, property.state].filter(Boolean).join(' – '),
    area ? `${String(area).replace('.', ',')} m²` : '',
    property.bedrooms ? `${property.bedrooms} ${property.bedrooms === 1 ? 'quarto' : 'quartos'}` : '',
    property.parking_spaces ? `${property.parking_spaces} ${property.parking_spaces === 1 ? 'vaga' : 'vagas'}` : '',
  ].filter(Boolean).join(' · ')
}

function imageUrl(origin: string, url: string | undefined): string | null {
  if (!url) return null
  const marker = url.indexOf(STORAGE_MARKER)
  // Foto do nosso bucket: versão menor e com a logo (mesma dos portais). Foto externa: usa como está.
  if (marker >= 0) return `${origin}/api/foto?path=${encodeURIComponent(decodeURIComponent(url.slice(marker + STORAGE_MARKER.length)))}&w=og`
  return /^https:\/\//i.test(url) ? url : null
}

function html(body: string, cache: string): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache } })
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const origin = url.origin
  let index: string
  try {
    index = await loadIndex(origin)
  } catch (error) {
    console.error('imovel: não foi possível ler o index.html', error)
    return Response.redirect(`${origin}/`, 302)
  }

  const id = url.searchParams.get('id') ?? ''
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY ?? ''
  if (!UUID.test(id) || !key) return html(index, 'public, max-age=0, s-maxage=60')

  try {
    const fields = 'id,title,type,purpose,neighborhood,city,state,sale_price,rent_price,private_area,total_area,bedrooms,suites,parking_spaces,code'
    const [properties, images] = await Promise.all([
      supabaseGet<PublicProperty>(`public_properties?id=eq.${id}&select=${fields}&limit=1`, key),
      supabaseGet<{ url: string; is_cover: boolean | null }>(`property_images?property_id=eq.${id}&select=url,is_cover&order=display_order`, key),
    ])
    const property = properties[0]
    if (!property) return html(index, 'public, max-age=0, s-maxage=60')

    const cover = images.find((image) => image.is_cover) ?? images[0]
    const image = imageUrl(origin, cover?.url)
    const title = property.title?.trim() || [property.type, property.neighborhood].filter(Boolean).join(' em ') || 'Imóvel'
    const description = summary(property) || 'Veja fotos e todos os detalhes na RDS Imóveis.'
    const photoMark = /^[0-9a-z]{1,8}$/.test(url.searchParams.get('f') ?? '') ? `?f=${url.searchParams.get('f')}` : ''
    const pageUrl = `${origin}/imoveis/${property.id}${photoMark}`
    const tags = [
      '<!-- og:start -->',
      '<meta property="og:type" content="website" />',
      '<meta property="og:site_name" content="RDS Imóveis" />',
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
      `<meta property="og:url" content="${escapeHtml(pageUrl)}" />`,
      image ? `<meta property="og:image" content="${escapeHtml(image)}" />` : `<meta property="og:image" content="${origin}/favicon.png" />`,
      image ? `<meta property="og:image:alt" content="${escapeHtml(title)}" />` : '',
      `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
      '<!-- og:end -->',
    ].filter(Boolean).join('\n    ')
    const block = /<!-- og:start[\s\S]*?<!-- og:end -->/
    const page = (block.test(index) ? index.replace(block, tags) : index.replace('</head>', `    ${tags}\n  </head>`))
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(`${title} | RDS Imóveis`)}</title>`)
      .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escapeHtml(description)}" />`)
    // 1 min no cache da Vercel, sem servir cópia velha: quem gera a prévia logo depois de uma mudança já vê a capa nova.
    return html(page, 'public, max-age=0, s-maxage=60')
  } catch (error) {
    console.error('imovel: falha ao montar a prévia', id, error)
    return html(index, 'public, max-age=0, s-maxage=30')
  }
}

export const HEAD = GET
