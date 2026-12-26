// Feed XML no padrão VRSync para o Grupo OLX (ZAP Imóveis, Viva Real e OLX).
// A URL pública (/integracoes/olx.xml) é cadastrada no Canal Pro como "Desenvolvedor Próprio";
// o portal lê o arquivo a cada 12 horas.
import {
  isVrsyncImage, vrsyncFeatures, vrsyncMissingFields, vrsyncType, vrsyncUsesLotArea,
} from '../../../src/lib/vrsync.ts'
import { defaultPhotoBaseUrl, photoSetVersion, watermarkedPhotoUrl } from '../../../src/lib/portalPhotos.ts'

const photoBaseUrl = Deno.env.get('PHOTO_BASE_URL')?.trim() || defaultPhotoBaseUrl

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
  complement: string | null
  sale_price: number | null
  rent_price: number | null
  condo_fee: number | null
  property_tax: number | null
  tax_frequency: string | null
  total_area: number | null
  private_area: number | null
  land_area: number | null
  bedrooms: number
  suites: number
  bathrooms: number
  parking_spaces: number
  floor: number | null
  construction_year: number | null
  furnished: boolean
  features: string[] | null
  infrastructure: string[] | null
  service_areas: string[] | null
  leisure_areas: string[] | null
  closets: string[] | null
  intimate_features: string[] | null
  floor_types: string[] | null
  social_balcony: boolean
  description: string
  property_images: Array<{ url: string; display_order: number }> | null
  property_videos: Array<{ url: string; display_order: number }> | null
  imovel_integracoes: Array<{ portal: string; ativo: boolean; nivel_destaque: string | null }>
}

type Contact = { company_name: string; whatsapp: string; contact_email: string }

class FeedError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

function xmlEscape(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function element(name: string, value: unknown, attributes = ''): string {
  if (value == null || value === '') return ''
  return `<${name}${attributes ? ` ${attributes}` : ''}>${xmlEscape(value)}</${name}>`
}

/** Preços e áreas vão como inteiros, sem separadores (exigência do VRSync). */
function integer(value: number | null | undefined): number | null {
  return value == null || !Number.isFinite(Number(value)) ? null : Math.round(Number(value))
}

function money(name: string, value: number | null, extra = ''): string {
  const amount = integer(value)
  return amount == null ? '' : `<${name} currency="BRL"${extra}>${amount}</${name}>`
}

function area(name: string, value: number | null): string {
  const amount = integer(value)
  return amount == null || amount <= 0 ? '' : `<${name} unit="square metres">${amount}</${name}>`
}

/**
 * A descrição não aceita tags HTML; quebras de linha são enviadas como &lt;br&gt;
 * dentro de CDATA, como pede a documentação do VRSync.
 */
function description(text: string): string {
  const clean = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').trim().slice(0, 3000)
  const encoded = clean
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/\r?\n/g, '&lt;br&gt;')
  return `<Description><![CDATA[${encoded}]]></Description>`
}

function stateCode(state: string): string {
  const states: Record<string, string> = {
    Acre: 'AC', Alagoas: 'AL', Amapa: 'AP', Amazonas: 'AM', Bahia: 'BA', Ceara: 'CE',
    'Distrito Federal': 'DF', 'Espirito Santo': 'ES', Goias: 'GO', Maranhao: 'MA',
    'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', Para: 'PA',
    Paraiba: 'PB', Parana: 'PR', Pernambuco: 'PE', Piaui: 'PI', 'Rio de Janeiro': 'RJ',
    'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondonia: 'RO', Roraima: 'RR',
    'Santa Catarina': 'SC', 'Sao Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO',
  }
  const normalized = state.normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
  return states[normalized] ?? normalized.slice(0, 2).toUpperCase()
}

function postalCode(value: string | null): string {
  const digits = String(value ?? '').replace(/\D/g, '')
  return `${digits.slice(0, 5)}-${digits.slice(5, 8)}`
}

function phone(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return value.trim()
}

function transactionType(property: FeedProperty): string {
  const sale = property.purpose !== 'ALUGUEL' && property.sale_price != null
  const rent = property.purpose !== 'VENDA' && property.rent_price != null
  if (sale && rent) return 'Sale/Rent'
  return rent ? 'For Rent' : 'For Sale'
}

const publicationTypes: Record<string, string> = {
  basico: 'STANDARD',
  destaque: 'PREMIUM',
  super_destaque: 'SUPER_PREMIUM',
}

