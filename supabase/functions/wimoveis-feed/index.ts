// Feed XML no padrão OpenNavent para o Wimóveis (Grupo QuintoAndar).
// O portal baixa a URL pública (/integracoes/wimoveis.xml): publica e atualiza o que
// estiver no arquivo e despublica o que sair dele. Não há autenticação no fluxo por XML.
import { wimoveisFeatures, wimoveisMissingFields, wimoveisType } from '../../../src/lib/wimoveis.ts'
import { wimoveisLocalities } from './localities.ts'
import { defaultPhotoBaseUrl, photoSetVersion, watermarkedPhotoUrl } from '../../../src/lib/portalPhotos.ts'

const photoBaseUrl = Deno.env.get('PHOTO_BASE_URL')?.trim() || defaultPhotoBaseUrl
// Aumente (v3, v4...) sempre que a logo das fotos mudar, para o Wimóveis baixá-las de novo.
const photoVersion = 'v2'

type FeedProperty = {
  id: string
  code: string
  title: string
  type: string
  olx_property_type: string | null
  dfimoveis_type: string | null
  dfimoveis_subtype: string | null
  purpose: 'VENDA' | 'ALUGUEL' | 'AMBOS'
  zip_code: string | null
  state: string
  city: string
  neighborhood: string
  address: string | null
  number: string | null
  sale_price: number | null
  rent_price: number | null
  condo_fee: number | null
  property_tax: number | null
  total_area: number | null
  private_area: number | null
  land_area: number | null
  bedrooms: number
  suites: number
  bathrooms: number
  parking_spaces: number
  furnished: boolean
  trade: boolean
  features: string[] | null
  infrastructure: string[] | null
  service_areas: string[] | null
  leisure_areas: string[] | null
  closets: string[] | null
  intimate_features: string[] | null
  social_balcony: boolean
  description: string
  property_images: Array<{ url: string; display_order: number }> | null
  property_videos: Array<{ url: string; display_order: number }> | null
  imovel_integracoes: Array<{ portal: string; ativo: boolean; nivel_destaque: string | null }>
}

class FeedError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

const TEXT_BREAK = '\uE000'

function clean(value: unknown): string {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uE000￾￿]/g, '').trim()
}

/** Texto em CDATA, como nos exemplos da documentação. */
function cdata(name: string, value: unknown): string {
  const text = clean(value)
  // As quebras de linha do texto viram um marcador até o fim, para a indentação não alterar o conteúdo.
  return text ? `<${name}><![CDATA[${text.replaceAll(']]>', ']]]]><![CDATA[>').replace(/\r\n?|\n/g, TEXT_BREAK)}]]></${name}>` : ''
}

function integer(value: number | null | undefined): number | null {
  const number = Number(value)
  return value == null || !Number.isFinite(number) ? null : Math.round(number)
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim()
}

const localityIndex = new Map<string, Array<{ id: string; parent: string }>>()
for (const [id, name, parent] of wimoveisLocalities) {
  const key = normalize(name)
  localityIndex.set(key, [...(localityIndex.get(key) ?? []), { id, parent: normalize(parent) }])
}

/** Variações do nome: "Setor Tororó (Jardim Botânico)" → o nome sem parênteses e o de dentro deles. */
function nameVariants(value: string): string[] {
  const base = normalize(value).replace(/\s+-?\s*df$/, '')
  const inside = base.match(/\(([^)]+)\)/)?.[1]
  const outside = base.replace(/\([^)]*\)/g, '').trim()
  const withoutSector = outside.replace(/^setor\s+/, '')
  return [...new Set([base, outside, inside, withoutSector].filter((item): item is string => Boolean(item)))]
}

/** Código de localidade do catálogo do Wimóveis (bairro, se houver; senão, cidade). */
function localityId(property: FeedProperty): string | null {
  const city = normalize(property.city)
  const state = normalize(property.state)
  for (const variant of nameVariants(property.neighborhood)) {
    const matches = localityIndex.get(variant) ?? []
    const best = matches.find((item) => item.parent === city)
      ?? matches.find((item) => item.parent === 'brasilia' && item.id.includes('-D-'))
      ?? matches.find((item) => item.parent === state)
      ?? matches[0]
    if (best) return best.id
  }
  for (const variant of nameVariants(property.city)) {
    const match = (localityIndex.get(variant) ?? []).find((item) => item.parent === state) ?? localityIndex.get(variant)?.[0]
    if (match) return match.id
  }
  return null
}

function youtubeId(url: string): string | null {
  return url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/i)?.[1] ?? null
}

const publicationTypes: Record<string, string> = { basico: 'SIMPLE', destaque: 'DESTACADO', super_destaque: 'HOME' }