function listingXml(property: FeedProperty, contact: Contact, siteUrl: string | null): string {
  const type = vrsyncType(property)
  const transaction = transactionType(property)
  const level = property.imovel_integracoes.find((integration) => integration.portal === 'olx')?.nivel_destaque ?? 'basico'

  const images = (property.property_images ?? [])
    .filter((image) => isVrsyncImage(image.url))
    .sort((left, right) => left.display_order - right.display_order)
  const video = (property.property_videos ?? [])
    .sort((left, right) => left.display_order - right.display_order)
    .find((item) => /^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(item.url))
  const photoVersion = photoSetVersion(images.map((image) => image.url))
  const media = [
    ...images.map((image, index) => `<Item medium="image" caption="img${index + 1}"${index === 0 ? ' primary="true"' : ''}>${xmlEscape(watermarkedPhotoUrl(image.url, photoBaseUrl, photoVersion))}</Item>`),
    video ? `<Item medium="video">${xmlEscape(video.url)}</Item>` : '',
  ].join('')

  const lotType = vrsyncUsesLotArea(type)
  const livingArea = lotType ? property.private_area : property.private_area ?? property.total_area
  const lotArea = lotType ? property.land_area ?? property.total_area ?? property.private_area : property.land_area
  const features = vrsyncFeatures(property)

  const details = [
    element('UsageType', type.startsWith('Commercial') ? 'Commercial' : 'Residential'),
    element('PropertyType', type),
    description(property.description),
    transaction !== 'For Rent' ? money('ListPrice', property.sale_price) : '',
    transaction !== 'For Sale' ? money('RentalPrice', property.rent_price, ' period="Monthly"') : '',
    money('PropertyAdministrationFee', property.condo_fee),
    money('Iptu', property.property_tax, ` period="${property.tax_frequency === 'ANUAL' ? 'Yearly' : 'Monthly'}"`),
    area('LivingArea', livingArea),
    area('LotArea', lotArea),
    element('Bedrooms', property.bedrooms),
    element('Bathrooms', property.bathrooms),
    element('Suites', property.suites),
    property.parking_spaces > 0 ? `<Garage type="Parking Space">${integer(property.parking_spaces)}</Garage>` : '',
    element('UnitFloor', integer(property.floor)),
    element('YearBuilt', integer(property.construction_year)),
    features.length ? `<Features>${features.map((feature) => element('Feature', feature)).join('')}</Features>` : '',
  ].join('')

  // O endereço completo ajuda o portal a localizar o imóvel, mas no anúncio
  // aparece só o bairro (o site também não mostra o endereço ao público).
  const location = [
    '<Country abbreviation="BR">Brasil</Country>',
    element('State', property.state, `abbreviation="${stateCode(property.state)}"`),
    element('City', property.city),
    element('Neighborhood', property.neighborhood),
    element('Address', property.address),
    element('StreetNumber', property.number),
    element('Complement', property.complement),
    element('PostalCode', postalCode(property.zip_code)),
  ].join('')

  const contactInfo = [
    element('Name', contact.company_name),
    element('Email', contact.contact_email),
    element('Website', siteUrl),
    element('OfficeName', contact.company_name),
    element('Telephone', contact.whatsapp ? phone(contact.whatsapp) : null),
  ].join('')

  return [
    '<Listing>',
    element('ListingID', property.code),
    element('Title', property.title.trim().slice(0, 100)),
    element('TransactionType', transaction),
    element('PublicationType', publicationTypes[level] ?? 'STANDARD'),
    siteUrl ? element('DetailViewUrl', `${siteUrl}/imoveis/${property.id}`) : '',
    `<Media>${media}</Media>`,
    `<Details>${details}</Details>`,
    `<Location displayAddress="Neighborhood">${location}</Location>`,
    `<ContactInfo>${contactInfo}</ContactInfo>`,
    '</Listing>',
  ].join('')
}

async function restRows<T>(
  baseUrl: string,
  serviceKey: string,
  resource: string,
  params: URLSearchParams,
  range?: string,
): Promise<T[]> {
  const headers: Record<string, string> = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }
  if (range) headers.Range = range
  const response = await fetch(`${baseUrl}/rest/v1/${resource}?${params}`, { headers })
  if (!response.ok) {
    console.error(`OLX feed database read failed for ${resource}: ${response.status} ${await response.text()}`)
    throw new FeedError(502, 'Não foi possível gerar o feed do Grupo OLX.')
  }
  const data: unknown = await response.json()
  if (!Array.isArray(data)) throw new FeedError(502, 'Resposta inválida ao carregar o feed do Grupo OLX.')
  return data as T[]
}

async function loadProperties(baseUrl: string, serviceKey: string): Promise<FeedProperty[]> {
  const params = new URLSearchParams({
    select: [
      'id', 'code', 'title', 'type', 'olx_property_type', 'dfimoveis_type', 'dfimoveis_subtype', 'purpose', 'zip_code',
      'state', 'city', 'neighborhood', 'address', 'number', 'complement', 'sale_price', 'rent_price', 'condo_fee',
      'property_tax', 'tax_frequency', 'total_area', 'private_area', 'land_area', 'bedrooms', 'suites', 'bathrooms',
      'parking_spaces', 'floor', 'construction_year', 'furnished', 'features', 'infrastructure', 'service_areas',
      'leisure_areas', 'closets', 'intimate_features', 'floor_types', 'social_balcony', 'description',
      'property_images(url,display_order)', 'property_videos(url,display_order)',
      'imovel_integracoes!inner(portal,ativo,nivel_destaque)',
      // Feed das contas da RDS nos portais: só imóveis da organização padrão (a RDS).
      'organizacoes!inner(padrao)',
    ].join(','),
    status: 'eq.PUBLICADO',
    'imovel_integracoes.portal': 'eq.olx',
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

/** Endereço do site, para o link do anúncio. Vem do proxy da Vercel ou da variável SITE_URL. */
function siteUrlFrom(request: Request): string | null {
  const configured = Deno.env.get('SITE_URL')?.trim().replace(/\/+$/, '')
  if (configured) return configured
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim()
  if (!host || /supabase\.(co|in)$/i.test(host) || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return null
  return `https://${host}`
}

Deno.serve(async (request) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }

  const baseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!baseUrl || !serviceKey) {
    console.error('OLX feed requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.')
    return new Response('Feed do Grupo OLX não configurado.', { status: 503 })
  }

  try {
    const settings = await restRows<Contact>(
      baseUrl,
      serviceKey,
      'site_settings',
      new URLSearchParams({ select: 'company_name,whatsapp,contact_email', limit: '1' }),
    )
    // O e-mail dos anúncios é próprio dos portais; o do site recebe os interesses do formulário.
    const portal = await restRows<{ contact_email: string }>(
      baseUrl,
      serviceKey,
      'portal_configurations',
      new URLSearchParams({ select: 'contact_email', portal: 'eq.olx', limit: '1' }),
    )
    const contact = settings[0] && { ...settings[0], contact_email: portal[0]?.contact_email?.trim() ?? '' }
    if (!contact?.contact_email || !contact.company_name?.trim()) {
      throw new FeedError(503, 'Preencha o e-mail dos anúncios na seção do Grupo OLX em Configurações e o nome da empresa: o portal exige esses dados.')
    }

    const siteUrl = siteUrlFrom(request)
    const properties = await loadProperties(baseUrl, serviceKey)
    const validProperties = properties.filter((property) => {
      const missing = vrsyncMissingFields(property)
      if (missing.length) {
        console.warn(`Property ${property.code} is not included in the OLX feed: missing ${missing.join(', ')}.`)
        return false
      }
      return true
    })

    const publishDate = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 19) // horário de Brasília
    const header = [
      element('Provider', contact.company_name),
      element('Email', contact.contact_email),
      element('ContactName', contact.company_name),
      element('PublishDate', publishDate),
      element('Telephone', contact.whatsapp ? phone(contact.whatsapp) : null),
    ].join('')
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<ListingDataFeed xmlns="http://www.vivareal.com/schemas/1.0/VRSync" '
      + 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
      + 'xsi:schemaLocation="http://www.vivareal.com/schemas/1.0/VRSync http://xml.vivareal.com/vrsync.xsd">'
      + `<Header>${header}</Header>`
      + `<Listings>${validProperties.map((property) => listingXml(property, contact, siteUrl)).join('')}</Listings>`
      + '</ListingDataFeed>'

    const headers = {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }
    return new Response(request.method === 'HEAD' ? null : xml, { headers })
  } catch (reason) {
    const status = reason instanceof FeedError ? reason.status : 500
    const message = reason instanceof Error ? reason.message : 'Erro inesperado ao gerar o feed do Grupo OLX.'
    if (!(reason instanceof FeedError)) console.error('Unexpected OLX feed error:', reason)
    return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  }
})