// Nomes das características que a documentação mostra nos exemplos (o nome é opcional).
const characteristicNames: Record<string, string> = { CFT100: 'SUPERFICIE_TOTAL', CON1: 'UNIDAD_DE_MEDIDA' }

/** Indenta cada linha com `level` níveis de 2 espaços, como nos exemplos da documentação. */
function block(level: number, lines: string[]): string {
  return lines.filter(Boolean).flatMap((item) => item.split('\n')).map((line) => `${'  '.repeat(level)}${line}`).join('\n')
}

function characteristic(id: string, value: number | string | null, kind: 'valor' | 'idValor' = 'valor'): string {
  if (value == null || value === '' || value === 0) return ''
  return ['<caracteristica>', block(1, [cdata('id', id), cdata('nome', characteristicNames[id]), cdata(kind, value)]), '</caracteristica>'].join('\n')
}

function listingXml(property: FeedProperty, agencyCode: string): string {
  const { idTipo, idSubTipo } = wimoveisType(property)
  const level = property.imovel_integracoes.find((integration) => integration.portal === 'wimoveis')?.nivel_destaque ?? 'basico'
  const title = clean(property.title)

  const characteristics = [
    characteristic('CFT2', integer(property.bedrooms)),
    characteristic('CFT3', integer(property.bathrooms)),
    characteristic('CFT4', integer(property.suites)),
    characteristic('CFT7', integer(property.parking_spaces)),
    characteristic('CFT6', integer(property.condo_fee)),
    characteristic('CFT400', integer(property.property_tax)),
    characteristic('CFT101', integer(property.private_area)),
    characteristic('CFT100', integer(property.total_area ?? property.land_area)),
    characteristic('CON1', 'M2', 'idValor'),
    property.trade ? characteristic('10088', '1', 'idValor') : '',
    ...wimoveisFeatures(idTipo, property).map((id) => characteristic(id, '1', 'idValor')),
  ].filter(Boolean)

  // Operação com a grafia da documentação: Venta / Alquiler.
  const price = (amount: number | null, operation: string) => ['<preco>', block(1, [cdata('quantidade', integer(amount)), cdata('moeda', 'BRL'), cdata('operacao', operation)]), '</preco>'].join('\n')
  const prices = [
    property.purpose !== 'ALUGUEL' && Number(property.sale_price) > 0 ? price(property.sale_price, 'Venta') : '',
    property.purpose !== 'VENDA' && Number(property.rent_price) > 0 ? price(property.rent_price, 'Alquiler') : '',
  ].filter(Boolean)

  const photos = (property.property_images ?? [])
    .filter((image) => /^https?:\/\//i.test(image.url))
    .sort((left, right) => left.display_order - right.display_order)
    .slice(0, 50)
  // Versão da logo + marca da ordem das fotos: trocar a ordem ou a capa também gera endereços novos.
  const version = photoVersion + photoSetVersion(photos.map((image) => image.url))
  const images = photos
    .map((image) => ['<imagem>', block(1, [cdata('urlImagem', watermarkedPhotoUrl(image.url, photoBaseUrl, version))]), '</imagem>'].join('\n'))
  const videos = (property.property_videos ?? [])
    .sort((left, right) => left.display_order - right.display_order)
    .map((video) => youtubeId(video.url))
    .filter((id): id is string => Boolean(id))
    .map((id) => ['<video>', block(1, [cdata('codigoVideo', id)]), '</video>'].join('\n'))

  const locality = localityId(property)
  // No anúncio aparece só a região aproximada (o site também não mostra o endereço).
  const location = [
    cdata('endereco', [property.address, property.number].filter(Boolean).join(', ') || property.neighborhood),
    locality ? cdata('idLocalidade', locality) : cdata('localidade', [property.neighborhood, property.city, property.state, 'Brasil'].join(',')),
    cdata('codigoPostal', property.zip_code?.replace(/\D/g, '')),
    cdata('mostrarMapa', 'APROXIMADO'),
  ]

  const group = (name: string, children: string[]) => children.filter(Boolean).length ? [`<${name}>`, block(1, children), `</${name}>`].join('\n') : ''

  // Ordem exata do "Esquema geral" da documentação OpenNavent (o XSD valida a sequência).
  return group('Imovel', [
    cdata('codigoAnuncio', property.code),
    group('tipoPropriedade', [cdata('idTipo', idTipo), cdata('idSubTipo', idSubTipo)]),
    group('caracteristicas', characteristics),
    cdata('codigoReferencia', property.code),
    title.length >= 10 ? cdata('titulo', title.slice(0, 100)) : '',
    cdata('descricao', property.description),
    group('precos', prices),
    group('multimidia', [group('imagens', images), group('videos', videos)]),
    group('localizacao', location),
    agencyCode ? group('publicador', [cdata('codigoImobiliaria', agencyCode)]) : '',
    group('publicacao', [cdata('tipoPublicacao', publicationTypes[level] ?? 'SIMPLE')]),
  ])
}

async function restRows<T>(baseUrl: string, serviceKey: string, resource: string, params: URLSearchParams, range?: string): Promise<T[]> {
  const headers: Record<string, string> = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  if (range) headers.Range = range
  const response = await fetch(`${baseUrl}/rest/v1/${resource}?${params}`, { headers })
  if (!response.ok) {
    console.error(`Wimóveis feed database read failed for ${resource}: ${response.status} ${await response.text()}`)
    throw new FeedError(502, 'Não foi possível gerar o feed do Wimóveis.')
  }
  const data: unknown = await response.json()
  if (!Array.isArray(data)) throw new FeedError(502, 'Resposta inválida ao carregar o feed do Wimóveis.')
  return data as T[]
}

async function loadProperties(baseUrl: string, serviceKey: string): Promise<FeedProperty[]> {
  const params = new URLSearchParams({
    select: [
      'id', 'code', 'title', 'type', 'olx_property_type', 'dfimoveis_type', 'dfimoveis_subtype', 'purpose', 'zip_code',
      'state', 'city', 'neighborhood', 'address', 'number', 'sale_price', 'rent_price', 'condo_fee', 'property_tax',
      'total_area', 'private_area', 'land_area', 'bedrooms', 'suites', 'bathrooms', 'parking_spaces', 'furnished', 'trade',
      'features', 'infrastructure', 'service_areas', 'leisure_areas', 'closets', 'intimate_features', 'social_balcony',
      'description', 'property_images(url,display_order)', 'property_videos(url,display_order)',
      'imovel_integracoes!inner(portal,ativo,nivel_destaque)',
      // Feed das contas da RDS nos portais: só imóveis da organização padrão (a RDS).
      'organizacoes!inner(padrao)',
    ].join(','),
    status: 'eq.PUBLICADO',
    'imovel_integracoes.portal': 'eq.wimoveis',
    'organizacoes.padrao': 'eq.true',
    'imovel_integracoes.ativo': 'eq.true',
    order: 'code.asc',
    'property_images.order': 'display_order.asc',
    'property_videos.order': 'display_order.asc',
  })
  const properties: FeedProperty[] = []
  for (let start = 0; ; start += 500) {
    const page = await restRows<FeedProperty>(baseUrl, serviceKey, 'properties', params, `${start}-${start + 499}`)
    properties.push(...page)
    if (page.length < 500) break
  }
  return properties
}

// O Wimóveis confere o Content-Type com uma requisição HEAD antes de baixar o arquivo.
const xmlHeaders = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

Deno.serve(async (request) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!baseUrl || !serviceKey) {
    console.error('Wimóveis feed requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.')
    return new Response('Feed do Wimóveis não configurado.', { status: 503 })
  }

  try {
    const settings = await restRows<{ customer_code: string }>(
      baseUrl, serviceKey, 'portal_configurations',
      new URLSearchParams({ select: 'customer_code', portal: 'eq.wimoveis', limit: '1' }),
    )
    const agencyCode = settings[0]?.customer_code?.trim() ?? ''
    const properties = await loadProperties(baseUrl, serviceKey)
    const validProperties = properties.filter((property) => {
      const missing = wimoveisMissingFields(property)
      if (missing.length) console.warn(`Property ${property.code} is not included in the Wimóveis feed: missing ${missing.join(', ')}.`)
      return missing.length === 0
    })
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<OpenNavent>\n'
      + block(1, [`<dataModificacao><![CDATA[${Date.now()}]]></dataModificacao>`, '<Imoveis>']) + '\n'
      + validProperties.map((property) => block(2, listingXml(property, agencyCode).split('\n'))).join('\n')
      + (validProperties.length ? '\n' : '') + '  </Imoveis>\n</OpenNavent>\n'
    const body = xml.replaceAll(TEXT_BREAK, '\n')
    return new Response(request.method === 'HEAD' ? null : body, { headers: xmlHeaders })
  } catch (reason) {
    const status = reason instanceof FeedError ? reason.status : 500
    const message = reason instanceof Error ? reason.message : 'Erro inesperado ao gerar o feed do Wimóveis.'
    if (!(reason instanceof FeedError)) console.error('Unexpected Wimóveis feed error:', reason)
    return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  }
})
