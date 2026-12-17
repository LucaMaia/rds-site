import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BadgeCheck, Bath, BedDouble, Building2, Check,
  ChevronDown, ChevronLeft, ChevronRight, CircleUserRound, Clipboard, Clock, DoorOpen, Download, Filter, Globe, Home, Instagram,
  Eye, EyeOff, KeyRound, LayoutDashboard, LogOut, Mail, MapPin, Menu, MessageCircle, Pencil, Plus, Play, Search, SlidersHorizontal,
  BarChart3, ChartNoAxesCombined, RotateCcw, Square, Trash2, Upload, Users, X,
} from 'lucide-react'
import { AppStatus, InstallAppButton, InstallBanner } from './components/AppInstall'
import { PropertyShare } from './components/PropertyShare'
import { deleteProperty, deleteTeamMember, getAdminProperties, getDfImoveisCustomerCode, getOlxContactEmail, saveOlxContactEmail, getPortalListings, getPropertyInteractions, getPublicProperties, getSiteSettings, getTeam, deleteOrphanInteractions, saveSiteLogo, uploadSiteLogo, isSupabaseConfigured, saveDfImoveisCustomerCode, saveProperty, savePropertyVideos, saveSiteSettings, saveTeamMember, sendPropertyInquiry, trackPropertyWhatsAppClick, updatePortalHighlightLevel, updatePropertyStatus, updateTeamMember } from './lib/data'
import type { PortalListing } from './lib/data'
// KENLO-OFF: importar também getKenloSyncStatus, runKenloSync, copyExternalImages (./lib/data) e o tipo KenloSyncStatus ao reativar.
import { dfImoveisMissingFields, dfImoveisSubtypes, dfImoveisTypes } from './lib/dfimoveis'
import { suggestedVrsyncType, vrsyncMissingFields, vrsyncPropertyTypes } from './lib/vrsync'
import { wimoveisMissingFields } from './lib/wimoveis'
import { createZip, type ZipEntry } from './lib/zip'
import { currency, numberValue, whatsappContactUrl, whatsappUrl, youtubeEmbed } from './lib/format'
import { supabase } from './lib/supabase'
import { ConfirmDialogHost, confirmAction } from './components/ConfirmDialog'
import { AdminModal } from './components/AdminModal'
import { FilterBox } from './components/FilterBox'
import { MemberProfileModal } from './components/MemberProfileModal'
import { VoiceFill } from './components/VoiceFill'
import { TextImport } from './components/TextImport'
import { YouTubeChannelCard, YouTubeUpload } from './components/YouTube'
import { PublicationHistory } from './components/Instagram'
import { AdminPushSettings } from './components/AdminPushSettings'
import { YouTubeMetrics } from './components/YouTubeMetrics'
import { InstagramMetrics } from './components/InstagramMetrics'
import { MetricsTabs } from './components/MetricsShared'
import { PropertySearchFields, emptyPropertySearch, hasPropertySearch, matchesPropertySearch, regionOptions } from './components/PropertySearchFields'
import { linkPublications, recordYouTubePublications } from './lib/publishing'
import { captureVisitOrigin } from './lib/visitOrigin'
import { recordPropertyView, recordSearch } from './lib/siteEvents'
import type { SiteSearch } from './lib/siteEvents'
import { RegionMarquee, Showcase3D, StatsStrip, tiltHandlers, useHeaderScrolled, useIsMobile, useRevealOnScroll } from './components/Premium'
import { defaultLogoUrl, setSiteLogo, useSiteLogo } from './lib/siteLogo'
import { defaultWatermarkPosition, defaultWatermarkTransparency, WatermarkOverlay, watermarkOf } from './components/Watermark'
import type { Captor, IntegrationPortal, PortalHighlightLevel, Property, PropertyImage, PropertyInput, PropertyInteraction, PropertyLink, PropertyStatus, Purpose, SiteSettings } from './types'

const regions = ['Guará', 'Águas Claras', 'Asa Sul', 'Asa Norte', 'Sudoeste', 'Noroeste', 'Lago Sul', 'Lago Norte', 'Taguatinga', 'Ceilândia', 'Samambaia', 'Vicente Pires', 'Park Sul', 'Jardim Botânico', 'Park Way', 'Sobradinho', 'Valparaíso', 'Cidade Ocidental', 'Planaltina', 'Paranoá', 'Itapoã', 'São Sebastião', 'Santa Maria', 'Recanto das Emas']
const propertyTypes = ['Apartamento', 'Casa', 'Casa em condomínio', 'Cobertura', 'Kitnet', 'Terreno', 'Comercial', 'Chácara']
const portalHighlightLevels: Array<[PortalHighlightLevel, string]> = [['basico', 'Básico'], ['destaque', 'Destaque'], ['super_destaque', 'Super Destaque']]
const infrastructureOptions = ['Alarme', 'Ar-condicionado', 'Aquecimento de água', 'Energia solar', 'Imóvel em condomínio', 'Interfone', 'Internet', 'Mobiliado', 'Placas fotovoltaicas', 'Portão elétrico', 'Semimobiliado', 'Terraço', 'TV a cabo']
const serviceAreaOptions = ['Área de serviço', 'Banheiro de empregado', 'Copa', 'Cozinha', 'Despensa', 'Dormitório de empregada', 'Lavanderia']
const leisureAreaOptions = ['Adega', 'Campo de futebol', 'Churrasqueira', 'Ofurô', 'Piscina', 'Playground', 'Quadra de tênis', 'Quadra poliesportiva', 'Quintal', 'Sauna', 'Solário', 'Varanda gourmet', 'Vestiário']
const intimateFeatureOptions = ['Hidromassagem', 'Lavabo', 'Dormitório reversível']
const closetOptions = ['Área de serviço', 'Banheiro', 'Closet', 'Corredor', 'Cozinha', 'Dormitório', 'Dependência de empregado', 'Escritório', 'Home theater/cinema', 'Sala']
const floorTypeOptions = ['Aquecido', 'Ardósia', 'Bloquete', 'Carpete', 'Madeira', 'Cerâmica', 'Cimento queimado', 'Contrapiso', 'Emborrachado', 'Granito', 'Laminado', 'Mármore', 'Porcelanato', 'Tábua', 'Taco de madeira', 'Vinílico']
const propertyFeatureGroups = [
  ['Infraestrutura', 'infrastructure'],
  ['Área de serviço', 'service_areas'],
  ['Lazer e áreas externas', 'leisure_areas'],
  ['Área íntima', 'intimate_features'],
  ['Armários', 'closets'],
  ['Tipos de piso', 'floor_types'],
] as const
const statuses: PropertyStatus[] = ['CRIADO', 'PUBLICADO', 'PAUSADO', 'VENDIDO', 'ALUGADO']
const statusNames: Record<PropertyStatus, string> = {
  CRIADO: 'Criado', PUBLICADO: 'Publicado', PAUSADO: 'Pausado',
  VENDIDO: 'Vendido', ALUGADO: 'Alugado',
}
const imageFallback = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1400&q=85'
const regionFallbackImages = [
  'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=550&q=75',
  'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=550&q=75',
  'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=550&q=75',
  'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=550&q=75',
]
const instagramUrl = 'https://www.instagram.com/rds.imoveis/'

function SocialLinks({ className }: { className: string }) {
  return <div className={className}>
    <a href={instagramUrl} target="_blank" rel="noreferrer" aria-label="Acesse o Instagram da RDS Imóveis" title="Instagram da RDS Imóveis"><Instagram size={20} strokeWidth={1.8} /></a>
  </div>
}

function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (hash) {
        document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView()
      } else {
        window.scrollTo(0, 0)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, hash])
  return null
}

function SiteLogo() {
  const logoUrl = useSiteLogo()
  return <img className="brand-wordmark" src={logoUrl} alt="" width={523} height={240} onError={(event) => { if (!event.currentTarget.src.endsWith(defaultLogoUrl)) event.currentTarget.src = defaultLogoUrl }} />
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()
  const scrolled = useHeaderScrolled()
  // Na página inicial o cabeçalho fica transparente sobre a foto até a pessoa rolar a página.
  const overHero = pathname === '/' && !scrolled && !menuOpen
  return <header className={`site-header${overHero ? ' is-over-hero' : ''}${scrolled ? ' is-scrolled' : ''}`}>
    <Link className="brand" to="/" aria-label="RDS Imóveis, início"><SiteLogo /></Link>
    <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Abrir menu"><Menu size={21} /></button>
    <nav className={menuOpen ? 'main-nav is-open' : 'main-nav'}>
      <Link to="/" onClick={() => setMenuOpen(false)}>Início</Link>
      <Link to="/imoveis?finalidade=VENDA" onClick={() => setMenuOpen(false)}>Comprar</Link>
      <Link to="/imoveis?finalidade=ALUGUEL" onClick={() => setMenuOpen(false)}>Alugar</Link>
      <Link to="/imoveis" onClick={() => setMenuOpen(false)}>Imóveis</Link>
      <Link to="/#regioes" onClick={() => setMenuOpen(false)}>Regiões</Link>
      <Link to="/#sobre" onClick={() => setMenuOpen(false)}>Sobre</Link>
      <Link to="/#contato" onClick={() => setMenuOpen(false)}>Contato</Link>
      <Link className="admin-link" to="/admin">Acesso Restrito <ArrowUpRight size={14} /></Link>
      <InstallAppButton className="nav-install-app" />
      <SocialLinks className="social-nav-links" />
    </nav>
  </header>
}

function Footer() {
  const [settings, setSettings] = useState({ company_name: 'RDS Imóveis', whatsapp: '', contact_email: '', instagram_url: '' })
  const [settingsError, setSettingsError] = useState('')
  useEffect(() => { getSiteSettings().then(setSettings).catch((reason: Error) => setSettingsError(reason.message)) }, [])
  return <footer className="site-footer" id="contato">
    <div className="footer-main">
      <div><Link className="brand brand-footer" to="/" aria-label="RDS Imóveis, início"><SiteLogo /></Link><p>Endereços para viver bem.<br />Imóveis selecionados com cuidado.</p></div>
      <div><span className="footer-title">Explore</span><Link to="/imoveis">Todos os imóveis</Link><Link to="/imoveis?finalidade=VENDA">Comprar</Link><Link to="/imoveis?finalidade=ALUGUEL">Alugar</Link><InstallAppButton className="footer-install-app" /></div>
      <div><span className="footer-title">Fale com a gente</span>{settings.whatsapp && <a href={whatsappContactUrl(settings.whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a>}{settings.instagram_url && <a href={settings.instagram_url} target="_blank" rel="noreferrer">Instagram</a>}{settings.contact_email && <a href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a>}{settingsError && <span className="footer-settings-error">Contato temporariamente indisponível.</span>}{!settings.whatsapp && !settings.contact_email && !settingsError && <span>Configure seus canais de contato</span>}</div>
    </div>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} RDS Imóveis</span><span><Link to="/privacidade">Política de privacidade</Link> · Brasília · Distrito Federal</span></div>
  </footer>
}

/** Política de privacidade (exigida pelo Google para a integração com o YouTube). */
function PrivacyPage() {
  const [settings, setSettings] = useState({ company_name: 'RDS Imóveis', whatsapp: '', contact_email: '', instagram_url: '' })
  useEffect(() => { getSiteSettings().then(setSettings).catch(() => undefined) }, [])
  return <><Header /><main className="legal-page">
    <span className="eyebrow gold">TRANSPARÊNCIA</span>
    <h1>Política de privacidade</h1>
    <p className="legal-updated">Última atualização: 18 de dezembro de 2026</p>

    <h2>1. Quem somos</h2>
    <p>Este site pertence à {settings.company_name || 'RDS Imóveis'}, imobiliária em Brasília – DF. Esta política explica quais dados tratamos, para quê e como você pode falar com a gente.</p>

    <h2>2. Dados de visitantes do site</h2>
    <ul>
      <li><strong>Formulário de interesse em imóvel:</strong> nome, WhatsApp e e-mail que você informar, usados apenas para responder ao seu contato sobre o imóvel escolhido.</li>
      <li><strong>Cliques no WhatsApp:</strong> registramos qual imóvel gerou o clique e quando, para estatísticas internas. Não registramos seu número.</li>
      <li><strong>Pesquisas e imóveis vistos:</strong> contamos, de forma anônima, os filtros usados (bairro, tipo, finalidade) e os imóveis abertos, com data, tipo de aparelho e site de origem. Não guardamos o texto digitado, nome, contato nem endereço IP. Um código aleatório guardado no seu navegador evita contar a mesma visita duas vezes: ele deixa de valer após 30 minutos sem uso e é apagado do nosso banco em até 91 dias. Se o seu navegador envia o sinal “não rastrear”, nada disso é contado.</li>
      <li>Não vendemos nem compartilhamos dados pessoais com terceiros para publicidade.</li>
    </ul>

    <h2>3. Área administrativa e integração com o YouTube</h2>
    <p>A área restrita do site é usada só pela equipe da imobiliária. Ela utiliza os <strong>Serviços de API do YouTube</strong> para enviar vídeos dos imóveis ao canal oficial da imobiliária no YouTube.</p>
    <ul>
      <li>A conexão é autorizada uma única vez por um administrador do canal oficial, pela tela de consentimento do Google.</li>
      <li>Acessamos apenas: enviar vídeos ao canal conectado e consultar o nome do canal e a situação dos vídeos enviados. Não lemos dados de outros usuários do YouTube.</li>
      <li>Os arquivos de vídeo vão direto do computador da equipe para o YouTube; o site guarda somente o link do vídeo e a autorização de acesso do canal, de forma protegida e inacessível ao público.</li>
      <li>Ao usar essa integração, você também concorda com os <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">Termos de Serviço do YouTube</a>. O tratamento de dados pelo Google segue a <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Política de Privacidade do Google</a>.</li>
      <li>O acesso pode ser revogado a qualquer momento no próprio painel (Configurações → Canal do YouTube → Desconectar) ou na página de <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">permissões da conta Google</a>.</li>
    </ul>

    <h2>4. Armazenamento e segurança</h2>
    <p>Os dados ficam em serviços de nuvem com acesso restrito à equipe autorizada. Mantemos as informações pelo tempo necessário ao atendimento e às obrigações legais.</p>

    <h2>5. Seus direitos (LGPD)</h2>
    <p>Você pode pedir acesso, correção ou exclusão dos seus dados pessoais a qualquer momento pelos nossos canais de contato{settings.contact_email ? <>: <a href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a></> : ''}{settings.whatsapp ? <>{settings.contact_email ? ' ou ' : ': '}<a href={whatsappContactUrl(settings.whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a></> : ''}.</p>
  </main><Footer /></>
}

/** Contador dos acordeões do cadastro: "1 marcado", "3 marcados" ou "Opcional". */
const markedLabel = (count: number) => count ? `${count} ${count === 1 ? 'marcado' : 'marcados'}` : 'Opcional'

function Photo({ property, className = '' }: { property: Property; className?: string }) {
  const photo = property.property_images?.find((image) => image.is_cover)?.url ?? property.property_images?.[0]?.url ?? imageFallback
  return <img className={className} src={photo} alt={property.title} loading="lazy" decoding="async" onError={(event) => { event.currentTarget.src = imageFallback }} />
}

function propertyInquiryWhatsAppUrl(phone: string, property: Property, customer: { name: string; email: string; whatsapp: string }) {
  const digits = phone.replace(/\D/g, '')
  const normalized = digits.startsWith('55') ? digits : `55${digits}`
  const rows = [
    `Olá! Tenho interesse no imóvel ${property.code} - ${property.title} com ${property.bedrooms} ${property.bedrooms === 1 ? 'quarto' : 'quartos'}${property.suites ? ` sendo ${property.suites} ${property.suites === 1 ? 'suíte' : 'suítes'}` : ''}.`,
    `Meu nome: ${customer.name}`,
    `Meu WhatsApp: ${customer.whatsapp}`,
    `Meu e-mail: ${customer.email}`,
    `Tipo/finalidade: ${property.type} · ${property.purpose === 'VENDA' ? 'Venda' : property.purpose === 'ALUGUEL' ? 'Aluguel' : 'Venda e aluguel'}`,
    `Localização: ${property.neighborhood}, ${property.city} - ${property.state}`,
    '',
    `Link do imóvel: ${window.location.origin}/imoveis/${property.id}`,
  ]
  return `https://wa.me/${normalized}?text=${encodeURIComponent(rows.join('\n'))}`
}

function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const csv = rows.map((row) => row.map((value) => {
    const text = String(value ?? '')
    const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text
    return `"${safeText.replaceAll('"', '""')}"`
  }).join(',')).join('\r\n')
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function interactionDateBoundary(date: string, endExclusive = false): string | undefined {
  if (!date) return undefined
  const boundary = new Date(`${date}T00:00:00`)
  if (endExclusive) boundary.setDate(boundary.getDate() + 1)
  return boundary.toISOString()
}

function interactionMatchesRegions(interaction: PropertyInteraction, regions: string[]): boolean {
  if (!regions.length) return true
  const neighborhood = interaction.property_neighborhood.trim().toLocaleLowerCase('pt-BR')
  const city = interaction.property_city.trim().toLocaleLowerCase('pt-BR')
  const state = interaction.property_state.trim().toLocaleLowerCase('pt-BR')
  return regions.some((region) => {
    const [kind, value] = region.split(':', 2)
    return kind === 'neighborhood' ? neighborhood === value
      : kind === 'city' ? city === value
        : kind === 'state' ? state === value : false
  })
}

const propertyInquiryWhatsAppRecipient = '+55 61 99944 9411'

function PropertyCard({ property }: { property: Property }) {
  const sale = property.sale_price != null ? currency(property.sale_price) : null
  const rent = property.rent_price != null ? currency(property.rent_price) : null
  return <article className="property-card" data-reveal {...tiltHandlers(6)}>
    <span className="card-glare" aria-hidden="true" />
    <Link to={`/imoveis/${property.id}`} className="card-photo-wrap">
      <Photo property={property} className="card-photo" />
      <WatermarkOverlay settings={watermarkOf(property)} />
      {property.featured && <span className="featured-label">SELECIONADO</span>}
      {property.exclusive && <span className="exclusive-label"><BadgeCheck size={12} />EXCLUSIVIDADE</span>}
      <span className="card-code">{property.code}</span>
    </Link>
    <div className="card-copy">
      <span className="eyebrow">{property.type} <span>·</span> {property.neighborhood}</span>
      <Link to={`/imoveis/${property.id}`} className="card-title">{property.title}</Link>
      <span className="card-location"><MapPin size={14} />{property.city}, {property.state}</span>
      <div className="card-specs">
        <span><BedDouble size={16} />{property.bedrooms} quartos</span><span><Bath size={15} />{property.bathrooms} banheiros</span><span><Square size={15} />{property.total_area ?? '—'} m²</span>
      </div>
      <div className="card-footer">
        <div>{sale && <span className="price">{sale}</span>}{rent && <span className="rent-price">{sale ? `${rent}/mês` : `${rent}/mês`}</span>}</div>
        <Link aria-label={`Ver imóvel ${property.title}`} to={`/imoveis/${property.id}`} className="round-arrow"><ArrowUpRight size={18} /></Link>
      </div>
    </div>
  </article>
}

function PropertyCarousel({ properties, desktopGrid = false }: { properties: Property[]; desktopGrid?: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const dragStart = useRef<{ x: number; scrollLeft: number } | null>(null)
  const dragged = useRef(false)
  const [page, setPage] = useState(0)
  const [pageCount, setPageCount] = useState(1)

  function updatePage() {
    const track = trackRef.current
    const firstCard = track?.firstElementChild
    if (!track || !(firstCard instanceof HTMLElement) || !track.clientWidth) {
      setPage(0)
      setPageCount(1)
      return
    }
    const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0
    const cardsPerPage = Math.max(1, Math.round((track.clientWidth + gap) / (firstCard.offsetWidth + gap)))
    const pages = Math.max(1, Math.ceil(track.children.length / cardsPerPage))
    const maxScroll = Math.max(1, track.scrollWidth - track.clientWidth)
    setPageCount(pages)
    setPage(Math.min(pages - 1, Math.round((track.scrollLeft / maxScroll) * (pages - 1))))
  }

  const scrollFrame = useRef(0)
  function scheduleUpdatePage() {
    if (scrollFrame.current) return
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0
      updatePage()
    })
  }

  useEffect(() => {
    trackRef.current?.scrollTo({ left: 0 })
    updatePage()
    window.addEventListener('resize', scheduleUpdatePage, { passive: true })
    return () => {
      window.removeEventListener('resize', scheduleUpdatePage)
      cancelAnimationFrame(scrollFrame.current)
      scrollFrame.current = 0
    }
  }, [properties])

  function move(direction: -1 | 1) {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: direction * track.clientWidth, behavior: 'smooth' })
  }

  return <div className={`property-carousel${desktopGrid ? ' results-desktop-grid' : ''}`}>
    <div className="carousel-controls">
      <span>{page + 1} / {pageCount}</span>
      <button type="button" className="carousel-arrow" aria-label="Imóveis anteriores" onClick={() => move(-1)} disabled={page === 0}><ChevronLeft size={18} /></button>
      <button type="button" className="carousel-arrow" aria-label="Próximos imóveis" onClick={() => move(1)} disabled={page >= pageCount - 1}><ChevronRight size={18} /></button>
    </div>
    <div
      className="property-carousel-track"
      ref={trackRef}
      onScroll={scheduleUpdatePage}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button === 0) {
          dragStart.current = { x: event.clientX, scrollLeft: event.currentTarget.scrollLeft }
          dragged.current = false
        }
      }}
      onPointerMove={(event) => {
        if (!dragStart.current) return
        const distance = event.clientX - dragStart.current.x
        if (Math.abs(distance) > 5) dragged.current = true
        if (dragged.current) event.currentTarget.scrollLeft = dragStart.current.scrollLeft - distance
      }}
      onPointerUp={() => { dragStart.current = null }}
      onPointerCancel={() => { dragStart.current = null }}
      onClickCapture={(event) => {
        if (dragged.current) {
          event.preventDefault()
          event.stopPropagation()
          dragged.current = false
        }
      }}
    >
      {properties.map((property) => <PropertyCard key={property.id} property={property} />)}
    </div>
  </div>
}

type SearchFilters = { term: string; type: string }

function normalizeSearch(value: string | null | undefined) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR')
}

// Critério único de busca por localização/texto, usado pelos cards de região,
// pela listagem (/imoveis?q=...) e pela busca da página inicial. Ignora
// acentos e maiúsculas: o Kenlo envia bairros sem acento ("Jardim Botanico").
function matchesLocationTerm(property: Property, term: string | null | undefined) {
  const search = normalizeSearch(term)
  if (!search) return true
  return normalizeSearch(`${property.state} ${property.city} ${property.neighborhood} ${property.title} ${property.code}`).includes(search)
}

function matchesSearchFilters(property: Property, { term, type }: SearchFilters) {
  return matchesLocationTerm(property, term) && (!type || property.type === type)
}

function SearchBox({ initialPurpose = 'VENDA', onFiltersChange }: { initialPurpose?: string; onFiltersChange?: (filters: SearchFilters) => void }) {
  const navigate = useNavigate()
  const [purpose, setPurpose] = useState(initialPurpose)
  const [term, setTerm] = useState('')
  const [type, setType] = useState('')
  const termInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { onFiltersChange?.({ term, type }) }, [term, type, onFiltersChange])
  function submit(event: React.FormEvent) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (purpose) params.set('finalidade', purpose)
    if (term.trim()) params.set('q', term.trim())
    if (type) params.set('tipo', type)
    navigate(`/imoveis?${params.toString()}`)
  }
  // iOS às vezes rola demais ao abrir o teclado e esconde o campo focado; corrige depois que o teclado abre.
  function keepFieldVisible(event: React.FocusEvent<HTMLFormElement>) {
    const field = event.target
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return
    if (!window.matchMedia('(max-width: 760px)').matches) return
    window.setTimeout(() => {
      if (document.activeElement !== field) return
      const viewport = window.visualViewport
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportHeight = viewport?.height ?? window.innerHeight
      const rect = field.getBoundingClientRect()
      const visible = rect.top >= viewportTop + 8 && rect.bottom <= viewportTop + viewportHeight - 8
      if (visible) return
      window.scrollTo({ top: window.scrollY + rect.top - viewportTop - viewportHeight * 0.3, behavior: 'smooth' })
    }, 350)
  }
  return <form className="search-box" onSubmit={submit} onFocus={keepFieldVisible}>
    <div className="search-purpose">
      <button type="button" className={purpose !== 'ALUGUEL' ? 'active' : ''} onClick={() => setPurpose('VENDA')}>Comprar</button>
      <button type="button" className={purpose === 'ALUGUEL' ? 'active' : ''} onClick={() => setPurpose('ALUGUEL')}>Alugar</button>
    </div>
    <div className="search-fields">
      <label className="search-input"><MapPin size={18} /><input ref={termInputRef} list="property-locations" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Cidade, região ou bairro" aria-label="Cidade, região ou bairro" />{term && <button type="button" className="search-clear" aria-label="Limpar localização" onClick={() => { setTerm(''); termInputRef.current?.focus() }}><X size={16} /></button>}<datalist id="property-locations">{[...regions, 'Brasília', 'Distrito Federal'].map((region) => <option key={region} value={region} />)}</datalist></label>
      <label className="select-wrap"><Building2 size={17} /><select value={type} onChange={(event) => setType(event.target.value)} aria-label="Tipo de imóvel"><option value="">Tipo de imóvel</option>{propertyTypes.map((option) => <option key={option}>{option}</option>)}</select><ChevronDown size={15} /></label>
      <button className="button button-dark search-submit" type="submit"><Search size={17} />Buscar imóveis</button>
    </div>
  </form>
}

function HomePage() {
  const [properties, setProperties] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    getPublicProperties().then(setProperties).catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false))
  }, [])
  const [searchFilters, setSearchFilters] = useState<SearchFilters>({ term: '', type: '' })
  const hasSearchFilters = Boolean(searchFilters.term.trim() || searchFilters.type)
  const featured = useMemo(
    () => properties.filter((property) => property.featured && matchesSearchFilters(property, searchFilters)),
    [properties, searchFilters],
  )
  const [contactSettings, setContactSettings] = useState({ whatsapp: '' })
  useEffect(() => { getSiteSettings().then(setContactSettings).catch(() => undefined) }, [])
  // Vitrine 3D: todos os imóveis, os destacados primeiro.
  const showcase = useMemo(() => [...properties].sort((a, b) => Number(b.featured) - Number(a.featured)), [properties])
  const isMobile = useIsMobile()
  const regionCards = useMemo(() => regions.map((region) => {
    const matchingProperties = properties.filter((property) => matchesLocationTerm(property, region))
    const selectedProperty = matchingProperties[0]
    const propertyPhoto = selectedProperty?.property_images?.find((image) => image.is_cover)?.url
      ?? selectedProperty?.property_images?.[0]?.url
    const randomFallback = regionFallbackImages[Math.floor(Math.random() * regionFallbackImages.length)]
    return {
      region,
      count: matchingProperties.length,
      photo: selectedProperty ? propertyPhoto ?? null : randomFallback,
      watermark: selectedProperty && propertyPhoto ? watermarkOf(selectedProperty) : null,
    }
  }), [properties])
  return <>
    <Header />
    <main>
      <section className="hero hero-premium">
        <img className="hero-image" src="https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=2200&q=90" srcSet="https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=900&q=80 900w, https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1400&q=85 1400w, https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=2200&q=90 2200w" sizes="100vw" fetchPriority="high" alt="Residência contemporânea cercada por natureza" />
        <div className="hero-shade" />
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-content">
          <span className="hero-kicker"><span /> IMÓVEIS SELECIONADOS · BRASÍLIA E GOIÁS</span>
          <h1>Encontre um lugar<br />para chamar de <em className="hero-accent">seu</em><span className="hero-brand-line"><span className="hero-brand-rule" aria-hidden="true" /><span className="hero-brand-prefix">através da</span> <strong>RD&amp;S Imóveis</strong></span></h1>
          <p>Explore imóveis selecionados nas melhores regiões de Brasília e de outras localidades.</p>
        </div>
        <Showcase3D properties={showcase} variant="hero" />
        <div className="hero-search"><SearchBox onFiltersChange={setSearchFilters} /></div>
        <span className="hero-index">01 — 04</span>
      </section>
      <div className="section premium-stats-wrap"><StatsStrip properties={properties} regionCount={regionCards.filter((card) => card.count > 0).length} /></div>
      {/* Vitrine 3D fora do celular (pedido em 12/12/2026); no tablet continua nesta seção. */}
      {showcase.length > 2 && !isMobile && <section className="section showcase-section" data-reveal><div className="showcase-section-heading"><span className="eyebrow gold">VITRINE 3D</span><h2>Gire e descubra nossos imóveis</h2><p>Arraste para os lados e toque no imóvel da frente para ver os detalhes.</p></div><Showcase3D properties={showcase} variant="section" /></section>}
      <section className="section featured-section">
        <div className="section-heading" data-reveal><div><span className="eyebrow gold">ESCOLHAS RDS</span><h2>Imóveis em destaque</h2><p>Espaços com personalidade, selecionados para você.</p></div><Link to="/imoveis" className="text-link">Ver todos os imóveis <ArrowRight size={16} /></Link></div>
        {error && <div className="inline-error">{error}</div>}
        {featured.length > 0 && <PropertyCarousel properties={featured} />}
        {!featured.length && loading && <Loading message="Carregando seleção de imóveis" />}
        {!featured.length && !loading && <div className="empty-featured"><p>{error ? 'Não foi possível carregar os destaques.' : hasSearchFilters ? 'Nenhum imóvel em destaque para esta busca.' : 'Novos imóveis selecionados em breve.'}</p></div>}
      </section>
      <RegionMarquee regions={regionCards.filter((card) => card.count > 0).map((card) => card.region)} />
      <section className="regions-section" id="regioes">
        <div className="section region-intro" data-reveal><span className="eyebrow gold">ONDE VOCÊ QUER VIVER?</span><h2>Regiões que<br /><em>inspiram.</em></h2><p>Da vida tranquila perto do verde ao ritmo vibrante da cidade, há um endereço esperando por você.</p><Link to="/imoveis" className="text-link">Explorar regiões <ArrowRight size={16} /></Link></div>
        <div className="region-grid">{regionCards.map(({ region, count, photo, watermark }, index) => <Link key={region} to={`/imoveis?q=${encodeURIComponent(region)}`} className="region-tile" data-reveal style={{ ...(photo ? { backgroundImage: `url("${photo}")` } : {}), ['--reveal-delay' as string]: `${(index % 3) * 70}ms` }}><WatermarkOverlay settings={watermark} /><span>{count ? `${count} IMÓVEIS` : `DF · ${String(index + 1).padStart(2, '0')}`}</span><strong>{region}</strong><ArrowUpRight size={18} /></Link>)}</div>
      </section>
      <section className="editorial section" id="sobre"><div className="editorial-image" data-reveal><img src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=85" alt="Sala ampla com luz natural" loading="lazy" /><div className="editorial-badge" aria-hidden="true"><strong>RD&amp;S</strong><span>Curadoria de imóveis<br />em Brasília e Goiás</span></div></div><div className="editorial-copy" data-reveal><span className="eyebrow gold">MAIS DO QUE UM IMÓVEL</span><h2>Seu próximo capítulo começa com um <em>endereço.</em></h2><p>Acreditamos que encontrar um imóvel é encontrar um jeito de viver. Por isso, cada espaço da nossa curadoria é escolhido com atenção aos detalhes, à localização e às possibilidades que ele oferece.</p><Link to="/imoveis" className="button button-outline">Encontre seu lugar <ArrowRight size={16} /></Link></div></section>
      <section className="contact-banner"><div className="contact-banner-inner" data-reveal><span className="eyebrow">ESTAMOS AQUI PARA AJUDAR</span><h2>O próximo passo é seu.</h2><p>Conte para a gente o que procura. Vamos encontrar juntos.</p><div className="contact-banner-actions">{contactSettings.whatsapp && <a className="button button-gold" href={whatsappContactUrl(contactSettings.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle size={16} />Falar no WhatsApp</a>}<Link className="button button-ghost-light" to="/imoveis">Ver todos os imóveis <ArrowRight size={16} /></Link></div></div></section>
    </main>
    <Footer />
  </>
}

function Loading({ message = 'Carregando...' }: { message?: string }) {
  return <div className="loading-state"><span className="spinner" />{message}</div>
}

function ResultsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [properties, setProperties] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(() => !window.matchMedia('(max-width: 760px)').matches)
  const query = searchParams.get('q') ?? ''
  const purpose = searchParams.get('finalidade') ?? ''
  const [sort, setSort] = useState('recentes')
  const [filters, setFilters] = useState({ type: searchParams.get('tipo') ?? '', state: '', neighborhood: '' })
  useEffect(() => {
    let active = true
    setLoading(true)
    getPublicProperties().then((data) => { if (active) setProperties(data) }).catch((reason: Error) => { if (active) setError(reason.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  // Estatística anônima da pesquisa: espera a pessoa parar de mexer nos filtros; ao sair da página, envia a que estava pendente.
  const pendingSearch = useRef<SiteSearch | null>(null)
  useEffect(() => {
    const search: SiteSearch = { texto: query, bairro: filters.neighborhood, tipo: filters.type, finalidade: purpose }
    pendingSearch.current = Object.values(search).some((value) => value?.trim()) ? search : null
    const timer = window.setTimeout(() => { if (pendingSearch.current) recordSearch(pendingSearch.current); pendingSearch.current = null }, 2500)
    return () => window.clearTimeout(timer)
  }, [query, purpose, filters.neighborhood, filters.type])
  useEffect(() => () => { if (pendingSearch.current) recordSearch(pendingSearch.current) }, [])
  const results = useMemo(() => {
    return properties.filter((property) => {
      return matchesLocationTerm(property, query) &&
        (!purpose || property.purpose === purpose || property.purpose === 'AMBOS') &&
        (!filters.type || property.type === filters.type) &&
        (!filters.state || normalizeSearch(property.state).includes(normalizeSearch(filters.state))) &&
        (!filters.neighborhood || normalizeSearch(property.neighborhood).includes(normalizeSearch(filters.neighborhood)))
    }).sort((a, b) => {
      if (sort === 'menor-preco') return (a.sale_price ?? a.rent_price ?? 0) - (b.sale_price ?? b.rent_price ?? 0)
      if (sort === 'maior-preco') return (b.sale_price ?? b.rent_price ?? 0) - (a.sale_price ?? a.rent_price ?? 0)
      if (sort === 'maior-area') return (b.total_area ?? 0) - (a.total_area ?? 0)
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
  }, [properties, query, purpose, filters, sort])
  function setFilter(key: keyof typeof filters, value: string) { setFilters((current) => ({ ...current, [key]: value })) }
  function clearFilters() {
    setFilters({ type: '', state: '', neighborhood: '' })
    setSearchParams({})
  }
  const activeFilterCount = Number(Boolean(purpose)) + Number(Boolean(filters.type)) + Number(Boolean(filters.state)) + Number(Boolean(filters.neighborhood))
  const availableStates = [...new Set(properties.map((property) => property.state).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  // Uma opção por bairro, mesmo quando ele vem com e sem acento (o filtro já ignora acentos);
  // prefere a grafia acentuada para exibir.
  const neighborhoodsByKey = new Map<string, string>()
  for (const neighborhood of properties.map((property) => property.neighborhood?.trim()).filter(Boolean)) {
    const key = normalizeSearch(neighborhood)
    const current = neighborhoodsByKey.get(key)
    const hasAccent = (value: string) => /[À-ſ]/.test(value)
    if (!current || (!hasAccent(current) && hasAccent(neighborhood))) neighborhoodsByKey.set(key, neighborhood)
  }
  const availableNeighborhoods = [...neighborhoodsByKey.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return <><Header /><main className="results-page">
    <div className="results-heading"><div><span className="eyebrow gold">A SUA PRÓXIMA HISTÓRIA</span><h1>Encontre seu imóvel</h1><p>Explore espaços escolhidos para combinar com o seu jeito de viver.</p></div><div className="results-breadcrumb"><Link to="/">Início</Link><ChevronRight size={14} /> Imóveis</div></div>
    <div className="results-layout">
      <aside id="property-filter-panel" className={`filter-panel ${filtersOpen ? '' : 'filters-collapsed'}`}>
        <div className="filter-title"><span><SlidersHorizontal size={17} /> Filtros</span><div><button className="clear-button" onClick={clearFilters}>Limpar</button><button type="button" className="filter-close" onClick={() => setFiltersOpen(false)} aria-label="Fechar filtros"><X size={18} /></button></div></div>
        <label className="field-label">Finalidade<select value={purpose} onChange={(event) => { const params = new URLSearchParams(searchParams); event.target.value ? params.set('finalidade', event.target.value) : params.delete('finalidade'); setSearchParams(params) }}><option value="">Todas</option><option value="VENDA">Comprar</option><option value="ALUGUEL">Alugar</option></select></label>
        <label className="field-label">Tipo de imóvel<select value={filters.type} onChange={(event) => setFilter('type', event.target.value)}><option value="">Todos os tipos</option>{propertyTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
        <div className="filter-divider" />
        <span className="filter-group-title">Localização</span>
        <label className="field-label">Estado<select value={filters.state} onChange={(event) => setFilter('state', event.target.value)}><option value="">Todos os estados</option>{availableStates.map((state) => <option key={state}>{state}</option>)}</select></label>
        <label className="field-label">Região / bairro<input list="property-neighborhoods" value={filters.neighborhood} onChange={(event) => setFilter('neighborhood', event.target.value)} placeholder="Ex.: Asa Sul" /><datalist id="property-neighborhoods">{availableNeighborhoods.map((neighborhood) => <option key={neighborhood} value={neighborhood} />)}</datalist></label>
      </aside>
      <section className="results-content">
        <div className="result-toolbar"><div><button type="button" className="filter-toggle" aria-expanded={filtersOpen} aria-controls="property-filter-panel" onClick={() => setFiltersOpen(!filtersOpen)}><Filter size={16} />{filtersOpen ? 'Ocultar filtros' : 'Filtrar imóveis'}{activeFilterCount > 0 && <span className="active-filter-count">{activeFilterCount}</span>}</button><span><strong>{loading ? '—' : results.length}</strong> imóveis encontrados</span></div><label className="sort-select"><span className="sort-select-label">Ordenar por</span><select aria-label="Ordenar por" value={sort} onChange={(event) => setSort(event.target.value)}><option value="recentes">Mais recentes</option><option value="menor-preco">Menor preço</option><option value="maior-preco">Maior preço</option><option value="maior-area">Maior metragem</option></select></label></div>
        {error && <div className="inline-error">{error}</div>}
        {loading ? <Loading message="Buscando imóveis" /> : results.length ? <PropertyCarousel properties={results} desktopGrid /> : <div className="empty-state"><Search size={28} /><h3>Nenhum imóvel encontrado</h3><p>Tente ajustar ou limpar os filtros para ampliar sua busca.</p><button className="button button-outline" onClick={clearFilters}>Limpar filtros</button></div>}
      </section>
    </div>
  </main><Footer /></>
}

function DetailPage() {
  const { id = '' } = useParams()
  // Modo consulta: aberto pela listagem do painel (administrador consultivo). Só leitura: sem formulário de contato,
  // sem a janela automática e sem registrar clique no WhatsApp; "Voltar" devolve à listagem com os filtros.
  const location = useLocation()
  const fromAdmin = typeof (location.state as { fromAdmin?: unknown } | null)?.fromAdmin === 'string' && ((location.state as { fromAdmin: string }).fromAdmin).startsWith('/admin') ? (location.state as { fromAdmin: string }).fromAdmin : ''
  const [property, setProperty] = useState<Property | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [settingsError, setSettingsError] = useState('')
  const [settings, setSettings] = useState({ company_name: 'RDS Imóveis', whatsapp: '', contact_email: '', instagram_url: '' })
  const [photo, setPhoto] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const [inquiry, setInquiry] = useState({ name: '', email: '', whatsapp: '' })
  const [inquiryConsent, setInquiryConsent] = useState(false)
  const [inquirySending, setInquirySending] = useState(false)
  const [inquirySent, setInquirySent] = useState(false)
  const [inquiryError, setInquiryError] = useState('')
  const [inquiryModalOpen, setInquiryModalOpen] = useState(false)
  const [inquiryModalDismissed, setInquiryModalDismissed] = useState(false)
  const inquiryRequestId = useRef(0)
  const lastWhatsAppClickAt = useRef(0)
  useEffect(() => {
    inquiryRequestId.current += 1
    setProperty(null)
    setLoading(true)
    setError('')
    setInquiry({ name: '', email: '', whatsapp: '' })
    setInquiryConsent(false)
    setInquirySending(false)
    setInquirySent(false)
    setInquiryError('')
    setInquiryModalOpen(false)
    setInquiryModalDismissed(false)
    let active = true
    // No modo consulta lê também os imóveis não publicados (o banco só libera para a equipe logada).
    ;(fromAdmin ? getAdminProperties().then((list) => list.length ? list : getPublicProperties()).catch(() => getPublicProperties()) : getPublicProperties()).then((properties) => {
      const found = properties.find((candidate) => candidate.id === id || candidate.code === id)
      if (active) setProperty(found ?? null)
    }).catch((reason: Error) => { if (active) setError(reason.message) }).finally(() => { if (active) setLoading(false) })
    getSiteSettings().then((siteSettings) => { if (active) setSettings(siteSettings) }).catch((reason: Error) => { if (active) setSettingsError(reason.message) })
    return () => { active = false }
  }, [id, fromAdmin])
  useEffect(() => {
    if (fromAdmin || !property || (property.id !== id && property.code !== id) || inquiryModalDismissed || inquirySent) return
    const timer = window.setTimeout(() => setInquiryModalOpen(true), 10_000)
    return () => window.clearTimeout(timer)
  }, [id, property, inquiryModalDismissed, inquirySent, fromAdmin])
  // Visualização: conta depois de 3 segundos com a página visível, uma vez por visita (regra também garantida no banco).
  const viewedId = !fromAdmin && property && (property.id === id || property.code === id) ? property.id : ''
  useEffect(() => viewedId ? recordPropertyView(viewedId) : undefined, [viewedId])
  useEffect(() => {
    if (!inquiryModalOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setInquiryModalOpen(false)
        setInquiryModalDismissed(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [inquiryModalOpen])
  if (loading) return <><Header /><Loading message="Carregando imóvel" /></>
  if (error || !property) return <><Header /><div className="empty-state detail-empty"><Home size={30} /><h2>Imóvel não encontrado</h2><p>{error || 'Este imóvel não está disponível ou não existe.'}</p><Link className="button button-outline" to="/imoveis">Voltar aos imóveis</Link></div><Footer /></>
  const images = property.property_images?.length ? property.property_images : [{ id: 'fallback', property_id: id, url: imageFallback, display_order: 0, is_cover: true }]
  const currentProperty = property
  const contactPhone = property.broker?.whatsapp ?? property.broker?.phone ?? property.captor?.whatsapp ?? property.captor?.phone ?? settings.whatsapp
  const inquiryWhatsAppUrl = inquirySent ? propertyInquiryWhatsAppUrl(propertyInquiryWhatsAppRecipient, property, inquiry) : ''
  async function submitInquiry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setInquirySending(true)
    setInquiryError('')
    const requestId = ++inquiryRequestId.current
    try {
      const form = event.currentTarget
      const website = new FormData(form).get('website')?.toString() ?? ''
      await sendPropertyInquiry({ propertyId: currentProperty.id, ...inquiry, honeypot: website })
      if (inquiryRequestId.current === requestId) {
        setInquirySent(true)
        setInquiryModalOpen(false)
      }
    } catch (reason) {
      if (inquiryRequestId.current === requestId) setInquiryError(reason instanceof Error ? reason.message : 'Não foi possível enviar sua solicitação.')
    } finally {
      if (inquiryRequestId.current === requestId) setInquirySending(false)
    }
  }
  function trackWhatsAppClick() {
    const now = Date.now()
    if (now - lastWhatsAppClickAt.current < 1500) return
    lastWhatsAppClickAt.current = now
    void trackPropertyWhatsAppClick(currentProperty.id).catch((reason) => {
      console.error('WhatsApp click tracking failed:', reason)
    })
  }
  const watermark = property.property_images?.length ? watermarkOf(property) : null
  function shiftPhoto(direction: number) { setPhoto((current) => (current + direction + images.length) % images.length) }
  const detailFeatureGroups = [
    ...propertyFeatureGroups.map(([label, key]) => ({ label, items: property[key] ?? [] })),
    ...(property.social_balcony ? [{ label: 'Área social', items: ['Sacada ou varanda na área social'] }] : []),
  ].filter((group) => group.items.length > 0)
  const groupedFeatureNames = new Set(detailFeatureGroups.flatMap((group) => group.items))
  const otherFeatures = property.features.filter((feature) => !groupedFeatureNames.has(feature))
  const hasVideo = Boolean(property.property_videos?.some((video) => youtubeEmbed(video.url)))
  return <><Header /><main className="detail-page">
    <div className="detail-topline">{fromAdmin ? <Link to={fromAdmin}><ArrowLeft size={15} /> Voltar à listagem</Link> : <Link to="/imoveis"><ArrowLeft size={15} /> Voltar aos imóveis</Link>}<span>{property.code}{fromAdmin ? ` · ${statusNames[property.status]}` : ''}</span></div>
    <div className="gallery">
      <div className={watermark?.position === 'bottom_right' ? 'gallery-main-wrap count-left' : 'gallery-main-wrap'}>
        <button className="gallery-main" onClick={() => setLightbox(true)} aria-label="Ampliar foto"><img src={images[photo].url} alt={`${property.title} — foto ${photo + 1}`} onError={(event) => { event.currentTarget.src = imageFallback }} /><WatermarkOverlay settings={watermark} /></button>
        <div className="gallery-badges">
          <span className="gallery-count">{photo + 1} / {images.length} <ArrowUpRight size={14} /></span>
          {hasVideo && <button type="button" className="gallery-video-button" onClick={() => document.getElementById('video-do-imovel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Play size={13} fill="currentColor" /> Ver vídeo</button>}
        </div>
      </div>
      <div className="gallery-thumbs">{images.slice(0, 4).map((image, index) => <button key={image.id} className={index === photo ? 'thumb active' : 'thumb'} onClick={() => setPhoto(index)}><img src={image.url} alt={`Miniatura ${index + 1}`} /><WatermarkOverlay settings={watermark} /></button>)}{images.length > 4 && <button className="more-photos" onClick={() => setLightbox(true)}>+{images.length - 4}<span>fotos</span></button>}</div>
    </div>
    <div className="detail-grid">
      <article className="detail-main">
        <span className="eyebrow gold">{property.type} <span>·</span> {property.neighborhood}, {property.city}</span>
        <h1>{property.title}</h1>
        <PropertyShare id={property.id} title={property.title} />
        {property.exclusive && <span className="exclusive-badge" title="Imóvel anunciado com exclusividade pela RDS Imóveis"><BadgeCheck size={16} />Exclusividade</span>}
        <p className="detail-location"><MapPin size={16} />{property.city}, {property.state}</p>
        <div className="detail-specs"><span><BedDouble />{property.bedrooms} quartos</span><span><Bath />{property.bathrooms} banheiros</span><span><Square />{property.total_area ?? '—'} m²</span><span><DoorOpen />{property.parking_spaces} vagas</span></div>
        <div className="detail-section"><h2>Sobre este imóvel</h2><p className="description">{property.description}</p></div>
        <div className="detail-section"><h2>Detalhes do imóvel</h2><div className="detail-facts">{[
          ['Código', property.code], ['Tipo', property.type], ['Área total', property.total_area ? `${property.total_area} m²` : '—'],
          ['Área privativa', property.private_area ? `${property.private_area} m²` : '—'], ['Dormitórios', String(property.bedrooms)], ['Salas', property.living_rooms == null ? '—' : String(property.living_rooms)], ['Suítes', String(property.suites)],
          ['Banheiros', String(property.bathrooms)], ['Vagas', String(property.parking_spaces)], ['Condomínio', currency(property.condo_fee)],
          ['IPTU', property.property_tax ? `${currency(property.property_tax)} ${property.tax_frequency === 'ANUAL' ? '/ ano' : '/ mês'}` : '—'],
        ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></div>
        {(property.owner_name || property.owner_phone) && <div className="detail-section"><h2>Dados do proprietário</h2><div className="detail-facts">{property.owner_name && <div><span>Nome</span><strong>{property.owner_name}</strong></div>}{property.owner_phone && <div><span>Telefone</span><strong><a href={`tel:${property.owner_phone.replace(/[^\d+]/g, '')}`}>{property.owner_phone}</a></strong></div>}</div></div>}
        {!!otherFeatures.length && <div className="detail-section"><h2>Outros diferenciais</h2><div className="feature-tags">{otherFeatures.map((feature) => <span key={feature}><Check size={14} />{feature}</span>)}</div></div>}
        {detailFeatureGroups.map((group) => <div className="detail-section" key={group.label}><h2>{group.label}</h2><div className="feature-tags">{group.items.map((feature) => <span key={feature}><Check size={14} />{feature}</span>)}</div></div>)}
        {hasVideo && <div className="detail-section" id="video-do-imovel"><h2>Conheça por vídeo</h2><div className="video-grid">{(property.property_videos ?? []).map((video) => { const embed = youtubeEmbed(video.url); return embed ? <iframe key={video.id} src={embed} title={`Vídeo de ${property.title}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /> : null })}</div></div>}
        {!!property.property_links?.length && <div className="detail-section"><h2>Saiba mais</h2><div className="external-links">{property.property_links.filter((link) => link.is_public).map((link) => <a key={link.id} href={link.url} target="_blank" rel="noreferrer">{link.image_url ? <img src={link.image_url} alt="" /> : <ArrowUpRight size={16} />}{link.name}</a>)}</div></div>}
      </article>
      <aside className="contact-card">
        <span className="eyebrow gold">VALOR DO IMÓVEL</span>
        {property.sale_price != null && <div className="detail-price">{currency(property.sale_price)}<span>Venda</span></div>}
        {property.rent_price != null && <div className="detail-rent">{currency(property.rent_price)}<span>/ mês</span></div>}
        {property.condo_fee != null && <span className="condo-note">Condomínio {currency(property.condo_fee)} / mês</span>}
        <div className="contact-divider" />
        <span className="eyebrow">ATENDIMENTO</span>
        <div className="agent"><div className="agent-avatar">{property.broker?.photo_url || property.captor?.photo_url ? <img src={property.broker?.photo_url ?? property.captor?.photo_url ?? ''} alt="" /> : <CircleUserRound size={25} />}</div><div><strong>{property.broker?.name ?? property.captor?.name ?? 'Equipe RDS'}</strong><span>Especialista imobiliário</span></div></div>
        {fromAdmin ? null : contactPhone ? <a className="button button-dark full-button" href={whatsappUrl(contactPhone, property.code)} target="_blank" rel="noreferrer" onClick={trackWhatsAppClick}>Conversar pelo WhatsApp <ArrowUpRight size={17} /></a> : <span className="contact-unavailable">{settingsError ? 'Não foi possível carregar os canais de contato.' : 'WhatsApp não configurado para este atendimento.'}</span>}
        <span className="property-code-note">Código do imóvel: {property.code}</span>
      </aside>
    </div>
    {!fromAdmin && <section className="property-inquiry" aria-labelledby="property-inquiry-title">
      <div className="property-inquiry-copy"><span className="eyebrow gold">FALE COM A RDS</span><h2 id="property-inquiry-title">Gostou deste imóvel?</h2><p>Deixe seus dados para recebermos seu interesse. Enviaremos os detalhes do imóvel e suas informações para nossa equipe.</p></div>
      {inquirySent ? <div className="inquiry-result success-alert" role="status"><strong>Solicitação enviada!</strong><span>Enviamos os dados do imóvel e seu contato para a equipe RDS.</span><a className="button button-dark full-button" href={inquiryWhatsAppUrl} target="_blank" rel="noreferrer" onClick={trackWhatsAppClick}><MessageCircle size={17} /> Enviar também pelo WhatsApp</a></div> : <form className="property-inquiry-form" onSubmit={(event) => void submitInquiry(event)}>
        {inquiryError && <div className="admin-alert error-alert" role="alert">{inquiryError}</div>}
        <label className="inquiry-honeypot" aria-hidden="true">Não preencher<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <label className="admin-field">Seu nome<input required maxLength={120} autoComplete="name" value={inquiry.name} onChange={(event) => setInquiry((current) => ({ ...current, name: event.target.value }))} placeholder="Nome completo" /></label>
        <label className="admin-field">Seu WhatsApp<input required type="tel" maxLength={25} autoComplete="tel" value={inquiry.whatsapp} onChange={(event) => setInquiry((current) => ({ ...current, whatsapp: event.target.value }))} placeholder="(61) 99999-9999" /></label>
        <label className="admin-field inquiry-email-field">Seu e-mail<input required type="email" maxLength={254} autoComplete="email" value={inquiry.email} onChange={(event) => setInquiry((current) => ({ ...current, email: event.target.value }))} placeholder="voce@email.com" /></label>
        <label className="inquiry-consent"><input required type="checkbox" checked={inquiryConsent} onChange={(event) => setInquiryConsent(event.target.checked)} /><span>Autorizo o uso destes dados pela RDS Imóveis e pelo responsável por este anúncio para tratar do meu interesse neste imóvel.</span></label>
        <button className="button button-dark full-button" disabled={inquirySending}>{inquirySending ? 'Enviando solicitação...' : 'Enviar meu interesse'} <ArrowRight size={17} /></button>
      </form>}
    </section>}
    {!fromAdmin && inquiryModalOpen && !inquirySent && <div className="inquiry-modal-backdrop" onClick={() => { setInquiryModalOpen(false); setInquiryModalDismissed(true) }}>
      <section className="inquiry-modal" role="dialog" aria-modal="true" aria-labelledby="inquiry-modal-title" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="inquiry-modal-close" aria-label="Fechar formulário de interesse" onClick={() => { setInquiryModalOpen(false); setInquiryModalDismissed(true) }}><X size={19} /></button>
        <span className="eyebrow gold">FALE COM A RDS</span>
        <h2 id="inquiry-modal-title">Gostou deste imóvel?</h2>
        <p>Deixe seus dados e nossa equipe entrará em contato para conversar sobre <strong>{property.title}</strong>.</p>
        <form className="property-inquiry-form inquiry-modal-form" onSubmit={(event) => void submitInquiry(event)}>
          {inquiryError && <div className="admin-alert error-alert" role="alert">{inquiryError}</div>}
          <label className="inquiry-honeypot" aria-hidden="true">Não preencher<input name="website" tabIndex={-1} autoComplete="off" /></label>
          <label className="admin-field">Seu nome<input required maxLength={120} autoComplete="name" value={inquiry.name} onChange={(event) => setInquiry((current) => ({ ...current, name: event.target.value }))} placeholder="Nome completo" /></label>
          <label className="admin-field">Seu WhatsApp<input required type="tel" maxLength={25} autoComplete="tel" value={inquiry.whatsapp} onChange={(event) => setInquiry((current) => ({ ...current, whatsapp: event.target.value }))} placeholder="(61) 99999-9999" /></label>
          <label className="admin-field inquiry-email-field">Seu e-mail<input required type="email" maxLength={254} autoComplete="email" value={inquiry.email} onChange={(event) => setInquiry((current) => ({ ...current, email: event.target.value }))} placeholder="voce@email.com" /></label>
          <label className="inquiry-consent"><input required type="checkbox" checked={inquiryConsent} onChange={(event) => setInquiryConsent(event.target.checked)} /><span>Autorizo o uso destes dados pela RDS Imóveis e pelo responsável por este anúncio para tratar do meu interesse neste imóvel.</span></label>
          <button className="button button-dark full-button" disabled={inquirySending}>{inquirySending ? 'Enviando solicitação...' : 'Enviar meu interesse'} <ArrowRight size={17} /></button>
        </form>
      </section>
    </div>}
    {lightbox && <div className="lightbox" role="dialog" aria-modal="true" aria-label="Galeria de fotos"><button className="lightbox-close" onClick={() => setLightbox(false)} aria-label="Fechar"><X /></button><button className="lightbox-arrow prev" onClick={() => shiftPhoto(-1)} aria-label="Foto anterior"><ChevronLeft /></button><div className="lightbox-photo"><img src={images[photo].url} alt={property.title} /><WatermarkOverlay settings={watermark} /></div><button className="lightbox-arrow next" onClick={() => shiftPhoto(1)} aria-label="Próxima foto"><ChevronRight /></button><span>{photo + 1} / {images.length}</span></div>}
  </main><Footer /></>
}

const blankInput: PropertyInput = {
  code: '', title: '', type: 'Apartamento', dfimoveis_type: null, dfimoveis_subtype: null, olx_property_type: null, purpose: 'VENDA', status: 'CRIADO', captor_id: null, broker_id: null,
  zip_code: null, state: 'Distrito Federal', city: 'Brasília', neighborhood: '', address: null, number: null, complement: null,
  sale_price: null, rent_price: null, condo_fee: null, property_tax: null, tax_frequency: null,
  total_area: null, private_area: null, land_area: null, bedrooms: 0, suites: 0, bathrooms: 0, parking_spaces: 0,
  floor: null, construction_year: null, furnished: false, financing: false, trade: false, features: [],
  owner_name: null, owner_phone: null, living_rooms: null, social_balcony: false, infrastructure: [], service_areas: [],
  leisure_areas: [], intimate_features: [], closets: [], floor_types: [], description: '', featured: true, exclusive: false,
  show_watermark: true, watermark_position: defaultWatermarkPosition, watermark_transparency: defaultWatermarkTransparency,
}

const brazilianStateNames: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará',
  DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná',
  PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina',
  SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
}

function propertyInput(property: Property | null): PropertyInput {
  if (!property) return { ...blankInput }
  const { id: _id, created_at: _created, updated_at: _updated, captor: _captor, broker: _broker, property_images: _images, property_videos: _videos, property_links: _links, status_history: _history, integrations: _integrations, kenlo: _kenlo, ...input } = property
  void _id; void _created; void _updated; void _captor; void _broker; void _images; void _videos; void _links; void _history; void _integrations; void _kenlo
  const values = { ...blankInput, ...input }
  if (property.furnished && !values.infrastructure.includes('Mobiliado')) values.infrastructure = [...values.infrastructure, 'Mobiliado']
  return values
}

const propertyEditorDraftPrefix = 'rds-property-editor-draft:'
const propertyEditorDraftLifetime = 5 * 60 * 1000

interface PropertyEditorDraft {
  updatedAt: number
  values: PropertyInput
  images: PropertyImage[]
  videos: string
  links: PropertyLink[]
  activePortals: IntegrationPortal[]
  hadPendingPhotos: boolean
}

function propertyEditorDraftKey(userId: string, propertyId: string | null) {
  return `${propertyEditorDraftPrefix}${userId}:${propertyId ?? 'new'}`
}

function readPropertyEditorDraft(userId: string, propertyId: string | null): PropertyEditorDraft | null {
  const key = propertyEditorDraftKey(userId, propertyId)
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const draft: unknown = JSON.parse(raw)
    if (!draft || typeof draft !== 'object') {
      localStorage.removeItem(key)
      return null
    }
    const candidate = draft as Partial<PropertyEditorDraft>
    const valid = typeof candidate.updatedAt === 'number'
      && Date.now() - candidate.updatedAt < propertyEditorDraftLifetime
      && candidate.updatedAt <= Date.now()
      && candidate.values != null
      && Array.isArray(candidate.images)
      && typeof candidate.videos === 'string'
      && Array.isArray(candidate.links)
      && Array.isArray(candidate.activePortals)
    if (!valid) {
      localStorage.removeItem(key)
      return null
    }
    return candidate as PropertyEditorDraft
  } catch (reason) {
    console.error('Could not restore the property editor draft:', reason)
    return null
  }
}

function clearPropertyEditorDraft(userId: string, propertyId: string | null) {
  try {
    localStorage.removeItem(propertyEditorDraftKey(userId, propertyId))
  } catch (reason) {
    console.error('Could not clear the property editor draft:', reason)
  }
}

// Id reservado para o imóvel novo (por aba): o link /imoveis/<id> vai no vídeo do YouTube antes de salvar.
const pendingPropertyIdPrefix = 'rds:pending-property-id:'

function pendingPropertyId(userId: string): string {
  const key = `${pendingPropertyIdPrefix}${userId}`
  try {
    const saved = sessionStorage.getItem(key)
    if (saved && /^[0-9a-f-]{36}$/i.test(saved)) return saved
    const created = crypto.randomUUID()
    sessionStorage.setItem(key, created)
    return created
  } catch {
    return crypto.randomUUID()
  }
}

function clearPendingPropertyId(userId: string) {
  try { sessionStorage.removeItem(`${pendingPropertyIdPrefix}${userId}`) } catch { /* sem armazenamento: nada a limpar */ }
}

const youtubePurposeNames: Record<Purpose, string> = { VENDA: 'Venda', ALUGUEL: 'Aluguel', AMBOS: 'Venda e aluguel' }

function youtubeHashtag(text: string): string {
  const words = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean)
  return words.length ? `#${words.map((word) => word[0].toUpperCase() + word.slice(1)).join('')}` : ''
}

/** Título e descrição do vídeo no YouTube: dados públicos do imóvel, link da página e contato da imobiliária (nunca endereço exato nem dados do proprietário). */
function youtubeVideoTexts(values: PropertyInput, propertyUrl: string, settings: Pick<SiteSettings, 'company_name' | 'whatsapp' | 'instagram_url'>): { title: string; description: string } {
  const company = settings.company_name.trim() || 'RDS Imóveis'
  const place = [values.neighborhood.trim(), values.city.trim()].filter(Boolean).join(', ')
  const baseTitle = values.title.trim() || [values.type, values.neighborhood || values.city].filter(Boolean).join(' em ')
  const suffix = ` | ${company}`
  const title = baseTitle.length + suffix.length <= 100 ? `${baseTitle}${suffix}` : baseTitle.slice(0, 100)
  const area = values.private_area ?? values.total_area ?? values.land_area ?? null
  const features = [
    area ? `${String(area).replace('.', ',')} m²` : '',
    values.bedrooms ? `${values.bedrooms} ${values.bedrooms === 1 ? 'quarto' : 'quartos'}${values.suites ? ` (${values.suites} ${values.suites === 1 ? 'suíte' : 'suítes'})` : ''}` : '',
    values.parking_spaces ? `${values.parking_spaces} ${values.parking_spaces === 1 ? 'vaga' : 'vagas'}` : '',
  ].filter(Boolean).join(' · ')
  const prices = [
    values.sale_price != null && values.purpose !== 'ALUGUEL' ? `Venda: ${currency(values.sale_price)}` : '',
    values.rent_price != null && values.purpose !== 'VENDA' ? `Aluguel: ${currency(values.rent_price)}/mês` : '',
    values.condo_fee ? `Condomínio: ${currency(values.condo_fee)}` : '',
  ].filter(Boolean).join(' · ')
  const head = [
    `${baseTitle} – ${company}`,
    [youtubePurposeNames[values.purpose], values.type, [place, values.state].filter(Boolean).join(' – ')].filter(Boolean).join(' · '),
    `Fotos e todos os detalhes: ${propertyUrl}`,
    '',
    prices,
    features,
    values.code.trim() ? `Código do imóvel: ${values.code.trim()}` : '',
  ].filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''))
  const contact = [
    `Fale com a ${company}:`,
    settings.whatsapp ? `WhatsApp: ${whatsappContactUrl(settings.whatsapp).split('?')[0]}` : '',
    settings.instagram_url ? `Instagram: ${settings.instagram_url}` : '',
    `Site: ${new URL(propertyUrl).origin}`,
  ].filter(Boolean)
  const tags = [youtubeHashtag(values.type), youtubeHashtag(values.neighborhood), youtubeHashtag(values.city), youtubeHashtag('Imóveis')].filter((tag, index, all) => tag && all.indexOf(tag) === index).join(' ')
  // O YouTube recusa < e > e aceita até 5.000 bytes: a descrição do imóvel é cortada antes, para o link e o contato sempre irem.
  const body = (values.description ?? '').replace(/[<>]/g, '').trim()
  const fixed = [head.join('\n'), contact.join('\n'), tags].join('\n\n')
  const room = Math.max(0, 4600 - new TextEncoder().encode(fixed).length)
  let cut = body
  while (new TextEncoder().encode(cut).length > room) cut = cut.slice(0, Math.max(0, cut.length - 100))
  const description = [head.join('\n').trim(), cut === body ? body : `${cut.trim()}…`, contact.join('\n'), tags].filter(Boolean).join('\n\n')
  return { title, description: description.replace(/[<>]/g, '') }
}

function clearUserPropertyEditorDrafts(userId: string) {
  try {
    const prefix = `${propertyEditorDraftPrefix}${userId}:`
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key): key is string => key?.startsWith(prefix) ?? false)
    keys.forEach((key) => localStorage.removeItem(key))
  } catch (reason) {
    console.error('Could not clear the administrator property drafts:', reason)
  }
}

function PropertyEditor({ property, userId, captors, brokers, onCancel, onSaved }: {
  property: Property | null
  userId: string
  captors: Captor[]
  brokers: Captor[]
  onCancel: () => void
  onSaved: () => void
}) {
  const draftKey = propertyEditorDraftKey(userId, property?.id ?? null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [initialDraft] = useState(() => readPropertyEditorDraft(userId, property?.id ?? null))
  const [values, setValues] = useState<PropertyInput>(() => ({ ...propertyInput(property), ...initialDraft?.values }))
  // Imóvel novo já nasce com o id reservado: o link usado na descrição permanece igual após salvar.
  const [savedPropertyId] = useState(() => property?.id ?? pendingPropertyId(userId))
  const [siteSettings, setSiteSettings] = useState({ company_name: 'RDS Imóveis', whatsapp: '', instagram_url: '' })
  useEffect(() => {
    let active = true
    getSiteSettings().then((settings) => { if (active) setSiteSettings(settings) }).catch(() => undefined)
    return () => { active = false }
  }, [])
  const [images, setImages] = useState<PropertyImage[]>(() => initialDraft?.images ?? property?.property_images ?? [])
  const [photos, setPhotos] = useState<File[]>([])
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState<string[]>([])
  const [photoDownload, setPhotoDownload] = useState<{ busy: boolean; progress: string; error: string }>({ busy: false, progress: '', error: '' })
  // Baixa as fotos como estão no editor agora: as salvas (já sem as removidas, na ordem atual)
  // e as novas ainda não salvas. Os arquivos são os originais, sem a marca d'água, que é só visual.
  async function downloadAllPhotos() {
    const sources: Array<{ label: string; load: () => Promise<Blob> }> = [
      ...images.map((image, index) => ({
        label: index === 0 ? 'principal' : `foto-${index + 1}`,
        load: async () => {
          const response = await fetch(image.url, { mode: 'cors', cache: 'no-store' })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          return response.blob()
        },
      })),
      ...photos.map((file) => ({ label: file.name.replace(/\.[^.]+$/, ''), load: async () => file as Blob })),
    ]
    if (!sources.length) return
    const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }
    const entries: ZipEntry[] = []
    const failed: number[] = []
    setPhotoDownload({ busy: true, progress: `Preparando 0 de ${sources.length}...`, error: '' })
    for (const [index, source] of sources.entries()) {
      try {
        const blob = await source.load()
        const extension = extensions[blob.type] ?? 'jpg'
        const label = source.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `foto-${index + 1}`
        entries.push({ name: `${String(index + 1).padStart(2, '0')}-${label}.${extension}`, data: new Uint8Array(await blob.arrayBuffer()) })
      } catch (reason) {
        console.error(`Could not download photo ${index + 1}:`, reason)
        failed.push(index + 1)
      }
      setPhotoDownload((current) => ({ ...current, progress: `Preparando ${index + 1} de ${sources.length}...` }))
    }
    if (!entries.length) {
      setPhotoDownload({ busy: false, progress: '', error: 'Não foi possível baixar nenhuma foto. Verifique a conexão e tente novamente.' })
      return
    }
    const zip = createZip(entries)
    const baseName = (values.code.trim() || property?.code || 'imovel').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(zip)
    link.download = `${baseName}-fotos.zip`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    setPhotoDownload({
      busy: false,
      progress: '',
      error: failed.length ? `ZIP gerado com ${entries.length} de ${sources.length} fotos. Não foi possível baixar: ${failed.map((number) => `foto ${number}`).join(', ')}.` : '',
    })
  }
  useEffect(() => {
    const urls = photos.map((file) => URL.createObjectURL(file))
    setPhotoPreviewUrls(urls)
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [photos])
  const [videos, setVideos] = useState(() => initialDraft?.videos ?? (property?.property_videos ?? []).map((video) => video.url).join('\n'))
  const [links, setLinks] = useState<PropertyLink[]>(() => initialDraft?.links ?? property?.property_links ?? [])
  const [activePortals, setActivePortals] = useState<IntegrationPortal[]>(() => initialDraft?.activePortals ?? property?.integrations?.filter((integration) => integration.ativo).map((integration) => integration.portal) ?? [])
  const [draftRestored, setDraftRestored] = useState(Boolean(initialDraft))
  const dfMissing = dfImoveisMissingFields({ ...values, code: values.code || 'novo' })
  const wimoveisMissing = wimoveisMissingFields({
    ...values,
    code: values.code || 'novo',
    property_images: [...images, ...photos.map(() => ({ url: 'https://upload/novo.jpg' }))],
  })
  // Cartões de portal abertos. Ativar um portal abre o cartão dele; desativar só recolhe
  // (os dados preenchidos continuam no cadastro).
  const [expandedPortals, setExpandedPortals] = useState<IntegrationPortal[]>([])
  function togglePortal(portal: IntegrationPortal, active: boolean) {
    setActivePortals((current) => active ? [...new Set([...current, portal])] : current.filter((item) => item !== portal))
    setExpandedPortals((current) => active ? [...new Set([...current, portal])] : current.filter((item) => item !== portal))
  }
  function togglePortalExpanded(portal: IntegrationPortal) {
    setExpandedPortals((current) => current.includes(portal) ? current.filter((item) => item !== portal) : [...current, portal])
  }
  const olxMissing = vrsyncMissingFields({
    ...values,
    code: values.code || 'novo',
    // Fotos novas contam como JPG só se o arquivo for JPEG.
    property_images: [...images, ...photos.filter((file) => file.type === 'image/jpeg').map(() => ({ url: 'https://upload/novo.jpg' }))],
  })
  const [draftError, setDraftError] = useState('')
  const hadPendingPhotos = useRef(Boolean(initialDraft?.hadPendingPhotos))
  const [cepLookupStatus, setCepLookupStatus] = useState('')
  const fillContext = useMemo(() => ({
    propertyTypes,
    statuses: statuses.map((status) => ({ value: status, label: statusNames[status] })),
    captors: captors.filter((member) => member.active).map((member) => ({ id: member.id, name: member.name.replace(' · corretor', '') })),
    brokers: brokers.filter((member) => member.active).map((member) => ({ id: member.id, name: member.name.replace(' · corretor', '') })),
  }), [captors, brokers])
  // Título e descrição sugeridos para o vídeo enviado ao YouTube (seção 16).
  const youtube = youtubeVideoTexts(values, `${window.location.origin}/imoveis/${savedPropertyId}?origem=youtube`, siteSettings)
  // Publicação opcional no YouTube; a publicação no Instagram ficará disponível futuramente.
  const [publishYouTube, setPublishYouTube] = useState(false)
  const [youtubeMounted, setYoutubeMounted] = useState(false)
  // O YouTube só publica depois do primeiro salvamento do imóvel.
  const youtubeSent = useRef<Array<{ channelId: string; url: string }>>([])
  const [youtubeHasFile, setYoutubeHasFile] = useState(false)
  const [youtubePropertySaved, setYoutubePropertySaved] = useState(false)
  function applyTextImport(patch: Record<string, unknown>) {
    // Se o texto já trouxe endereço/bairro, a busca automática pelo CEP não deve sobrescrever.
    if (typeof patch.zip_code === 'string' && (patch.address || patch.neighborhood)) lastZipCode.current = patch.zip_code.replace(/\D/g, '')
    setValues((current) => ({ ...current, ...patch }))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const lastZipCode = useRef(String(initialDraft?.values.zip_code ?? property?.zip_code ?? '').replace(/\D/g, ''))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  // Enquanto salva: avisa antes de sair da página e trava a rolagem por trás da tela de espera.
  useEffect(() => {
    if (!saving) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    const previousOverflow = document.body.style.overflow
    window.addEventListener('beforeunload', warn)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('beforeunload', warn); document.body.style.overflow = previousOverflow }
  }, [saving])
  const featureOptions = ['Piscina', 'Churrasqueira', 'Varanda', 'Varanda gourmet', 'Academia', 'Elevador', 'Portaria 24h', 'Playground', 'Salão de festas', 'Ar-condicionado', 'Armários planejados', 'Área de serviço', 'Jardim', 'Outros']
  useEffect(() => {
    const draft: PropertyEditorDraft = {
      updatedAt: Date.now(),
      values,
      images,
      videos,
      links,
      activePortals,
      hadPendingPhotos: hadPendingPhotos.current || photos.length > 0,
    }
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft))
      hadPendingPhotos.current = draft.hadPendingPhotos
      setDraftError('')
    } catch (reason) {
      console.error('Could not save the property editor draft:', reason)
      setDraftError('Não foi possível guardar o rascunho neste navegador.')
    }
  }, [activePortals, draftKey, images, links, photos.length, values, videos])
  useEffect(() => {
    const zipCode = String(values.zip_code ?? '').replace(/\D/g, '')
    if (zipCode === lastZipCode.current) return
    lastZipCode.current = zipCode
    if (zipCode.length !== 8) {
      setCepLookupStatus('')
      return
    }

    const controller = new AbortController()
    let active = true
    const currentValues = values
    setCepLookupStatus('Buscando endereço pelo CEP...')
    fetch(`https://viacep.com.br/ws/${zipCode}/json/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Não foi possível consultar o CEP. Tente novamente.')
        const result: unknown = await response.json()
        if (!result || typeof result !== 'object' || 'erro' in result && result.erro === true) {
          throw new Error('CEP não encontrado. Confira o número e tente novamente.')
        }
        return result as { logradouro?: string; bairro?: string; localidade?: string; uf?: string }
      })
      .then((result) => {
        if (!active) return
        setValues((current) => ({
          ...current,
          ...(result.uf && current.state === currentValues.state ? { state: brazilianStateNames[result.uf] ?? result.uf } : {}),
          ...(result.localidade && current.city === currentValues.city ? { city: result.localidade } : {}),
          ...(result.bairro && current.neighborhood === currentValues.neighborhood ? { neighborhood: result.bairro } : {}),
          ...(result.logradouro && current.address === currentValues.address ? { address: result.logradouro } : {}),
        }))
        setCepLookupStatus('Endereço preenchido pelo CEP. Confira os dados antes de salvar.')
      })
      .catch((reason: unknown) => {
        if (!active || reason instanceof DOMException && reason.name === 'AbortError') return
        setCepLookupStatus(reason instanceof Error ? reason.message : 'Não foi possível consultar o CEP. Tente novamente.')
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [values.zip_code])
  function text(key: keyof PropertyInput, value: string) {
    setValues((current) => ({ ...current, [key]: value }))
  }
  function numeric(key: keyof PropertyInput, value: string) {
    const parsed = numberValue(value)
    setValues((current) => ({ ...current, [key]: parsed }))
  }
  function toggleFeature(feature: string) {
    setValues((current) => ({ ...current, features: current.features.includes(feature) ? current.features.filter((item) => item !== feature) : [...current.features, feature] }))
  }
  function togglePropertyOption(key: 'infrastructure' | 'service_areas' | 'leisure_areas' | 'intimate_features' | 'closets' | 'floor_types', option: string) {
    setValues((current) => {
      const selected = current[key].includes(option)
      let nextOptions = selected ? current[key].filter((item) => item !== option) : [...current[key], option]
      if (key === 'infrastructure' && !selected && option === 'Mobiliado') nextOptions = nextOptions.filter((item) => item !== 'Semimobiliado')
      if (key === 'infrastructure' && !selected && option === 'Semimobiliado') nextOptions = nextOptions.filter((item) => item !== 'Mobiliado')
      return {
        ...current,
        [key]: nextOptions,
        ...(key === 'infrastructure' && ['Mobiliado', 'Semimobiliado'].includes(option) ? { furnished: option === 'Mobiliado' && !selected } : {}),
      }
    })
  }
  /** Só no cadastro de imóvel novo: limpa tudo o que foi digitado e o rascunho deste navegador. Nada salvo é apagado. */
  async function clearNewPropertyForm() {
    if (!await confirmAction({
      title: 'Limpar o cadastro?',
      message: <><p>Você tem certeza que quer apagar tudo o que foi preenchido neste cadastro?</p><p>Isso limpa <strong>somente os campos desta tela</strong> e o rascunho guardado neste navegador, para você começar do zero. Nenhum imóvel já salvo é apagado.</p><p>Fotos, vídeos e links adicionados aqui também saem da tela.</p></>,
      confirmLabel: 'Limpar campos',
    })) return
    clearPropertyEditorDraft(userId, null)
    hadPendingPhotos.current = false
    lastZipCode.current = ''
    setValues(propertyInput(null))
    setImages([]); setPhotos([]); setVideos(''); setLinks([]); setActivePortals([]); setExpandedPortals([])
    setCepLookupStatus(''); setError(''); setSuccess(''); setDraftRestored(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  function moveImage(index: number, direction: number) {
    const target = index + direction
    if (target < 0 || target >= images.length) return
    const reordered = [...images]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    setImages(reordered.map((image, order) => ({ ...image, display_order: order, is_cover: order === 0 })))
  }
  function moveLink(index: number, direction: number) {
    const target = index + direction
    if (target < 0 || target >= links.length) return
    const reordered = [...links]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    setLinks(reordered.map((link, order) => ({ ...link, display_order: order })))
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true); setError(''); setSuccess('')
    try {
      if (values.status === 'PUBLICADO' && images.length === 0 && photos.length === 0) {
        setError('Adicione ao menos uma fotografia antes de publicar o imóvel.')
        setSaving(false)
        return
      }
      const videoUrls = videos.split('\n').map((url) => url.trim()).filter(Boolean)
      for (const url of videoUrls) {
        if (!youtubeEmbed(url)) throw new Error(`O link de vídeo não parece ser válido: ${url}`)
      }
      for (const link of links) {
        if (!link.name.trim() || !link.url.trim()) throw new Error('Preencha o nome e a URL de todos os links externos ou remova os links vazios.')
        const url = new URL(link.url)
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error(`O link "${link.name}" precisa usar HTTP ou HTTPS.`)
        if (link.image_url) {
          const imageUrl = new URL(link.image_url)
          if (!['https:', 'http:'].includes(imageUrl.protocol)) throw new Error(`A imagem do link "${link.name}" precisa usar HTTP ou HTTPS.`)
        }
      }
      const propertyValues = {
        ...values,
        // Marca d'água padrão da RDS em todo imóvel salvo (não há mais configuração por imóvel).
        show_watermark: true,
        watermark_position: defaultWatermarkPosition,
        watermark_transparency: defaultWatermarkTransparency,
        owner_name: values.owner_name?.trim() || null,
        owner_phone: values.owner_phone?.trim() || null,
      }
      await saveProperty(propertyValues, property?.id ?? null, photos, videoUrls, links, images, [], activePortals, property ? undefined : savedPropertyId)
      clearPropertyEditorDraft(userId, property?.id ?? null)
      if (!property) clearPendingPropertyId(userId)
      setSuccess('Imóvel salvo com sucesso.')
      const savedId = property?.id ?? savedPropertyId
      if (!property) void linkPublications(savedId).catch((reason: unknown) => console.warn('Publicações não ligadas ao imóvel:', reason))
      if (publishYouTube && youtubeHasFile) {
        setYoutubePropertySaved(true)
        return
      }
      onSaved()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o imóvel.')
    } finally { setSaving(false) }
  }
  const field = (label: string, key: keyof PropertyInput, type = 'text', required = false, placeholder = '', className = '') => <label className={className ? `admin-field ${className}` : 'admin-field'}>{label}<input type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} required={required} value={String(values[key] ?? '')} placeholder={placeholder} onChange={(event) => type === 'number' ? numeric(key, event.target.value) : text(key, event.target.value)} /></label>
  const optionGroup = (label: string, key: 'infrastructure' | 'service_areas' | 'leisure_areas' | 'intimate_features' | 'closets' | 'floor_types', options: string[]) => <div className="property-option-group"><span className="form-label">{label}</span><div className="property-option-grid">{options.map((option) => <label className={values[key].includes(option) ? 'property-option selected' : 'property-option'} key={option}><input type="checkbox" checked={values[key].includes(option)} onChange={() => togglePropertyOption(key, option)} />{option}</label>)}</div></div>
  return <form className="admin-editor" onSubmit={submit}>
    <div className="admin-page-heading editor-heading"><div><button type="button" className="back-button" disabled={saving || youtubePropertySaved} onClick={onCancel}><ArrowLeft size={15} /> Todos os imóveis</button><h1>{property ? 'Editar imóvel' : 'Cadastrar imóvel'}</h1><p>Preencha os detalhes para manter sua carteira atualizada.</p></div>{!property && <div className="editor-tools" aria-label="Atalhos de cadastro">
      <TextImport context={fillContext} onApply={applyTextImport} />
      {/* Comando de voz só no cadastro de imóvel novo; na edição não aparece, para não sobrescrever dados existentes. */}
      <VoiceFill values={values as unknown as Record<string, unknown>} onApply={(patch) => setValues((current) => ({ ...current, ...patch }))} context={fillContext} />
      <button type="button" className="editor-tool danger" onClick={() => void clearNewPropertyForm()} title="Apaga o que foi digitado neste cadastro"><Trash2 size={15} /><span>Limpar campos</span></button>
    </div>}</div>
    <div className="admin-alert info-alert">{draftRestored ? 'Rascunho recuperado deste navegador. Ele será mantido por até 5 minutos após a última alteração.' : 'As alterações não salvas ficam guardadas neste navegador por até 5 minutos após a última alteração.'}{initialDraft?.hadPendingPhotos && ' As fotos locais selecionadas anteriormente precisam ser adicionadas novamente.'}</div>
    {draftError && <div className="admin-alert error-alert">{draftError}</div>}
    {property?.kenlo && <div className="admin-alert info-alert">Imóvel importado do Kenlo{property.kenlo.property_code ? ` (código ${property.kenlo.property_code})` : ''}. Título, tipo, finalidade, endereço, valores, áreas, cômodos, características, descrição, fotos e vídeos são substituídos pelos dados do Kenlo sempre que o anúncio mudar lá — faça essas alterações no Kenlo. Status, destaque, exclusividade, marca d'água, captador, corretor e portais continuam sendo definidos aqui.{property.kenlo.removed_at ? ' Este anúncio não está mais ativo no Kenlo.' : ''}</div>}
    {error && <div className="admin-alert error-alert">{error}</div>}{success && <div className="admin-alert success-alert">{success}</div>}
    <section className="form-section"><div className="form-section-heading"><span>01</span><div><h2>Identificação</h2><p>Informações básicas do anúncio</p></div></div><div className="admin-form-grid editor-grid-3">
      {field('Título do imóvel', 'title', 'text', true, 'Ex.: Apartamento com vista livre', 'span-2')}
      {field('Código do imóvel', 'code', 'text', false, property ? '' : 'Gerado automaticamente')}
      <label className="admin-field">Tipo de imóvel<select value={values.type} onChange={(event) => text('type', event.target.value)}>{propertyTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
      <label className="admin-field">Finalidade<select value={values.purpose} onChange={(event) => text('purpose', event.target.value)}><option value="VENDA">Venda</option><option value="ALUGUEL">Aluguel</option><option value="AMBOS">Venda e aluguel</option></select></label>
      <label className="admin-field">Status<select value={values.status} onChange={(event) => text('status', event.target.value)}>{statuses.map((status) => <option key={status} value={status}>{statusNames[status]}</option>)}</select></label>
      <label className="admin-field">Captador<select value={values.captor_id ?? ''} onChange={(event) => setValues((current) => ({ ...current, captor_id: event.target.value || null }))}><option value="">Não atribuído</option>{captors.filter((member) => member.active).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      <label className="admin-field">Corretor de atendimento<select value={values.broker_id ?? ''} onChange={(event) => setValues((current) => ({ ...current, broker_id: event.target.value || null }))}><option value="">Não atribuído</option>{brokers.filter((member) => member.active).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
      <label className="check-field check-inline"><input type="checkbox" checked={values.featured} onChange={(event) => setValues((current) => ({ ...current, featured: event.target.checked }))} />Destacar na página inicial</label>
      <label className="check-field exclusive-field"><input type="checkbox" checked={values.exclusive} onChange={(event) => setValues((current) => ({ ...current, exclusive: event.target.checked }))} /><span><strong>Exclusividade</strong><small>Marque quando só a RDS puder anunciar este imóvel. A informação aparece no site e no DF Imóveis. Desmarcado, nada é exibido.</small></span></label>
    </div>{property?.status_history?.length ? <><button type="button" className="button button-outline status-history-button" onClick={() => setHistoryOpen(true)}><Clock size={15} /> Histórico de status <span className="admin-count">{property.status_history.length}</span></button>
      {historyOpen && <AdminModal title="Histórico de status" eyebrow={property.code} onClose={() => setHistoryOpen(false)}><ol className="status-timeline">{property.status_history.map((entry) => <li key={entry.id}><strong>{entry.from_status ? statusNames[entry.from_status] : 'Cadastro'} → {statusNames[entry.to_status]}</strong><span>{new Date(entry.changed_at).toLocaleString('pt-BR')}</span><small>Responsável: {entry.changed_by_name ?? 'Administrador'}</small></li>)}</ol></AdminModal>}</> : null}</section>
    <section className="form-section"><div className="form-section-heading"><span>02</span><div><h2>Localização</h2><p>O endereço público exibe região e cidade</p></div></div><div className="admin-form-grid editor-grid-4">
      <label className="admin-field">CEP<input type="text" inputMode="numeric" autoComplete="postal-code" value={String(values.zip_code ?? '')} placeholder="00000-000" onChange={(event) => text('zip_code', event.target.value)} />{cepLookupStatus && <small role="status">{cepLookupStatus}</small>}</label>{field('Estado', 'state', 'text', true)}{field('Cidade', 'city', 'text', true)}{field('Região / bairro', 'neighborhood', 'text', true)}
      {field('Endereço', 'address', 'text', false, '', 'span-2')}{field('Número', 'number')}{field('Complemento', 'complement')}
    </div></section>
    <section className="form-section"><div className="form-section-heading"><span>03</span><div><h2>Valores</h2><p>Preencha apenas os valores aplicáveis</p></div></div><div className="admin-form-grid editor-grid-5">
      {field('Preço de venda (R$)', 'sale_price', 'number')}{field('Preço de aluguel mensal (R$)', 'rent_price', 'number')}{field('Condomínio mensal (R$)', 'condo_fee', 'number')}{field('IPTU (R$)', 'property_tax', 'number')}
      <label className="admin-field">Frequência do IPTU<select value={values.tax_frequency ?? ''} onChange={(event) => setValues((current) => ({ ...current, tax_frequency: event.target.value || null }))}><option value="">Não informado</option><option value="MENSAL">Mensal</option><option value="ANUAL">Anual</option></select></label>
    </div></section>
    <section className="form-section"><div className="form-section-heading"><span>04</span><div><h2>Características básicas</h2><p>Medidas e comodidades gerais do imóvel</p></div></div><div className="admin-form-grid editor-grid-4">
      {field('Área total (m²)', 'total_area', 'number')}{field('Área privativa (m²)', 'private_area', 'number')}{field('Suítes', 'suites', 'number')}{field('Banheiros', 'bathrooms', 'number')}{field('Vagas', 'parking_spaces', 'number')}{field('Andar', 'floor', 'number')}{field('Ano de construção', 'construction_year', 'number')}
      <div className="check-group check-group-inline">{([['financing', 'Aceita financiamento'], ['trade', 'Aceita permuta']] as const).map(([key, label]) => <label className="check-field" key={key}><input type="checkbox" checked={values[key]} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</div>
      <div className="feature-picker"><span className="form-label">Diferenciais</span><div className="feature-options">{featureOptions.map((feature) => <label key={feature} className={values.features.includes(feature) ? 'feature-option selected' : 'feature-option'}><input type="checkbox" checked={values.features.includes(feature)} onChange={() => toggleFeature(feature)} />{feature}</label>)}</div></div>
      {(values.features.includes('Outros') || values.features.some((feature) => !featureOptions.includes(feature))) && <label className="admin-field">Outros diferenciais<input value={values.features.filter((feature) => !featureOptions.includes(feature)).join(', ')} onChange={(event) => setValues((current) => ({ ...current, features: [...current.features.filter((feature) => featureOptions.includes(feature)), ...event.target.value.split(',').map((feature) => feature.trim()).filter(Boolean)] }))} placeholder="Separe por vírgula" /></label>}
    </div></section>
    <section className="form-section"><div className="form-section-heading"><span>05</span><div><h2>Área íntima</h2><p>Dormitórios e características dos ambientes íntimos</p></div></div><div className="admin-form-grid editor-grid-3">{field('Quantidade de dormitórios', 'bedrooms', 'number', true)}{optionGroup('Características', 'intimate_features', intimateFeatureOptions)}</div></section>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>06</span><div><h2>Dados do proprietário</h2><p>Informações de contato do proprietário</p></div><span className="accordion-count">{values.owner_name?.trim() || values.owner_phone?.trim() ? 'Preenchido' : 'Opcional'}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary><div className="admin-form-grid editor-grid-3">
      <label className="admin-field span-2">Nome do proprietário<input value={values.owner_name ?? ''} onChange={(event) => text('owner_name', event.target.value)} /></label>
      <label className="admin-field">Telefone do proprietário<input type="tel" autoComplete="tel" value={values.owner_phone ?? ''} placeholder="Celular ou telefone fixo" onChange={(event) => text('owner_phone', event.target.value)} /></label>
    </div></details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>07</span><div><h2>Infraestrutura do imóvel</h2><p>Marque todas as características existentes</p></div><span className="accordion-count">{markedLabel(values.infrastructure.length)}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>{optionGroup('Infraestrutura', 'infrastructure', infrastructureOptions)}</details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>08</span><div><h2>Área de serviço</h2><p>Selecione os ambientes e recursos disponíveis</p></div><span className="accordion-count">{markedLabel(values.service_areas.length)}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>{optionGroup('Ambientes', 'service_areas', serviceAreaOptions)}</details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>09</span><div><h2>Lazer e áreas externas</h2><p>Marque todas as opções disponíveis</p></div><span className="accordion-count">{markedLabel(values.leisure_areas.length)}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>{optionGroup('Lazer e áreas externas', 'leisure_areas', leisureAreaOptions)}</details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>10</span><div><h2>Salas e área social</h2><p>Quantidade de salas e acesso à área externa</p></div><span className="accordion-count">{values.living_rooms || values.social_balcony ? 'Preenchido' : 'Opcional'}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary><div className="admin-form-grid editor-grid-3">
      {field('Quantidade de salas', 'living_rooms', 'number')}
      <label className="check-field check-inline span-2"><input type="checkbox" checked={values.social_balcony} onChange={(event) => setValues((current) => ({ ...current, social_balcony: event.target.checked }))} />Sacada ou varanda na área social</label>
    </div></details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>11</span><div><h2>Armários</h2><p>Marque os ambientes que possuem armários</p></div><span className="accordion-count">{markedLabel(values.closets.length)}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>{optionGroup('Ambientes com armários', 'closets', closetOptions)}</details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>12</span><div><h2>Tipos de piso</h2><p>Selecione todos os tipos de piso existentes</p></div><span className="accordion-count">{markedLabel(values.floor_types.length)}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>{optionGroup('Pisos', 'floor_types', floorTypeOptions)}</details>
    <details className="form-section form-section-accordion"><summary className="form-section-heading"><span>13</span><div><h2>Links externos</h2><p>Tour virtual, redes sociais ou outros portais</p></div><span className="accordion-count">{links.length ? `${links.length} ${links.length === 1 ? 'link' : 'links'}` : 'Opcional'}</span><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary><div className="link-editor-list">{links.map((link, index) => <div className="link-editor-row" key={link.id || `new-${index}`}><input placeholder="Nome do link" value={link.name} onChange={(event) => setLinks((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} /><input placeholder="URL https://" value={link.url} onChange={(event) => setLinks((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, url: event.target.value } : item))} /><input placeholder="URL da imagem / logotipo (opcional)" value={link.image_url ?? ''} onChange={(event) => setLinks((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, image_url: event.target.value || null } : item))} /><label className="check-field"><input type="checkbox" checked={link.is_public} onChange={(event) => setLinks((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, is_public: event.target.checked } : item))} />Público</label><button type="button" className="icon-button" onClick={() => moveLink(index, -1)} aria-label="Mover link para cima"><ArrowUp size={14} /></button><button type="button" className="icon-button" onClick={() => moveLink(index, 1)} aria-label="Mover link para baixo"><ArrowDown size={14} /></button><button type="button" className="icon-button danger" onClick={() => setLinks((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Excluir link"><Trash2 size={16} /></button></div>)}<button type="button" className="add-link" onClick={() => setLinks((current) => [...current, { id: '', property_id: property?.id ?? '', name: '', url: '', image_url: null, is_public: true, display_order: current.length }])}><Plus size={16} /> Adicionar link</button></div></details>
    <section className="form-section"><div className="form-section-heading"><span>14</span><div><h2>Descrição</h2><p>Apresente os diferenciais deste imóvel</p></div></div><label className="admin-field">Descrição completa<textarea rows={6} value={values.description} onChange={(event) => text('description', event.target.value)} placeholder="Conte o que torna este imóvel especial..." /></label></section>
    <section className="form-section"><div className="form-section-heading"><span>15</span><div><h2>Fotografias</h2><p>Imagens nítidas ajudam a apresentar melhor o imóvel</p></div></div><label className="upload-zone"><Upload size={23} /><strong>Adicionar fotografias</strong><span>JPG, PNG ou WEBP · até 12 MB por imagem</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setPhotos((current) => [...current, ...Array.from(event.target.files ?? [])])} /></label>
      <div className="photo-download-bar"><button type="button" className="button button-outline" disabled={photoDownload.busy || (!images.length && !photos.length)} onClick={() => void downloadAllPhotos()}><Download size={15} /> {photoDownload.busy ? photoDownload.progress : `Baixar todas as fotos${images.length + photos.length ? ` (${images.length + photos.length})` : ''}`}</button><small>Inclui as fotos novas ainda não salvas, na ordem exibida. Os arquivos são os originais, sem a marca d'água.</small></div>
      {photoDownload.error && <div className="admin-alert error-alert" role="alert">{photoDownload.error}</div>}
      <div className="image-manager">
      {images.map((image, index) => <div className="managed-image" key={image.id}><img src={image.url} alt={`Foto ${index + 1}`} /><span>{index === 0 ? 'Principal' : `Foto ${index + 1}`}</span><div><button type="button" onClick={() => moveImage(index, -1)} aria-label="Mover foto para cima"><ArrowUp size={14} /></button><button type="button" onClick={() => moveImage(index, 1)} aria-label="Mover foto para baixo"><ArrowDown size={14} /></button><button type="button" onClick={() => setImages((current) => current.filter((item) => item.id !== image.id).map((item, order) => ({ ...item, display_order: order, is_cover: order === 0 })))} aria-label="Remover foto"><Trash2 size={14} /></button></div></div>)}
      {photos.map((file, index) => <div className="managed-image" key={`${file.name}-${index}`}><img src={photoPreviewUrls[index]} alt={file.name} /><span>Nova foto</span><button type="button" onClick={() => setPhotos((current) => current.filter((_, fileIndex) => fileIndex !== index))} aria-label="Remover nova foto"><Trash2 size={14} /></button></div>)}
    </div></section>
    <section className="form-section"><div className="form-section-heading"><span>16</span><div><h2>Vídeos e publicação</h2><p>Cole links do YouTube (um por linha) ou publique um vídeo no YouTube após salvar o imóvel.</p></div></div><label className="admin-field">Links de vídeo<textarea rows={3} value={videos} onChange={(event) => setVideos(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." /></label>
      <div className="publish-options" role="group" aria-label="Publicação no YouTube (opcional)">
        <label className={publishYouTube ? 'property-option selected' : 'property-option'}><input type="checkbox" checked={publishYouTube} disabled={youtubePropertySaved} onChange={(event) => { setPublishYouTube(event.target.checked); if (event.target.checked) setYoutubeMounted(true) }} />Publicar no YouTube</label>
      </div>
      {/* Montados na 1ª vez que marca e só escondidos ao desmarcar: um envio em andamento não é interrompido. */}
      {youtubeMounted && <div hidden={!publishYouTube}><YouTubeUpload
        defaultTitle={youtube.title}
        description={youtube.description}
        propertySaved={youtubePropertySaved}
        onUploaded={async (url, channelId) => {
          const allUrls = [...new Set([...videos.split('\n').map((item) => item.trim()).filter(Boolean), ...youtubeSent.current.map((video) => video.url), url])]
          await savePropertyVideos(savedPropertyId, allUrls)
          setVideos(allUrls.join('\n'))
          youtubeSent.current.push({ url, channelId })
          void recordYouTubePublications(savedPropertyId, [{ url, channelId }]).catch((reason: unknown) => console.warn('Histórico do YouTube não registrado:', reason))
        }}
        onComplete={() => {
          onSaved()
        }}
        onFileSelected={setYoutubeHasFile}
      /></div>}
      {property && <PublicationHistory propertyId={property.id} />}
    </section>
    <section className="form-section"><div className="form-section-heading"><span>17</span><div><h2>Portais imobiliários</h2><p>Ative cada portal separadamente e confira o que ele exige</p></div></div>
      <p className="integration-notice">Cada portal tem o próprio arquivo XML, atualizado automaticamente. Entram apenas imóveis salvos, com status Publicado e com os dados exigidos pelo portal.</p>
      <div className="portal-cards">
        <PortalCard portal="olx" name="Grupo OLX" badge="OLX" description="Publica no ZAP Imóveis, Viva Real e OLX pelo Canal Pro." active={activePortals.includes('olx')} expanded={expandedPortals.includes('olx')} missing={olxMissing} published={values.status === 'PUBLICADO'} onToggleActive={togglePortal} onToggleExpanded={togglePortalExpanded}>
          <PortalField label="Tipo do imóvel no portal" required={false} hint="Já vem preenchido a partir do tipo do imóvel. Altere só se não estiver correto. Este mesmo tipo é usado no Wimóveis."><select value={values.olx_property_type ?? ''} onChange={(event) => setValues((current) => ({ ...current, olx_property_type: event.target.value || null }))}><option value="">Automático: {vrsyncPropertyTypes.find(([value]) => value === suggestedVrsyncType(values))?.[1]}</option>{vrsyncPropertyTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></PortalField>
        </PortalCard>
        <PortalCard portal="dfimoveis" name="DF Imóveis" badge="DF" description="Publica no portal DF Imóveis." active={activePortals.includes('dfimoveis')} expanded={expandedPortals.includes('dfimoveis')} missing={dfMissing} published={values.status === 'PUBLICADO'} onToggleActive={togglePortal} onToggleExpanded={togglePortalExpanded}>
          <PortalField label="Tipo no DF Imóveis" required><select value={values.dfimoveis_type ?? ''} onChange={(event) => setValues((current) => ({ ...current, dfimoveis_type: event.target.value || null, dfimoveis_subtype: null }))}><option value="">Selecione o tipo</option>{dfImoveisTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></PortalField>
          <PortalField label="Subtipo no DF Imóveis" required hint={values.dfimoveis_type ? undefined : 'Escolha o tipo primeiro.'}><select disabled={!values.dfimoveis_type} value={values.dfimoveis_subtype ?? ''} onChange={(event) => setValues((current) => ({ ...current, dfimoveis_subtype: event.target.value || null }))}><option value="">Selecione o subtipo</option>{(dfImoveisSubtypes[values.dfimoveis_type ?? ''] ?? []).map((subtype) => <option key={subtype} value={subtype}>{subtype}</option>)}</select></PortalField>
        </PortalCard>
        <PortalCard portal="wimoveis" name="Wimóveis" badge="W" description="Publica no Wimóveis (Grupo QuintoAndar)." active={activePortals.includes('wimoveis')} expanded={expandedPortals.includes('wimoveis')} missing={wimoveisMissing} published={values.status === 'PUBLICADO'} onToggleActive={togglePortal} onToggleExpanded={togglePortalExpanded}>
          <PortalField label="Tipo do imóvel no portal" required={false} hint="Campo compartilhado com o Grupo OLX: alterar aqui altera nos dois."><select value={values.olx_property_type ?? ''} onChange={(event) => setValues((current) => ({ ...current, olx_property_type: event.target.value || null }))}><option value="">Automático: {vrsyncPropertyTypes.find(([value]) => value === suggestedVrsyncType(values))?.[1]}</option>{vrsyncPropertyTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></PortalField>
        </PortalCard>
      </div>
    </section>
    <p className="editor-watermark-note">A logo da RDS é aplicada automaticamente em todas as fotos (canto inferior direito, 30% de opacidade), no site e nos portais.</p>
    <div className="editor-bottom"><button type="button" className="button button-outline" disabled={youtubePropertySaved || saving} onClick={onCancel}>Cancelar</button><button className="button button-dark" disabled={saving || youtubePropertySaved}>{saving ? 'Salvando...' : youtubePropertySaved ? 'Imóvel salvo' : 'Salvar imóvel'}</button></div>
    {saving && createPortal(<div className="saving-overlay" role="status" aria-live="assertive" aria-busy="true"><div className="saving-dialog"><span className="saving-spinner" aria-hidden="true" /><strong>Salvando imóvel...</strong><p>{photos.length ? `Enviando os dados e ${photos.length} ${photos.length === 1 ? 'foto nova' : 'fotos novas'}. Isso pode levar alguns instantes.` : 'Enviando os dados para o servidor.'}</p><small>Não feche nem atualize esta página.</small></div></div>, document.body)}
  </form>
}

// Dois níveis de administrador. 'admin' = geral (tudo). 'consultor' = só consulta, nestas telas:
// a interface esconde o resto e o banco (RLS) e as Edge Functions recusam qualquer alteração dele.
type AdminRole = 'admin' | 'consultor'
// Carregada só quando a tela é aberta.
const IntelligenceHub = lazy(() => import('./components/IntelligenceHub'))
const CONSULTOR_VIEWS = ['properties', 'emails', 'whatsapp', 'portals', 'reports', 'intelligence', 'youtube', 'instagram']
const LIST_STATE_KEY = 'rds:consulta-lista'

/** Filtros e página da listagem guardados ao abrir o detalhe (modo consulta); lidos uma vez, na volta. */
function takeListState(): { filter?: Record<string, string>; page?: number; reportFilters?: Record<string, string>; reportPage?: number } | null {
  try {
    const raw = sessionStorage.getItem(LIST_STATE_KEY)
    sessionStorage.removeItem(LIST_STATE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null)
  const authUserId = useRef<string | null>(null)
  const [authorized, setAuthorized] = useState(false)
  const [role, setRole] = useState<AdminRole | null>(null)
  const readOnly = role === 'consultor'
  const restoredList = useRef(takeListState())
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [properties, setProperties] = useState<Property[]>([])
  const [team, setTeam] = useState<Captor[]>([])
  const [captors, setCaptors] = useState<Captor[]>([])
  const [brokers, setBrokers] = useState<Captor[]>([])
  const [loadingData, setLoadingData] = useState(false)
  const [dataError, setDataError] = useState('')
  const [filter, setFilter] = useState({ ...emptyPropertySearch, status: '', type: '', captor: '', ...restoredList.current?.filter })
  const [memberKind, setMemberKind] = useState<'captor' | 'broker'>('captor')
  const [memberName, setMemberName] = useState('')
  const [memberPhone, setMemberPhone] = useState('')
  const [memberWhatsapp, setMemberWhatsapp] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberEditingId, setMemberEditingId] = useState<string | null>(null)
  const [memberPhoto, setMemberPhoto] = useState<File | null>(null)
  const [memberPhotoPreview, setMemberPhotoPreview] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [reportFilters, setReportFilters] = useState({ status: '', type: '', purpose: '', captor: '', region: '', from: '', to: '', ...restoredList.current?.reportFilters })
  const [emailFilterDraft, setEmailFilterDraft] = useState<{ regions: string[]; from: string; to: string }>({ regions: [], from: '', to: '' })
  const [emailFilters, setEmailFilters] = useState<{ regions: string[]; from: string; to: string }>({ regions: [], from: '', to: '' })
  const [whatsappFilterDraft, setWhatsappFilterDraft] = useState<{ regions: string[]; from: string; to: string; propertyId: string }>({ regions: [], from: '', to: '', propertyId: '' })
  const [whatsappFilters, setWhatsappFilters] = useState<{ regions: string[]; from: string; to: string; propertyId: string }>({ regions: [], from: '', to: '', propertyId: '' })
  const [emailInteractions, setEmailInteractions] = useState<PropertyInteraction[]>([])
  const [whatsappInteractions, setWhatsappInteractions] = useState<PropertyInteraction[]>([])
  const [emailInteractionsLoading, setEmailInteractionsLoading] = useState(false)
  const [whatsappInteractionsLoading, setWhatsappInteractionsLoading] = useState(false)
  const [emailInteractionsError, setEmailInteractionsError] = useState('')
  const [whatsappInteractionsError, setWhatsappInteractionsError] = useState('')
  const [emailRefreshKey, setEmailRefreshKey] = useState(0)
  const [whatsappRefreshKey, setWhatsappRefreshKey] = useState(0)
  const [settings, setSettings] = useState({ company_name: 'RDS Imóveis', whatsapp: '', contact_email: '', instagram_url: '' })
  const [settingsError, setSettingsError] = useState('')
  const [settingsSuccess, setSettingsSuccess] = useState('')
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoSaving, setLogoSaving] = useState(false)
  const [logoError, setLogoError] = useState('')
  const [logoSuccess, setLogoSuccess] = useState('')
  const [dfImoveisCustomerCode, setDfImoveisCustomerCode] = useState('')
  const [dfImoveisConfigLoading, setDfImoveisConfigLoading] = useState(false)
  const [dfImoveisConfigSaving, setDfImoveisConfigSaving] = useState(false)
  const [dfImoveisConfigError, setDfImoveisConfigError] = useState('')
  const [dfImoveisConfigSuccess, setDfImoveisConfigSuccess] = useState('')
  const [olxCopyMessage, setOlxCopyMessage] = useState('')
  const [olxContactEmail, setOlxContactEmail] = useState('')
  const [olxEmailSaving, setOlxEmailSaving] = useState(false)
  const [olxEmailError, setOlxEmailError] = useState('')
  // KENLO-OFF const [kenloStatus, setKenloStatus] = useState<KenloSyncStatus | null>(null)
  // KENLO-OFF const [kenloSyncing, setKenloSyncing] = useState(false)
  // KENLO-OFF const [kenloError, setKenloError] = useState('')
  // KENLO-OFF const [kenloSuccess, setKenloSuccess] = useState('')
  // KENLO-OFF const [imageCopyProgress, setImageCopyProgress] = useState<string | null>(null)
  const [memberError, setMemberError] = useState('')
  const [memberSuccess, setMemberSuccess] = useState('')
  const [reportPropertyPage, setReportPropertyPage] = useState(restoredList.current?.reportPage ?? 1)
  const [reportEmailPage, setReportEmailPage] = useState(1)
  const [reportWhatsAppPage, setReportWhatsAppPage] = useState(1)
  const [propertyListPage, setPropertyListPage] = useState(restoredList.current?.page ?? 1)
  useEffect(() => {
    if (!memberPhoto) { setMemberPhotoPreview(''); return }
    const previewUrl = URL.createObjectURL(memberPhoto)
    setMemberPhotoPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [memberPhoto])
  const lastReportFilters = useRef(reportFilters)
  useEffect(() => { if (lastReportFilters.current === reportFilters) return; lastReportFilters.current = reportFilters; setReportPropertyPage(1) }, [reportFilters])
  useEffect(() => { setReportEmailPage(1) }, [reportFilters, emailFilters])
  useEffect(() => { setReportWhatsAppPage(1) }, [reportFilters, whatsappFilters])
  const lastFilter = useRef(filter)
  useEffect(() => { if (lastFilter.current === filter) return; lastFilter.current = filter; setPropertyListPage(1) }, [filter])
  // A antiga aba "Publicações" foi removida: links salvos para ela abrem a Visão geral.
  const requestedView = searchParams.get('view') === 'publications' ? 'overview' : searchParams.get('view') ?? 'overview'
  // Consultor: qualquer tela fora da lista (inclusive por URL direta) vira "Todos os imóveis".
  const view = readOnly && !CONSULTOR_VIEWS.includes(requestedView) ? 'properties' : requestedView
  const [editorOpened, setEditorOpened] = useState(() => searchParams.get('view') === 'editor')
  const [editorPropertyId, setEditorPropertyId] = useState<string | null>(() => searchParams.get('id'))
  useEffect(() => {
    if (!supabase) { setAuthLoading(false); return }
    let active = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthError(error.message)
      if (active) {
        const nextUser = data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null
        authUserId.current = nextUser?.id ?? null
        setUser(nextUser)
        setAuthLoading(Boolean(nextUser))
      }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      const nextUser = session?.user ? { id: session.user.id, email: session.user.email } : null
      const nextUserId = nextUser?.id ?? null
      if (event === 'SIGNED_OUT' || nextUserId !== authUserId.current) {
        authUserId.current = nextUserId
        setUser(nextUser)
        setAuthorized(false)
        setAuthLoading(Boolean(nextUser))
        if (nextUser) setAuthError('')
        return
      }
      if (event === 'USER_UPDATED' && nextUser) setUser(nextUser)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!user || !supabase) { setAuthorized(false); setAuthLoading(false); return }
    let active = true
    setAuthLoading(true)
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle().then(async ({ data, error }) => {
      if (!active) return
      if (error) { setAuthError(error.message); setAuthorized(false); setAuthLoading(false); return }
      if (data?.role === 'admin' || data?.role === 'consultor') { setRole(data.role); setAuthorized(true); setAuthLoading(false); return }
      await supabase?.auth.signOut()
      setAuthError('Esta conta não possui acesso administrativo.')
      setAuthLoading(false)
    })
    return () => { active = false }
  }, [user?.id])

  async function refreshData() {
    if (!authorized) return
    setLoadingData(true); setDataError('')
    try {
      const [allProperties, allTeam] = await Promise.all([getAdminProperties(), getTeam()])
      setProperties(allProperties); setTeam(allTeam)
      const currentSettings = await getSiteSettings()
      setSettings({ company_name: currentSettings.company_name, whatsapp: currentSettings.whatsapp, contact_email: currentSettings.contact_email, instagram_url: currentSettings.instagram_url })
      setLogoUrl(currentSettings.logo_url ?? null)
      if (supabase) {
        const [captorResult, brokerResult] = await Promise.all([
          supabase.from('captors').select('*').order('name'),
          supabase.from('brokers').select('*').order('name'),
        ])
        if (captorResult.error) throw captorResult.error
        if (brokerResult.error) throw brokerResult.error
        setCaptors(captorResult.data ?? [])
        setBrokers(brokerResult.data ?? [])
      }
    } catch (reason) { setDataError(reason instanceof Error ? reason.message : 'Não foi possível carregar os dados.') }
    finally { setLoadingData(false) }
  }
  useEffect(() => { void refreshData() }, [authorized])
  useEffect(() => {
    if (view !== 'settings' || !authorized) return
    let active = true
    setDfImoveisConfigLoading(true)
    setDfImoveisConfigError('')
    getDfImoveisCustomerCode()
      .then((customerCode) => { if (active) setDfImoveisCustomerCode(customerCode) })
      .catch((reason) => {
        if (active) setDfImoveisConfigError(reason instanceof Error ? reason.message : 'Não foi possível carregar a configuração do DF Imóveis.')
      })
      .finally(() => { if (active) setDfImoveisConfigLoading(false) })
    return () => { active = false }
  }, [authorized, view])
  useEffect(() => {
    if (view !== 'settings' || !authorized) return
    let active = true
    getOlxContactEmail()
      .then((email) => { if (active) setOlxContactEmail(email) })
      .catch((reason) => { if (active) setOlxEmailError(reason instanceof Error ? reason.message : 'Não foi possível carregar o e-mail dos anúncios.') })
    return () => { active = false }
  }, [authorized, view])
  // KENLO-OFF — Importação Kenlo DESATIVADA (11/12/2026, a pedido): código guardado para uso futuro. Para reativar, descomente os trechos marcados com KENLO-OFF.
  // KENLO-OFF useEffect(() => {
  // KENLO-OFF if (view !== 'settings' || !authorized) return
  // KENLO-OFF let active = true
  // KENLO-OFF getKenloSyncStatus()
  // KENLO-OFF .then((status) => { if (active) setKenloStatus(status) })
  // KENLO-OFF .catch((reason) => { if (active) setKenloError(reason instanceof Error ? reason.message : 'Não foi possível carregar a situação da integração com o Kenlo.') })
  // KENLO-OFF return () => { active = false }
  // KENLO-OFF }, [authorized, view])
  useEffect(() => {
    if (view !== 'emails' || !authorized) return
    let active = true
    setEmailInteractionsLoading(true)
    setEmailInteractionsError('')
    getPropertyInteractions(
      interactionDateBoundary(emailFilters.from),
      interactionDateBoundary(emailFilters.to, true),
      'email_sent',
    ).then((items) => {
      if (active) setEmailInteractions(items)
    }).catch((reason) => {
      if (active) setEmailInteractionsError(reason instanceof Error ? reason.message : 'Não foi possível carregar os e-mails.')
    }).finally(() => {
      if (active) setEmailInteractionsLoading(false)
    })
    return () => { active = false }
  }, [authorized, emailFilters.from, emailFilters.to, emailRefreshKey, view])

  useEffect(() => {
    if (view !== 'whatsapp' || !authorized) return
    let active = true
    setWhatsappInteractionsLoading(true)
    setWhatsappInteractionsError('')
    getPropertyInteractions(
      interactionDateBoundary(whatsappFilters.from),
      interactionDateBoundary(whatsappFilters.to, true),
      'whatsapp_click',
    ).then((items) => {
      if (active) setWhatsappInteractions(items)
    }).catch((reason) => {
      if (active) setWhatsappInteractionsError(reason instanceof Error ? reason.message : 'Não foi possível carregar os cliques do WhatsApp.')
    }).finally(() => {
      if (active) setWhatsappInteractionsLoading(false)
    })
    return () => { active = false }
  }, [authorized, whatsappFilters.from, whatsappFilters.to, whatsappRefreshKey, view])

  async function login(event: React.FormEvent) {
    event.preventDefault()
    if (!supabase) { setAuthError('Configure as variáveis do Supabase no arquivo .env.local para ativar o painel administrativo.'); return }
    setLoginLoading(true); setAuthError('')
    const email = identifier.includes('@') ? identifier : `${identifier}@rds.local`
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setAuthError('Não foi possível entrar. Verifique suas credenciais e tente novamente.')
    setLoginLoading(false)
  }
  async function logout() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) setAuthError(error.message)
    if (user) clearUserPropertyEditorDrafts(user.id)
    setAuthorized(false)
  }
  function changeView(next: string, id?: string) {
    if (readOnly && !CONSULTOR_VIEWS.includes(next)) next = 'properties'
    if (next === 'editor') {
      setEditorOpened(true)
      setEditorPropertyId(id ?? null)
    }
    const params = new URLSearchParams()
    params.set('view', next)
    if (id) params.set('id', id)
    setSearchParams(params)
  }
  /** Consultor: abre o detalhe do imóvel (mesma página do site) em modo consulta, guardando filtros e página. */
  function viewProperty(property: Property) {
    try { sessionStorage.setItem(LIST_STATE_KEY, JSON.stringify({ filter, page: propertyListPage, reportFilters, reportPage: reportPropertyPage })) } catch { /* sem armazenamento: volta sem filtros */ }
    navigate(`/imoveis/${property.id}`, { state: { fromAdmin: `/admin?view=${view}` } })
  }
  function closeEditor() {
    setEditorOpened(false)
    changeView('properties')
  }
  function cancelEditor() {
    if (user) clearPropertyEditorDraft(user.id, editorPropertyId)
    closeEditor()
  }
  async function changeStatus(property: Property, status: PropertyStatus) {
    if (!await confirmAction({ title: 'Alterar status?', message: <>Você tem certeza que quer alterar o status de <strong>{property.code}</strong> para <strong>“{statusNames[status]}”</strong>?</>, confirmLabel: 'Alterar status', tone: 'default' })) return
    try { await updatePropertyStatus(property.id, status); await refreshData() }
    catch (reason) { setDataError(reason instanceof Error ? reason.message : 'Não foi possível atualizar o status.') }
  }
  async function removeProperty(property: Property) {
    if (!await confirmAction({ title: 'Excluir imóvel?', message: <><p>Você tem certeza que quer excluir este imóvel?</p><p><strong>{property.code}</strong> · {property.title}</p><p>Essa ação não pode ser desfeita.</p></>, confirmLabel: 'Excluir imóvel' })) return
    try { await deleteProperty(property.id); await refreshData() }
    catch (reason) { setDataError(reason instanceof Error ? reason.message : 'Não foi possível excluir o imóvel.') }
  }
  async function addMember(event: React.FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setMemberError(''); setMemberSuccess('')
    try {
      const payload = { name: memberName.trim(), phone: memberPhone || null, whatsapp: memberWhatsapp || null, email: memberEmail || null }
      const originalMember = memberEditingId ? team.find((member) => member.id === memberEditingId) : null
      const sourceKind = originalMember ? (originalMember.name.includes('· corretor') ? 'broker' : 'captor') : undefined
      await saveTeamMember(memberKind, payload, memberEditingId ?? undefined, memberPhoto ?? undefined, sourceKind)
      setMemberName(''); setMemberPhone(''); setMemberWhatsapp(''); setMemberEmail(''); setMemberPhoto(null); setMemberEditingId(null)
      setMemberSuccess(memberEditingId ? 'Informações do integrante atualizadas.' : 'Integrante cadastrado.')
      await refreshData()
    } catch (reason) { setMemberError(reason instanceof Error ? reason.message : 'Não foi possível cadastrar o integrante.') }
  }
  function editMember(member: Captor) {
    setMemberEditingId(member.id)
    setMemberKind(member.name.includes('· corretor') ? 'broker' : 'captor')
    setMemberName(member.name.replace(' · corretor', ''))
    setMemberPhone(member.phone ?? '')
    setMemberWhatsapp(member.whatsapp ?? '')
    setMemberEmail(member.email ?? '')
    setMemberPhoto(null)
    setMemberError('')
    setMemberSuccess('')
    // No celular o formulário fica abaixo da lista: leva até ele, senão parece que nada aconteceu.
    if (window.matchMedia('(max-width: 760px)').matches) document.querySelector('.add-member-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  function cancelMemberEdit() {
    setMemberEditingId(null)
    setMemberName(''); setMemberPhone(''); setMemberWhatsapp(''); setMemberEmail(''); setMemberPhoto(null)
    setMemberError(''); setMemberSuccess('')
  }
  function chooseMemberPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const photo = event.target.files?.[0] ?? null
    if (!photo) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
      setMemberError('A foto deve estar no formato JPG, PNG ou WEBP.')
      event.target.value = ''
      return
    }
    if (photo.size > 12 * 1024 * 1024) {
      setMemberError('A foto deve ter no máximo 12 MB.')
      event.target.value = ''
      return
    }
    setMemberError('')
    setMemberPhoto(photo)
  }
  async function toggleMember(member: Captor) {
    const isBroker = member.name.includes('· corretor')
    try {
      await updateTeamMember(isBroker ? 'broker' : 'captor', member.id, !member.active)
      await refreshData()
    } catch (reason) { setDataError(reason instanceof Error ? reason.message : 'Não foi possível atualizar o integrante.') }
  }
  async function removeMember(member: Captor) {
    const isBroker = member.name.includes('· corretor')
    const associatedCount = properties.filter((property) => isBroker ? property.broker_id === member.id : property.captor_id === member.id).length
    const displayName = member.name.replace(' · corretor', '')
    if (!await confirmAction({ title: 'Excluir integrante?', message: <><p>Você tem certeza que quer excluir <strong>{displayName}</strong>?</p>{associatedCount > 0 && <p>{associatedCount} {associatedCount === 1 ? 'imóvel deixará' : 'imóveis deixarão'} de ter este integrante atribuído. Os imóveis não serão excluídos.</p>}<p>Essa ação não pode ser desfeita.</p></>, confirmLabel: 'Excluir integrante' })) return
    try {
      await deleteTeamMember(isBroker ? 'broker' : 'captor', member.id)
      if (selectedMemberId === member.id) setSelectedMemberId('')
      if (memberEditingId === member.id) cancelMemberEdit()
      setMemberSuccess('Integrante excluído.')
      setMemberError('')
      await refreshData()
    } catch (reason) { setDataError(reason instanceof Error ? reason.message : 'Não foi possível excluir o integrante.') }
  }
  function selectMember(member: Captor) {
    setSelectedMemberId(member.id)
  }
  async function submitSettings(event: React.FormEvent) {
    event.preventDefault(); setSettingsError(''); setSettingsSuccess('')
    try {
      if (settings.instagram_url) {
        const url = new URL(settings.instagram_url)
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error('O Instagram precisa ser um endereço HTTP ou HTTPS válido.')
      }
      await saveSiteSettings(settings)
      setSettingsSuccess('Configurações salvas. Os canais públicos já estão atualizados.')
    } catch (reason) { setSettingsError(reason instanceof Error ? reason.message : 'Não foi possível salvar as configurações.') }
  }
  // Apagar registros de imóveis excluídos: só o administrador geral (o banco também recusa o consultor).
  const canCleanInteractions = !readOnly && !loadingData && properties.length > 0
  const isDeletedProperty = (interaction: PropertyInteraction) => !interaction.property_id || !propertyById.has(interaction.property_id)
  async function removeInteractions(items: PropertyInteraction[], kind: 'email' | 'whatsapp', scope: 'all' | 'one') {
    if (!items.length) return
    const what = kind === 'email' ? 'e-mails' : 'cliques no WhatsApp'
    const confirmed = scope === 'all'
      ? await confirmAction({ title: `Apagar registros de ${what}?`, message: <><p>Você tem certeza que quer apagar os registros de {what} de <strong>todos os imóveis excluídos</strong>?</p><p>{items.length} {items.length === 1 ? 'registro será apagado' : 'registros serão apagados'}. Essa ação não pode ser desfeita.</p></>, confirmLabel: 'Apagar todos' })
      : await confirmAction({ title: kind === 'email' ? 'Apagar registro de e-mail?' : 'Apagar registro de clique?', message: <><p>Você tem certeza que quer apagar este registro {kind === 'email' ? 'de e-mail' : 'de clique no WhatsApp'}?</p><p><strong>{items[0].property_code}</strong> · {items[0].property_title} <em>(imóvel excluído do site)</em></p><p>Essa ação não pode ser desfeita.</p></>, confirmLabel: 'Apagar registro' })
    if (!confirmed) return
    const setError = kind === 'email' ? setEmailInteractionsError : setWhatsappInteractionsError
    setError('')
    try {
      const deleted = new Set(await deleteOrphanInteractions(items.map((item) => item.id)))
      const keep = (list: PropertyInteraction[]) => list.filter((item) => !deleted.has(item.id))
      if (kind === 'email') setEmailInteractions(keep)
      else setWhatsappInteractions(keep)
      if (deleted.size < items.length) setError('Alguns registros não foram apagados porque o imóvel ainda existe no site.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível apagar os registros.') }
  }
  async function changeLogo(file: File | undefined) {
    if (!file) return
    setLogoError(''); setLogoSuccess(''); setLogoSaving(true)
    try {
      const url = await uploadSiteLogo(file, logoUrl)
      setLogoUrl(url); setSiteLogo(url)
      setLogoSuccess('Logo atualizada. Ela já aparece no site e no painel.')
    } catch (reason) { setLogoError(reason instanceof Error ? reason.message : 'Não foi possível enviar a logo.') } finally { setLogoSaving(false) }
  }
  async function restoreDefaultLogo() {
    if (!await confirmAction({ title: 'Voltar para a logo padrão?', message: 'A logo enviada será apagada e o site volta a usar a logo padrão da RDS.', confirmLabel: 'Usar logo padrão' })) return
    setLogoError(''); setLogoSuccess(''); setLogoSaving(true)
    try {
      await saveSiteLogo(null, logoUrl)
      setLogoUrl(null); setSiteLogo(null)
      setLogoSuccess('Logo padrão restaurada.')
    } catch (reason) { setLogoError(reason instanceof Error ? reason.message : 'Não foi possível restaurar a logo.') } finally { setLogoSaving(false) }
  }
  async function submitDfImoveisSettings(event: React.FormEvent) {
    event.preventDefault()
    setDfImoveisConfigError('')
    setDfImoveisConfigSuccess('')
    setDfImoveisConfigSaving(true)
    try {
      await saveDfImoveisCustomerCode(dfImoveisCustomerCode)
      setDfImoveisConfigSuccess('Código do cliente salvo. O feed XML já usará esse valor.')
    } catch (reason) {
      setDfImoveisConfigError(reason instanceof Error ? reason.message : 'Não foi possível salvar a configuração do DF Imóveis.')
    } finally {
      setDfImoveisConfigSaving(false)
    }
  }
  /* KENLO-OFF — Importação Kenlo DESATIVADA (11/12/2026, a pedido): código guardado para uso futuro. Para reativar, descomente os trechos marcados com KENLO-OFF.
  async function syncKenlo() {
    setKenloError('')
    setKenloSuccess('')
    setKenloSyncing(true)
    try {
      const result = await runKenloSync()
      const parts = [
        `${result.listingsFound} anúncios no Kenlo`,
        `${result.created} novos`,
        `${result.updated} atualizados`,
        result.paused ? `${result.paused} pausados por saírem do Kenlo` : '',
        result.republished ? `${result.republished} republicados` : '',
        result.skipped ? `${result.skipped} ignorados por terem sido excluídos no painel` : '',
      ].filter(Boolean)
      setKenloSuccess(`Sincronização concluída: ${parts.join(' · ')}.`)
      // Fotos novas do Kenlo já vão para o Storage do site.
      await copyImagesToSite(`Sincronização concluída: ${parts.join(' · ')}.`)
    } catch (reason) {
      setKenloError(reason instanceof Error ? reason.message : 'Não foi possível sincronizar com o Kenlo.')
    } finally {
      setKenloSyncing(false)
      getKenloSyncStatus().then(setKenloStatus).catch(() => undefined)
    }
  }
  async function copyImagesToSite(prefix = '') {
    setKenloError('')
    setImageCopyProgress('Copiando fotos para o site...')
    try {
      const result = await copyExternalImages((progress) => setImageCopyProgress(`Copiando fotos para o site: ${progress.copied} copiadas${progress.remaining ? `, faltam ${progress.remaining}` : ''}...`))
      const summary = result.copied || result.failed
        ? `Fotos: ${result.copied} copiadas para o site${result.failed ? `, ${result.failed} não puderam ser copiadas (veja os logs de kenlo-images-copy)` : ''}.`
        : 'Todas as fotos já estão guardadas no site.'
      setKenloSuccess([prefix, summary].filter(Boolean).join(' '))
      await refreshData()
    } catch (reason) {
      setKenloError(reason instanceof Error ? reason.message : 'Não foi possível copiar as fotos.')
    } finally {
      setImageCopyProgress(null)
      getKenloSyncStatus().then(setKenloStatus).catch(() => undefined)
    }
  }
  */
  async function submitOlxEmail(event: React.FormEvent) {
    event.preventDefault()
    setOlxEmailError('')
    setOlxCopyMessage('')
    setOlxEmailSaving(true)
    try {
      await saveOlxContactEmail(olxContactEmail)
      setOlxCopyMessage('E-mail dos anúncios salvo. O feed já usará esse endereço.')
    } catch (reason) {
      setOlxEmailError(reason instanceof Error ? reason.message : 'Não foi possível salvar o e-mail dos anúncios.')
    } finally {
      setOlxEmailSaving(false)
    }
  }
  async function copyOlxFeedUrl() {
    try {
      await navigator.clipboard.writeText(olxFeedUrl)
      setOlxCopyMessage('URL do feed copiada.')
    } catch {
      setOlxCopyMessage('Não foi possível copiar. Selecione a URL e copie manualmente.')
    }
  }
  async function copyDfImoveisFeedUrl() {
    try {
      await navigator.clipboard.writeText(dfFeedUrl)
      setDfImoveisConfigError('')
      setDfImoveisConfigSuccess('URL do feed copiada.')
    } catch (reason) {
      setDfImoveisConfigError(reason instanceof Error ? `Não foi possível copiar a URL: ${reason.message}` : 'Não foi possível copiar a URL do feed.')
    }
  }

  if (authLoading) return <div className="admin-loading"><Loading message="Verificando sessão" /></div>
  if (!user || !authorized) return <main className="login-page"><Link to="/" className="login-back"><ArrowLeft size={15} /> Voltar ao site</Link><div className="login-card"><Link className="brand login-brand" to="/" aria-label="RDS Imóveis, início"><SiteLogo /></Link><span className="eyebrow gold">ESPAÇO DA EQUIPE</span><h1>Acesse sua<br /><em>área de gestão.</em></h1><p>Entre para gerenciar seus imóveis e acompanhar a carteira.</p>{!isSupabaseConfigured && <div className="admin-alert info-alert">O site público está em modo de demonstração. Configure o Supabase para habilitar o acesso administrativo e a persistência.</div>}{authError && <div className="admin-alert error-alert">{authError}</div>}<form onSubmit={login}><label className="admin-field">Usuário ou e-mail<input value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" required placeholder="admin" /></label><label className="admin-field">Senha<span className="password-wrap"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required placeholder="Sua senha" />{password && <button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button>}</span></label><button className="button button-dark full-button" disabled={loginLoading}><KeyRound size={16} />{loginLoading ? 'Verificando...' : 'Entrar na plataforma'}</button></form><span className="login-security"><KeyRound size={13} /> Acesso protegido e reservado à equipe RDS</span></div></main>

  const propertyRegions = regionOptions(properties)
  const filterActive = hasPropertySearch(filter) || Boolean(filter.status || filter.type || filter.captor)
  const filtered = properties.filter((property) => {
    return matchesPropertySearch(property, filter) && (!filter.status || property.status === filter.status) && (!filter.type || property.type === filter.type) && (!filter.captor || property.captor_id === filter.captor)
  })
  const propertyListPageCount = Math.max(1, Math.ceil(filtered.length / 5))
  const currentPropertyListPage = Math.min(propertyListPage, propertyListPageCount)
  const paginatedFilteredProperties = filtered.slice((currentPropertyListPage - 1) * 5, currentPropertyListPage * 5)
  const selectedProperty = properties.find((property) => property.id === editorPropertyId) ?? null
  const selectedMember = team.find((member) => member.id === selectedMemberId) ?? null
  const dfSelectedProperties = properties.filter((property) => property.integrations?.some((integration) => integration.portal === 'dfimoveis' && integration.ativo))
  const dfPublishedProperties = dfSelectedProperties.filter((property) => property.status === 'PUBLICADO')
  const dfReadyProperties = dfPublishedProperties.filter((property) => dfImoveisMissingFields(property).length === 0)
  const dfPendingProperties = dfPublishedProperties
    .map((property) => ({ property, missing: dfImoveisMissingFields(property) }))
    .filter(({ missing }) => missing.length > 0)
  const dfFeedUrl = `${window.location.origin}/integracoes/dfimoveis.xml`
  const olxSelectedProperties = properties.filter((property) => property.integrations?.some((integration) => integration.portal === 'olx' && integration.ativo))
  const olxPublishedProperties = olxSelectedProperties.filter((property) => property.status === 'PUBLICADO')
  const olxPendingProperties = olxPublishedProperties
    .map((property) => ({ property, missing: vrsyncMissingFields(property) }))
    .filter(({ missing }) => missing.length > 0)
  const olxFeedUrl = `${window.location.origin}/integracoes/olx.xml`
  const wimoveisPublishedProperties = properties.filter((property) => property.status === 'PUBLICADO' && property.integrations?.some((integration) => integration.portal === 'wimoveis' && integration.ativo))
  const wimoveisPendingProperties = wimoveisPublishedProperties
    .map((property) => ({ property, missing: wimoveisMissingFields(property) }))
    .filter(({ missing }) => missing.length > 0)
  const wimoveisFeedUrl = `${window.location.origin}/integracoes/wimoveis.xml`
  const olxContactMissing = !settings.company_name.trim() || !olxContactEmail.trim()
  const statusCounts = statuses.map((status) => ({ status, count: properties.filter((property) => property.status === status).length }))
  const maxStatusCount = Math.max(1, ...statusCounts.map((item) => item.count))
  const locationCounts = Object.entries(properties.reduce<Record<string, number>>((acc, property) => { acc[property.neighborhood] = (acc[property.neighborhood] ?? 0) + 1; return acc }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const dashboardCaptors = Object.entries(properties.reduce<Record<string, number>>((acc, property) => {
    const name = property.captor?.name ?? 'Sem captador'
    acc[name] = (acc[name] ?? 0) + 1
    return acc
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const monthlyCounts = Array.from({ length: 6 }, (_, index) => {
    const date = new Date()
    date.setDate(1)
    date.setMonth(date.getMonth() - 5 + index)
    const year = date.getFullYear()
    const month = date.getMonth()
    return {
      label: date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      count: properties.filter((property) => {
        const created = new Date(property.created_at)
        return created.getFullYear() === year && created.getMonth() === month
      }).length,
    }
  })
  const maxMonthly = Math.max(1, ...monthlyCounts.map((entry) => entry.count))
  const reportProperties = properties.filter((property) => {
    const date = property.created_at.slice(0, 10)
    return (!reportFilters.status || property.status === reportFilters.status) &&
      (!reportFilters.type || property.type === reportFilters.type) &&
    (!reportFilters.purpose || property.purpose === reportFilters.purpose || property.purpose === 'AMBOS') &&
      (!reportFilters.captor || property.captor_id === reportFilters.captor) &&
      (!reportFilters.region || property.neighborhood.toLowerCase().includes(reportFilters.region.toLowerCase())) &&
      (!reportFilters.from || date >= reportFilters.from) && (!reportFilters.to || date <= reportFilters.to)
  })
  const reportPropertyPageCount = Math.max(1, Math.ceil(reportProperties.length / 5))
  const currentReportPropertyPage = Math.min(reportPropertyPage, reportPropertyPageCount)
  const paginatedReportProperties = reportProperties.slice((currentReportPropertyPage - 1) * 5, currentReportPropertyPage * 5)
  const interactionRegionOptions = Array.from(new Map(properties.flatMap((property) => [
    [`neighborhood:${property.neighborhood.trim().toLocaleLowerCase('pt-BR')}`, `Bairro — ${property.neighborhood}, ${property.city} - ${property.state}`],
    [`city:${property.city.trim().toLocaleLowerCase('pt-BR')}`, `Cidade — ${property.city} - ${property.state}`],
    [`state:${property.state.trim().toLocaleLowerCase('pt-BR')}`, `Estado — ${property.state}`],
  ])).entries()).sort((left, right) => left[1].localeCompare(right[1], 'pt-BR'))
  const reportInteractions = emailInteractions.filter((interaction) => {
    const matchesExistingFilters = (!reportFilters.status || interaction.property_status === reportFilters.status) &&
      (!reportFilters.type || interaction.property_type === reportFilters.type) &&
      (!reportFilters.purpose || interaction.property_purpose === reportFilters.purpose || interaction.property_purpose === 'AMBOS') &&
      (!reportFilters.captor || interaction.property_captor_id === reportFilters.captor) &&
      (!reportFilters.region || interaction.property_neighborhood.toLocaleLowerCase('pt-BR').includes(reportFilters.region.toLocaleLowerCase('pt-BR')))
    return matchesExistingFilters && interactionMatchesRegions(interaction, emailFilters.regions)
  })
  const reportEmailPageCount = Math.max(1, Math.ceil(reportInteractions.length / 5))
  const currentReportEmailPage = Math.min(reportEmailPage, reportEmailPageCount)
  const paginatedReportInteractions = reportInteractions.slice((currentReportEmailPage - 1) * 5, currentReportEmailPage * 5)
  const reportWhatsAppInteractions = whatsappInteractions.filter((interaction) => {
    const matchesExistingFilters = (!reportFilters.status || interaction.property_status === reportFilters.status) &&
      (!reportFilters.type || interaction.property_type === reportFilters.type) &&
      (!reportFilters.purpose || interaction.property_purpose === reportFilters.purpose || interaction.property_purpose === 'AMBOS') &&
      (!reportFilters.captor || interaction.property_captor_id === reportFilters.captor) &&
      (!reportFilters.region || interaction.property_neighborhood.toLocaleLowerCase('pt-BR').includes(reportFilters.region.toLocaleLowerCase('pt-BR')))
    return (!whatsappFilters.propertyId || interaction.property_id === whatsappFilters.propertyId) &&
      matchesExistingFilters && interactionMatchesRegions(interaction, whatsappFilters.regions)
  })
  const reportWhatsAppPageCount = Math.max(1, Math.ceil(reportWhatsAppInteractions.length / 5))
  const currentReportWhatsAppPage = Math.min(reportWhatsAppPage, reportWhatsAppPageCount)
  const paginatedReportWhatsAppInteractions = reportWhatsAppInteractions.slice((currentReportWhatsAppPage - 1) * 5, currentReportWhatsAppPage * 5)
  const whatsappClickCounts = [...reportWhatsAppInteractions
    .reduce((acc, interaction) => {
      const current = acc.get(interaction.property_code)
      acc.set(interaction.property_code, { interaction: current?.interaction ?? interaction, count: (current?.count ?? 0) + 1 })
      return acc
    }, new Map<string, { interaction: PropertyInteraction; count: number }>()).values()]
    .sort((left, right) => right.count - left.count)
  const maxWhatsAppClicks = Math.max(1, ...whatsappClickCounts.map(({ count }) => count))
  const propertyById = new Map(properties.map((property) => [property.id, property]))
  const captorCounts = Object.entries(reportProperties.reduce<Record<string, number>>((acc, property) => {
    const name = property.captor?.name ?? 'Sem captador'
    acc[name] = (acc[name] ?? 0) + 1
    return acc
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8)
  const reportMax = Math.max(1, ...captorCounts.map(([, count]) => count))
  return <div className="admin-shell">
    <aside className="admin-sidebar"><Link className="brand admin-brand" to="/" aria-label="RDS Imóveis, início"><SiteLogo /></Link><span className="sidebar-label">GESTÃO</span><nav className="side-nav">
      {!readOnly && <button className={view === 'overview' ? 'side-link active' : 'side-link'} onClick={() => changeView('overview')}><LayoutDashboard size={17} /> Visão geral</button>}
      <button className={view === 'properties' ? 'side-link active' : 'side-link'} onClick={() => changeView('properties')}><Home size={17} /> Todos os imóveis<span className="side-count">{properties.length}</span></button>
      {!readOnly && <button className={view === 'editor' ? 'side-link active' : 'side-link'} onClick={() => changeView('editor')}><Plus size={17} /> Cadastrar imóvel</button>}
      <button className={view === 'emails' ? 'side-link active' : 'side-link'} onClick={() => changeView('emails')}><Mail size={17} /> E-mails enviados</button>
      <button className={view === 'whatsapp' ? 'side-link active' : 'side-link'} onClick={() => changeView('whatsapp')}><MessageCircle size={17} /> Cliques no WhatsApp</button>
      <button className={view === 'portals' ? 'side-link active' : 'side-link'} onClick={() => changeView('portals')}><Globe size={17} /> Portais</button>
      {!readOnly && <button className={view === 'team' ? 'side-link active' : 'side-link'} onClick={() => changeView('team')}><Users size={17} /> Captadores e corretores</button>}
      <button className={view === 'reports' ? 'side-link active' : 'side-link'} onClick={() => changeView('reports')}><Filter size={17} /> Relatórios</button>
      <button className={view === 'intelligence' ? 'side-link active' : 'side-link'} onClick={() => changeView('intelligence')}><ChartNoAxesCombined size={17} /> Inteligência Imobiliária</button>
      <button className={view === 'youtube' || view === 'instagram' ? 'side-link active' : 'side-link'} onClick={() => changeView(sessionStorage.getItem('rds:metricas') === 'instagram' ? 'instagram' : 'youtube')}><BarChart3 size={17} /> Métricas</button>
      {!readOnly && <button className={view === 'settings' ? 'side-link active' : 'side-link'} onClick={() => changeView('settings')}><SlidersHorizontal size={17} /> Configurações</button>}
    </nav><div className="sidebar-bottom"><span className="admin-user"><span className="user-avatar">R</span><span><strong>{user.email?.split('@')[0] ?? 'Administrador'}</strong><small>{readOnly ? 'Consulta (somente leitura)' : 'Administrador'}</small></span></span><button className="side-link logout-link" onClick={() => void logout()}><LogOut size={17} /> Sair</button><Link to="/" className="view-site-link">← Voltar ao site</Link></div></aside>
    <main className="admin-main">
      <header className="admin-topbar"><div className="admin-topcrumb">RDS Imóveis <span>/</span> <strong>{view === 'overview' ? 'Visão geral' : view === 'properties' ? 'Imóveis' : view === 'editor' ? (selectedProperty ? 'Editar imóvel' : 'Novo imóvel') : view === 'team' ? 'Equipe' : view === 'emails' ? 'E-mails enviados' : view === 'whatsapp' ? 'Cliques no WhatsApp' : view === 'portals' ? 'Portais' : view === 'reports' ? 'Relatórios' : view === 'intelligence' ? 'Inteligência Imobiliária' : view === 'youtube' ? 'Métricas / YouTube' : view === 'instagram' ? 'Métricas / Instagram' : 'Configurações'}</strong></div><button type="button" className="view-public-link logout-topbar-button" onClick={() => void logout()}><LogOut size={15} /><span>Sair</span></button></header>
      <div className="admin-content">
        {dataError && <div className="admin-alert error-alert">{dataError}<button onClick={() => setDataError('')} aria-label="Fechar"><X size={15} /></button></div>}
        {loadingData && <div className="admin-loading-inline"><span className="spinner" />Atualizando dados...</div>}
        {view === 'emails' && <section className="interaction-report-section">
          <div className="admin-page-heading"><div><span className="eyebrow gold">INTERESSADOS POR IMÓVEL</span><h1>E-mails enviados</h1><p>Filtre e exporte os e-mails aceitos pelo serviço de envio.</p></div></div>
          <div className="admin-panel report-filter-panel interaction-filter-panel interaction-report-card">
            <FilterBox activeCount={[emailFilters.regions.length, emailFilters.from, emailFilters.to].filter(Boolean).length}>{(closeFilters) => <>
            <div className="interaction-filter-fields">
              <div className="interaction-region-picker">
                <span>Região (bairros, cidades e estados)</span>
                <details>
                  <summary>{emailFilterDraft.regions.length ? `${emailFilterDraft.regions.length} ${emailFilterDraft.regions.length === 1 ? 'região selecionada' : 'regiões selecionadas'}` : 'Todas as regiões'}</summary>
                  <div className="interaction-region-options">
                    {interactionRegionOptions.length ? interactionRegionOptions.map(([value, label]) => <label key={value}>
                      <input type="checkbox" checked={emailFilterDraft.regions.includes(value)} onChange={(event) => setEmailFilterDraft((current) => ({
                        ...current,
                        regions: event.target.checked ? [...current.regions, value] : current.regions.filter((region) => region !== value),
                      }))} />
                      <span>{label}</span>
                    </label>) : <span className="interaction-region-empty">Nenhuma região cadastrada.</span>}
                  </div>
                </details>
              </div>
              <label className="report-date">Data inicial<input type="date" value={emailFilterDraft.from} onChange={(event) => setEmailFilterDraft((current) => ({ ...current, from: event.target.value }))} /></label>
              <label className="report-date">Data final<input type="date" value={emailFilterDraft.to} onChange={(event) => setEmailFilterDraft((current) => ({ ...current, to: event.target.value }))} /></label>
              <div className="interaction-filter-actions">
                <button type="button" className="button button-dark interaction-apply-button" disabled={emailInteractionsLoading || Boolean(emailFilterDraft.from && emailFilterDraft.to && emailFilterDraft.from > emailFilterDraft.to)} onClick={() => { setEmailFilters(emailFilterDraft); setEmailRefreshKey((key) => key + 1); closeFilters() }}><Filter size={15} /> Filtrar e-mails</button>
                <button type="button" className="clear-button" onClick={() => {
                  const clearedFilters = { regions: [], from: '', to: '' }
                  setEmailFilterDraft(clearedFilters)
                  setEmailFilters(clearedFilters)
                  setEmailRefreshKey((key) => key + 1)
                }}>Limpar filtros</button>
              </div>
            </div>
            {emailFilterDraft.from && emailFilterDraft.to && emailFilterDraft.from > emailFilterDraft.to && <p className="interaction-filter-error" role="alert">A data inicial deve ser anterior ou igual à data final.</p>}
            <p className="interaction-filter-note">Os filtros de região e período são aplicados somente ao relatório de e-mails. Cada linha corresponde a um e-mail aceito pelo serviço, sem confirmar entrega na caixa postal.</p>
            </>}</FilterBox>
          </div>
          {emailInteractionsError && <div className="admin-alert error-alert" role="alert">{emailInteractionsError}</div>}
          <div className="interaction-stats">
            <InsightStat label="E-mails recebidos" value={reportInteractions.length} icon={<Mail size={16} />} />
            <InsightStat label="Imóveis procurados" value={new Set(reportInteractions.map((item) => item.property_code)).size} icon={<Building2 size={16} />} />
            <InsightStat label="Último contato" value={reportInteractions[0] ? formatInteractionDate(reportInteractions[0].occurred_at).date : '—'} icon={<Clock size={16} />} />
          </div>
          <div className="admin-panel interaction-results-card">
            <div className="interaction-results-head"><div><h3>{reportInteractions.length} {reportInteractions.length === 1 ? 'e-mail encontrado' : 'e-mails encontrados'}</h3><p>Do mais recente para o mais antigo</p></div><div className="interaction-head-actions">{canCleanInteractions && reportInteractions.some(isDeletedProperty) && <button type="button" className="button button-outline interaction-clean-button" onClick={() => void removeInteractions(reportInteractions.filter(isDeletedProperty), 'email', 'all')}><Trash2 size={14} /> Apagar de imóveis excluídos ({reportInteractions.filter(isDeletedProperty).length})</button>}<button type="button" className="button button-outline" disabled={!reportInteractions.length} onClick={() => {
              const rows: Array<Array<string | number>> = [
                ['Nome', 'E-mail', 'Telefone', 'Imóvel', 'Região', 'Data e horário'],
                ...reportInteractions.map((interaction) => [
                  interaction.interested_name ?? '',
                  interaction.interested_email ?? '',
                  interaction.interested_phone ?? '',
                  `${interaction.property_code} - ${interaction.property_title}`,
                  `${interaction.property_neighborhood}, ${interaction.property_city} - ${interaction.property_state}`,
                  new Date(interaction.occurred_at).toLocaleString('pt-BR'),
                ]),
              ]
              downloadCsv('relatorio-emails-enviados.csv', rows)
            }}><ArrowDown size={15} /> Exportar CSV</button></div></div>
            {emailInteractionsLoading && <div className="admin-loading-inline"><span className="spinner" />Carregando e-mails...</div>}
            <ul className="interaction-list">
              {paginatedReportInteractions.map((interaction) => {
                const phoneDigits = (interaction.interested_phone ?? '').replace(/\D/g, '')
                return <InteractionRow key={interaction.id} interaction={interaction} property={propertyById.get(interaction.property_id ?? '')} onDelete={canCleanInteractions && isDeletedProperty(interaction) ? () => void removeInteractions([interaction], 'email', 'one') : undefined}>
                  <strong className="interaction-name">{interaction.interested_name ?? 'Sem nome'}</strong>
                  <div className="interaction-contacts">
                    {interaction.interested_email && <a href={`mailto:${interaction.interested_email}`} title={interaction.interested_email}><Mail size={12} /><span>{interaction.interested_email}</span></a>}
                    {interaction.interested_phone && (phoneDigits.length >= 10 ? <a className="is-whatsapp" href={`https://wa.me/${phoneDigits.startsWith('55') ? phoneDigits : `55${phoneDigits}`}`} target="_blank" rel="noreferrer"><MessageCircle size={12} /><span>{interaction.interested_phone}</span></a> : <span className="interaction-contact-text"><MessageCircle size={12} /><span>{interaction.interested_phone}</span></span>)}
                  </div>
                </InteractionRow>
              })}
            </ul>
            {!reportInteractions.length && !emailInteractionsLoading && <div className="interaction-empty"><Mail size={22} /><strong>{emailInteractionsError ? 'Não foi possível carregar os e-mails.' : 'Nenhum e-mail para os filtros escolhidos.'}</strong><span>Ajuste a região ou o período e filtre novamente.</span></div>}
            <div className="report-pagination">
              <span>{reportInteractions.length ? `Exibindo ${(currentReportEmailPage - 1) * 5 + 1}–${Math.min(currentReportEmailPage * 5, reportInteractions.length)} de ${reportInteractions.length} e-mails` : 'Nenhum e-mail para exibir'}</span>
              <div><button type="button" className="button button-outline" aria-label="Página anterior de e-mails" disabled={currentReportEmailPage <= 1} onClick={() => setReportEmailPage((page) => Math.max(1, page - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {currentReportEmailPage} de {reportEmailPageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página de e-mails" disabled={currentReportEmailPage >= reportEmailPageCount} onClick={() => setReportEmailPage((page) => Math.min(reportEmailPageCount, page + 1))}>Próxima <ChevronRight size={15} /></button></div>
            </div>
          </div>
        </section>}
        {view === 'whatsapp' && <section className="interaction-report-section">
          <div className="admin-page-heading"><div><span className="eyebrow gold">INTERESSADOS POR IMÓVEL</span><h1>Cliques no WhatsApp</h1><p>Consulte e exporte somente os cliques registrados no botão de chamada via WhatsApp.</p></div></div>
          <div className="admin-panel report-filter-panel interaction-filter-panel interaction-report-card whatsapp-report-card">
            <FilterBox activeCount={[whatsappFilters.regions.length, whatsappFilters.from, whatsappFilters.to, whatsappFilters.propertyId].filter(Boolean).length}>{(closeFilters) => <>
            <div className="interaction-filter-fields">
              <div className="interaction-region-picker">
                <span>Região (bairros, cidades e estados)</span>
                <details>
                  <summary>{whatsappFilterDraft.regions.length ? `${whatsappFilterDraft.regions.length} ${whatsappFilterDraft.regions.length === 1 ? 'região selecionada' : 'regiões selecionadas'}` : 'Todas as regiões'}</summary>
                  <div className="interaction-region-options">
                    {interactionRegionOptions.length ? interactionRegionOptions.map(([value, label]) => <label key={value}>
                      <input type="checkbox" checked={whatsappFilterDraft.regions.includes(value)} onChange={(event) => setWhatsappFilterDraft((current) => ({
                        ...current,
                        regions: event.target.checked ? [...current.regions, value] : current.regions.filter((region) => region !== value),
                      }))} />
                      <span>{label}</span>
                    </label>) : <span className="interaction-region-empty">Nenhuma região cadastrada.</span>}
                  </div>
                </details>
              </div>
              <label className="admin-field">Imóvel
                <select value={whatsappFilterDraft.propertyId} onChange={(event) => setWhatsappFilterDraft((current) => ({ ...current, propertyId: event.target.value }))}>
                  <option value="">Todos os imóveis</option>
                  {properties.map((property) => <option key={property.id} value={property.id}>{property.code} — {property.title}</option>)}
                </select>
              </label>
              <label className="report-date">Data inicial<input type="date" value={whatsappFilterDraft.from} onChange={(event) => setWhatsappFilterDraft((current) => ({ ...current, from: event.target.value }))} /></label>
              <label className="report-date">Data final<input type="date" value={whatsappFilterDraft.to} onChange={(event) => setWhatsappFilterDraft((current) => ({ ...current, to: event.target.value }))} /></label>
              <div className="interaction-filter-actions">
                <button type="button" className="button button-dark interaction-apply-button" disabled={whatsappInteractionsLoading || Boolean(whatsappFilterDraft.from && whatsappFilterDraft.to && whatsappFilterDraft.from > whatsappFilterDraft.to)} onClick={() => { setWhatsappFilters(whatsappFilterDraft); setWhatsappRefreshKey((key) => key + 1); closeFilters() }}><Filter size={15} /> Filtrar cliques</button>
                <button type="button" className="clear-button" onClick={() => {
                  const clearedFilters = { regions: [], from: '', to: '', propertyId: '' }
                  setWhatsappFilterDraft(clearedFilters)
                  setWhatsappFilters(clearedFilters)
                  setWhatsappRefreshKey((key) => key + 1)
                }}>Limpar filtros</button>
              </div>
            </div>
            {whatsappFilterDraft.from && whatsappFilterDraft.to && whatsappFilterDraft.from > whatsappFilterDraft.to && <p className="interaction-filter-error" role="alert">A data inicial deve ser anterior ou igual à data final.</p>}
            <p className="interaction-filter-note">O CSV e os resultados abaixo incluem somente eventos whatsapp_click dentro do período, imóvel e região selecionados. O clique não fornece nome ou telefone e não confirma o envio de uma mensagem.</p>
            </>}</FilterBox>
          </div>
          {whatsappInteractionsError && <div className="admin-alert error-alert" role="alert">{whatsappInteractionsError}</div>}
          <div className="interaction-stats">
            <InsightStat label="Cliques no período" value={reportWhatsAppInteractions.length} icon={<MessageCircle size={16} />} />
            <InsightStat label="Mais clicado" value={whatsappClickCounts[0]?.interaction.property_code ?? '—'} icon={<BadgeCheck size={16} />} />
            <InsightStat label="Último clique" value={reportWhatsAppInteractions[0] ? formatInteractionDate(reportWhatsAppInteractions[0].occurred_at).date : '—'} icon={<Clock size={16} />} />
          </div>
          {whatsappClickCounts.length > 0 && <details className="admin-panel interaction-results-card click-ranking-accordion">
            <summary className="interaction-results-head"><div><h3>Imóveis com mais cliques</h3><p>Os 8 imóveis mais procurados pelo WhatsApp no recorte{whatsappClickCounts[0] ? ` · 1º ${whatsappClickCounts[0].interaction.property_code} (${whatsappClickCounts[0].count} ${whatsappClickCounts[0].count === 1 ? 'clique' : 'cliques'})` : ''}</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <ol className="click-ranking">
              {whatsappClickCounts.slice(0, 8).map(({ interaction, count }, index) => <li key={interaction.property_code}>
                <span className="click-rank">{index + 1}</span>
                <InteractionProperty interaction={interaction} property={propertyById.get(interaction.property_id ?? '')} compact />
                <div className="click-bar"><div className="bar-track"><div className="bar-fill" style={{ width: `${count / maxWhatsAppClicks * 100}%` }} /></div><strong>{count} {count === 1 ? 'clique' : 'cliques'}</strong></div>
              </li>)}
            </ol>
          </details>}
          <div className="admin-panel interaction-results-card">
            <div className="interaction-results-head"><div><h3>{reportWhatsAppInteractions.length} {reportWhatsAppInteractions.length === 1 ? 'clique encontrado' : 'cliques encontrados'}</h3><p>Do mais recente para o mais antigo</p></div><div className="interaction-head-actions">{canCleanInteractions && reportWhatsAppInteractions.some(isDeletedProperty) && <button type="button" className="button button-outline interaction-clean-button" onClick={() => void removeInteractions(reportWhatsAppInteractions.filter(isDeletedProperty), 'whatsapp', 'all')}><Trash2 size={14} /> Apagar de imóveis excluídos ({reportWhatsAppInteractions.filter(isDeletedProperty).length})</button>}<button type="button" className="button button-outline" disabled={!reportWhatsAppInteractions.length} onClick={() => {
              const rows: Array<Array<string | number>> = [
                ['Imóvel', 'Captador', 'Região', 'Data e horário', 'Tipo de interação'],
                ...reportWhatsAppInteractions.map((interaction) => [
                  `${interaction.property_code} - ${interaction.property_title}`,
                  interaction.property_captor_name ?? properties.find((property) => property.id === interaction.property_id)?.captor?.name ?? '',
                  `${interaction.property_neighborhood}, ${interaction.property_city} - ${interaction.property_state}`,
                  new Date(interaction.occurred_at).toLocaleString('pt-BR'),
                  'Clique no WhatsApp',
                ]),
              ]
              downloadCsv('relatorio-cliques-whatsapp.csv', rows)
            }}><ArrowDown size={15} /> Exportar CSV</button></div></div>
            {whatsappInteractionsLoading && <div className="admin-loading-inline"><span className="spinner" />Carregando cliques...</div>}
            <ul className="interaction-list">
              {paginatedReportWhatsAppInteractions.map((interaction) => {
                const captor = interaction.property_captor_name ?? propertyById.get(interaction.property_id ?? '')?.captor?.name
                return <InteractionRow key={interaction.id} interaction={interaction} property={propertyById.get(interaction.property_id ?? '')} onDelete={canCleanInteractions && isDeletedProperty(interaction) ? () => void removeInteractions([interaction], 'whatsapp', 'one') : undefined}>
                  <span className="interaction-captor"><span className="interaction-label">Captador</span><strong>{captor ?? 'Sem captador'}</strong></span>
                </InteractionRow>
              })}
            </ul>
            {!reportWhatsAppInteractions.length && !whatsappInteractionsLoading && <div className="interaction-empty"><MessageCircle size={22} /><strong>{whatsappInteractionsError ? 'Não foi possível carregar os cliques.' : 'Nenhum clique para os filtros escolhidos.'}</strong><span>Ajuste o imóvel, a região ou o período e filtre novamente.</span></div>}
            <div className="report-pagination">
              <span>{reportWhatsAppInteractions.length ? `Exibindo ${(currentReportWhatsAppPage - 1) * 5 + 1}–${Math.min(currentReportWhatsAppPage * 5, reportWhatsAppInteractions.length)} de ${reportWhatsAppInteractions.length} cliques` : 'Nenhum clique para exibir'}</span>
              <div><button type="button" className="button button-outline" aria-label="Página anterior de cliques no WhatsApp" disabled={currentReportWhatsAppPage <= 1} onClick={() => setReportWhatsAppPage((page) => Math.max(1, page - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {currentReportWhatsAppPage} de {reportWhatsAppPageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página de cliques no WhatsApp" disabled={currentReportWhatsAppPage >= reportWhatsAppPageCount} onClick={() => setReportWhatsAppPage((page) => Math.min(reportWhatsAppPageCount, page + 1))}>Próxima <ChevronRight size={15} /></button></div>
            </div>
          </div>
        </section>}
        {view === 'overview' && <section className="dashboard-view"><div className="admin-page-heading"><div><span className="eyebrow gold">PAINEL ADMINISTRATIVO</span><h1>{greeting()}, equipe.</h1><p>Acompanhe sua carteira e os anúncios ativos.</p><span className="admin-greeting-date">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>{!readOnly && <button className="button button-dark" onClick={() => changeView('editor')}><Plus size={16} /> Cadastrar imóvel</button>}</div>
          <div className="metric-grid overview-metrics"><Metric label="Total de imóveis" value={properties.length} icon={<Building2 />} /><Metric label="Publicados" value={properties.filter((item) => item.status === 'PUBLICADO').length} icon={<Check />} tone="green" /><Metric label="Criados" value={properties.filter((item) => item.status === 'CRIADO').length} icon={<Plus />} /><Metric label="Pausados" value={properties.filter((item) => item.status === 'PAUSADO').length} icon={<Clock />} /><Metric label="Vendidos" value={properties.filter((item) => item.status === 'VENDIDO').length} icon={<BadgeCheck />} tone="blue" /><Metric label="Alugados" value={properties.filter((item) => item.status === 'ALUGADO').length} icon={<KeyRound />} tone="blue" /></div>
          <div className="overview-charts"><section className="admin-panel"><div className="panel-heading"><div><h2>Imóveis por status</h2><p>Distribuição da carteira cadastrada</p></div></div><div className="status-chart overview-panel-body">{statusCounts.map(({ status, count }) => <div className="status-bar-row" key={status}><span>{statusNames[status]}</span><div className="bar-track"><div className={`bar-fill status-${status.toLowerCase()}`} style={{ width: `${count / maxStatusCount * 100}%` }} /></div><strong>{count}</strong></div>)}</div></section><section className="admin-panel"><div className="panel-heading"><div><h2>Imóveis por região</h2><p>As regiões com mais anúncios</p></div></div>{locationCounts.length ? <div className="location-chart overview-panel-body">{locationCounts.map(([name, count], index) => <div className="location-row" key={name}><span className="location-rank">0{index + 1}</span><span>{name}</span><strong>{count}</strong></div>)}</div> : <p className="muted-empty">Cadastre imóveis para ver a distribuição.</p>}</section><section className="admin-panel"><div className="panel-heading"><div><h2>Imóveis por captador</h2><p>Carteira por responsável pela captação</p></div></div><div className="location-chart overview-panel-body">{dashboardCaptors.map(([name, count], index) => <div className="location-row" key={name}><span className="location-rank">{String(index + 1).padStart(2, '0')}</span><span>{name}</span><strong>{count}</strong></div>)}{!dashboardCaptors.length && <p className="muted-empty">Cadastre imóveis para ver os dados.</p>}</div></section><section className="admin-panel"><div className="panel-heading"><div><h2>Evolução de cadastros</h2><p>Novos imóveis nos últimos seis meses</p></div></div><div className="monthly-chart overview-panel-body">{monthlyCounts.map((entry) => <div className="month-bar" key={entry.label}><strong>{entry.count}</strong><div><span style={{ height: `${Math.max(4, entry.count / maxMonthly * 100)}%` }} /></div><small>{entry.label}</small></div>)}</div></section></div>

        </section>}
        {view === 'properties' && <section><div className="admin-page-heading"><div><span className="eyebrow gold">CARTEIRA IMOBILIÁRIA</span><h1>Todos os imóveis</h1><p>Gerencie, atualize e acompanhe seus anúncios.</p></div>{!readOnly && <button className="button button-dark" onClick={() => changeView('editor')}><Plus size={16} /> Cadastrar imóvel</button>}</div><div className="admin-panel listing-panel"><FilterBox activeCount={[filter.name.trim(), filter.code.trim(), filter.region, filter.status, filter.type, filter.captor].filter(Boolean).length} resultLabel={`Ver ${filtered.length} ${filtered.length === 1 ? 'imóvel' : 'imóveis'}`}><div className="admin-filters"><PropertySearchFields value={filter} onChange={(next) => setFilter((current) => ({ ...current, ...next }))} regions={propertyRegions} /><select value={filter.status} onChange={(event) => setFilter((current) => ({ ...current, status: event.target.value }))}><option value="">Todos os status</option>{statuses.map((status) => <option key={status} value={status}>{statusNames[status]}</option>)}</select><select value={filter.type} onChange={(event) => setFilter((current) => ({ ...current, type: event.target.value }))}><option value="">Todos os tipos</option>{propertyTypes.map((type) => <option key={type}>{type}</option>)}</select><select value={filter.captor} onChange={(event) => setFilter((current) => ({ ...current, captor: event.target.value }))}><option value="">Todos os captadores</option>{captors.map((captor) => <option key={captor.id} value={captor.id}>{captor.name}</option>)}</select><button type="button" className="clear-button" disabled={!filterActive} onClick={() => setFilter({ ...emptyPropertySearch, status: '', type: '', captor: '' })}>Limpar filtros</button></div></FilterBox><div className="listing-count">{filtered.length} {filtered.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados'}</div><PropertyTable properties={paginatedFilteredProperties} onEdit={(item) => changeView('editor', item.id)} onDelete={(item) => void removeProperty(item)} onStatus={(item, status) => void changeStatus(item, status)} readOnly={readOnly} onView={viewProperty} /><div className="report-pagination"><span>{filtered.length ? `Exibindo ${(currentPropertyListPage - 1) * 5 + 1}–${Math.min(currentPropertyListPage * 5, filtered.length)} de ${filtered.length} imóveis` : 'Nenhum imóvel para exibir'}</span><div><button type="button" className="button button-outline" aria-label="Página anterior de imóveis" disabled={currentPropertyListPage <= 1} onClick={() => setPropertyListPage((page) => Math.max(1, page - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {currentPropertyListPage} de {propertyListPageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página de imóveis" disabled={currentPropertyListPage >= propertyListPageCount} onClick={() => setPropertyListPage((page) => Math.min(propertyListPageCount, page + 1))}>Próxima <ChevronRight size={15} /></button></div></div></div></section>}
        {!readOnly && editorOpened && (!editorPropertyId || selectedProperty) && <div hidden={view !== 'editor'}><PropertyEditor key={`${user.id}:${editorPropertyId ?? 'new-property'}`} userId={user.id} property={selectedProperty} captors={captors} brokers={brokers} onCancel={cancelEditor} onSaved={() => { void refreshData(); closeEditor() }} /></div>}
        {view === 'team' && <section>
          <div className="admin-page-heading"><div><span className="eyebrow gold">TIME RDS</span><h1>Captadores e corretores</h1><p>Gerencie os integrantes responsáveis por captar e atender os imóveis.</p></div></div>
          <div className="team-columns">
            <section className="admin-panel">
              <div className="panel-heading"><div><h2>Integrantes cadastrados</h2><p>{team.length} pessoas no time</p></div></div>
              <div className="team-list">
                {team.map((member) => {
                  const broker = member.name.includes('· corretor')
                  const baseName = member.name.replace(' · corretor', '')
                  const associated = properties.filter((property) => broker ? property.broker_id === member.id : property.captor_id === member.id)
                  return <div key={member.id} className={`team-row ${memberEditingId === member.id ? 'selected' : ''}`}>
                    <button className="team-select" onClick={() => selectMember(member)}>
                      <span className="agent-avatar">{member.photo_url ? <img src={member.photo_url} alt="" /> : <CircleUserRound size={23} />}</span>
                      <span className="team-name"><strong>{baseName}</strong><span>{broker ? 'Corretor de atendimento' : 'Captador'} · {member.active ? 'Ativo' : 'Inativo'}</span></span>
                      <span className="team-count">{associated.length} {associated.length === 1 ? 'imóvel' : 'imóveis'}</span>
                    </button>
                    <div className="team-actions">
                      <button className="member-status" onClick={() => void toggleMember(member)}>{member.active ? 'Desativar' : 'Ativar'}</button>
                      <button className="icon-button" onClick={() => memberEditingId === member.id ? cancelMemberEdit() : editMember(member)} aria-pressed={memberEditingId === member.id} aria-label={memberEditingId === member.id ? `Cancelar edição de ${baseName}` : `Editar ${baseName}`} title={memberEditingId === member.id ? 'Cancelar edição' : 'Editar integrante'}><Pencil size={15} /></button>
                      <button className="icon-button danger" onClick={() => void removeMember(member)} aria-label={`Excluir ${baseName}`} title="Excluir integrante"><Trash2 size={15} /></button>
                    </div>
                  </div>
                })}
                {!team.length && <p className="muted-empty">Nenhum integrante cadastrado.</p>}
              </div>
              {selectedMember && <MemberProfileModal
                key={selectedMember.id}
                member={selectedMember}
                properties={properties.filter((property) => (selectedMember.name.includes('· corretor') ? property.broker_id : property.captor_id) === selectedMember.id)}
                statuses={statuses}
                statusNames={statusNames}
                formatPrice={currency}
                renderPhoto={(property) => <Photo property={property} />}
                onOpenProperty={(property) => { setSelectedMemberId(''); changeView('editor', property.id) }}
                onClose={() => setSelectedMemberId('')}
              />}
            </section>
            <section className="admin-panel add-member-panel">
              <div className="panel-heading"><div><h2>{memberEditingId ? 'Editar integrante' : 'Adicionar integrante'}</h2><p>{memberEditingId ? 'Atualize os dados do integrante selecionado.' : 'Cadastre captadores ou corretores de atendimento.'}</p></div></div>
              {memberError && <div className="admin-alert error-alert">{memberError}</div>}
              {memberSuccess && <div className="admin-alert success-alert">{memberSuccess}</div>}
              <form className="member-form" onSubmit={(event) => void addMember(event)}>
                <label className="admin-field">Função<select value={memberKind} onChange={(event) => setMemberKind(event.target.value as 'captor' | 'broker')}><option value="captor">Captador</option><option value="broker">Corretor de atendimento</option></select></label>
                <label className="admin-field">Nome<input required value={memberName} onChange={(event) => setMemberName(event.target.value)} placeholder="Nome completo" /></label>
                <label className="admin-field">Telefone<input value={memberPhone} onChange={(event) => setMemberPhone(event.target.value)} placeholder="(61) 99999-9999" /></label>
                <label className="admin-field">WhatsApp<input value={memberWhatsapp} onChange={(event) => setMemberWhatsapp(event.target.value)} placeholder="(61) 99999-9999" /></label>
                <label className="admin-field">E-mail<input type="email" value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} placeholder="nome@rdsimoveis.com.br" /></label>
                <label className="member-photo-upload"><span className="agent-avatar">{memberPhotoPreview ? <img src={memberPhotoPreview} alt="Prévia da foto selecionada" /> : memberEditingId && team.find((member) => member.id === memberEditingId)?.photo_url ? <img src={team.find((member) => member.id === memberEditingId)?.photo_url ?? ''} alt="Foto atual do integrante" /> : <CircleUserRound size={23} />}</span><span><strong>{memberPhoto ? memberPhoto.name : memberEditingId ? 'Manter ou trocar foto' : 'Adicionar foto'}</strong><small>JPG, PNG ou WEBP · até 12 MB</small></span><input key={memberPhoto ? 'photo-selected' : 'photo-empty'} type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseMemberPhoto} /></label>
                <div className="member-form-actions"><button className="button button-dark">{memberEditingId ? <Check size={16} /> : <Plus size={16} />}{memberEditingId ? 'Salvar alterações' : 'Adicionar ao time'}</button>{memberEditingId && <button type="button" className="button button-outline" onClick={cancelMemberEdit}>Cancelar edição</button>}</div>
              </form>
            </section>
          </div>
        </section>}
        {view === 'intelligence' && <Suspense fallback={<div className="admin-loading-inline"><span className="spinner" />Abrindo a análise...</div>}><IntelligenceHub statusNames={statusNames} readOnly={readOnly} /></Suspense>}
        {view === 'portals' && <PortalTransmissions readOnly={readOnly} />}
        {(view === 'youtube' || view === 'instagram') && <section className="metrics-hub">
          {/* Métricas separadas por plataforma; cada aba tem o seu seletor de perfil (independentes). */}
          <MetricsTabs active={view} onChange={(platform) => { sessionStorage.setItem('rds:metricas', platform); changeView(platform) }} />
          {view === 'youtube' ? <YouTubeMetrics properties={properties} readOnly={readOnly} /> : <InstagramMetrics readOnly={readOnly} />}
        </section>}
        {view === 'reports' && <section className="portfolio-report-section"><div className="admin-page-heading"><div><span className="eyebrow gold">ANÁLISE DA CARTEIRA</span><h1>Relatórios</h1><p>Explore seus imóveis por período, status, tipo, finalidade e captador.</p></div></div><div className="admin-panel report-filter-panel"><FilterBox activeCount={Object.values(reportFilters).filter(Boolean).length} resultLabel={`Ver ${reportProperties.length} ${reportProperties.length === 1 ? 'imóvel' : 'imóveis'}`}><div className="admin-filters"><select value={reportFilters.captor} onChange={(event) => setReportFilters((current) => ({ ...current, captor: event.target.value }))}><option value="">Todos os captadores</option>{captors.map((captor) => <option key={captor.id} value={captor.id}>{captor.name}</option>)}</select><select value={reportFilters.status} onChange={(event) => setReportFilters((current) => ({ ...current, status: event.target.value }))}><option value="">Todos os status</option>{statuses.map((status) => <option key={status} value={status}>{statusNames[status]}</option>)}</select><select value={reportFilters.type} onChange={(event) => setReportFilters((current) => ({ ...current, type: event.target.value }))}><option value="">Todos os tipos</option>{propertyTypes.map((type) => <option key={type}>{type}</option>)}</select><select value={reportFilters.purpose} onChange={(event) => setReportFilters((current) => ({ ...current, purpose: event.target.value }))}><option value="">Todas as finalidades</option><option value="VENDA">Venda</option><option value="ALUGUEL">Aluguel</option><option value="AMBOS">Ambos</option></select><input aria-label="Região" placeholder="Região" value={reportFilters.region} onChange={(event) => setReportFilters((current) => ({ ...current, region: event.target.value }))} /><label className="report-date">De<input type="date" value={reportFilters.from} onChange={(event) => setReportFilters((current) => ({ ...current, from: event.target.value }))} /></label><label className="report-date">Até<input type="date" value={reportFilters.to} onChange={(event) => setReportFilters((current) => ({ ...current, to: event.target.value }))} /></label><button className="clear-button" onClick={() => setReportFilters({ status: '', type: '', purpose: '', captor: '', region: '', from: '', to: '' })}>Limpar</button></div></FilterBox></div><div className="metric-grid report-metrics"><Metric label="Imóveis no recorte" value={reportProperties.length} icon={<Building2 />} /><Metric label="Publicados" value={reportProperties.filter((item) => item.status === 'PUBLICADO').length} icon={<Check />} tone="green" /><Metric label="Valor total de venda" value={currency(reportProperties.reduce((sum, item) => sum + (item.sale_price ?? 0), 0))} icon={<Square />} /></div><div className="dashboard-charts report-charts"><section className="admin-panel report-results-panel"><div className="panel-heading"><div><h2>Resultados filtrados</h2><p>{reportProperties.length} imóveis encontrados</p></div></div><PropertyTable properties={paginatedReportProperties} onEdit={(item) => changeView('editor', item.id)} onDelete={(item) => void removeProperty(item)} onStatus={(item, status) => void changeStatus(item, status)} readOnly={readOnly} onView={viewProperty} /><div className="report-pagination"><span>{reportProperties.length ? `Exibindo ${(currentReportPropertyPage - 1) * 5 + 1}–${Math.min(currentReportPropertyPage * 5, reportProperties.length)} de ${reportProperties.length} imóveis` : 'Nenhum imóvel para exibir'}</span><div><button type="button" className="button button-outline" aria-label="Página anterior" disabled={currentReportPropertyPage <= 1} onClick={() => setReportPropertyPage((page) => Math.max(1, page - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {currentReportPropertyPage} de {reportPropertyPageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página" disabled={currentReportPropertyPage >= reportPropertyPageCount} onClick={() => setReportPropertyPage((page) => Math.min(reportPropertyPageCount, page + 1))}>Próxima <ChevronRight size={15} /></button></div></div></section><section className="admin-panel report-captor-panel"><div className="panel-heading"><div><h2>Imóveis por captador</h2><p>Distribuição no período e filtros selecionados</p></div></div><div className="status-chart">{captorCounts.map(([name, count]) => <div className="status-bar-row" key={name}><span>{name}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${count / reportMax * 100}%` }} /></div><strong>{count}</strong></div>)}{!captorCounts.length && <p className="muted-empty">Nenhum imóvel corresponde aos filtros.</p>}</div></section></div></section>}
        {view === 'settings' && <section>
          <div className="admin-page-heading"><div><span className="eyebrow gold">PRESENÇA DA IMOBILIÁRIA</span><h1>Configurações</h1><p>Essas informações aparecem nos contatos da área pública.</p></div></div>
          <AdminPushSettings />
          <details className="admin-panel settings-form settings-accordion">
            <summary className="panel-heading"><div><h2>Informações de contato</h2><p>Use canais oficiais da imobiliária para receber as solicitações.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <form className="settings-accordion-body" onSubmit={(event) => void submitSettings(event)}>
            <div className="settings-fields">
              <label className="admin-field">Nome da imobiliária<input required value={settings.company_name} onChange={(event) => setSettings((current) => ({ ...current, company_name: event.target.value }))} /></label>
              <label className="admin-field">WhatsApp<input value={settings.whatsapp} onChange={(event) => setSettings((current) => ({ ...current, whatsapp: event.target.value }))} placeholder="5561999999999" /></label>
              <label className="admin-field">E-mail de contato<input type="email" value={settings.contact_email} onChange={(event) => setSettings((current) => ({ ...current, contact_email: event.target.value }))} placeholder="contato@empresa.com.br" /></label>
              {/* Campo mantido para reativação futura; o valor salvo permanece no objeto de configurações. */}
              {/* <label className="admin-field">Instagram (URL)<input type="url" value={settings.instagram_url} onChange={(event) => setSettings((current) => ({ ...current, instagram_url: event.target.value }))} placeholder="https://instagram.com/..." /></label> */}
            </div>
            {settingsError && <div className="admin-alert error-alert">{settingsError}</div>}
            {settingsSuccess && <div className="admin-alert success-alert">{settingsSuccess}</div>}
            <div className="settings-submit"><button className="button button-dark">Salvar configurações</button></div>
          </form>
          </details>
          <details className="admin-panel settings-form settings-accordion">
            <summary className="panel-heading"><div><h2>Logo do site</h2><p>Usada no site, no login e no painel. Prefira PNG com fundo transparente.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <div className="settings-accordion-body">
            <div className="logo-settings">
              <div className="logo-previews">
                <span className="logo-preview logo-preview-light" title="Em fundo claro"><img src={logoUrl || defaultLogoUrl} alt="Logo atual em fundo claro" /></span>
                <span className="logo-preview logo-preview-dark" title="Em fundo escuro"><img src={logoUrl || defaultLogoUrl} alt="Logo atual em fundo escuro" /></span>
              </div>
              <div className="logo-actions">
                {logoUrl && <button type="button" className="button button-outline" disabled={logoSaving} onClick={() => void restoreDefaultLogo()}><RotateCcw size={14} /> Usar padrão</button>}
                <label className={`button button-dark${logoSaving ? ' is-disabled' : ''}`}><Upload size={14} />{logoSaving ? 'Enviando...' : 'Trocar logo'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={logoSaving} onChange={(event) => { void changeLogo(event.target.files?.[0]); event.target.value = '' }} /></label>
              </div>
            </div>
            {logoError && <div className="admin-alert error-alert">{logoError}</div>}
            {logoSuccess && <div className="admin-alert success-alert">{logoSuccess}</div>}
          </div>
          </details>
          <details className="admin-panel settings-form settings-accordion">
            <summary className="panel-heading"><div><h2>Integração XML · Grupo OLX (ZAP Imóveis, Viva Real e OLX)</h2><p>No Canal Pro, acesse Configurações da conta → Integração de anúncios, escolha “Desenvolvedor Próprio” e cole a URL abaixo. O portal lê o arquivo a cada 12 horas.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <form className="settings-accordion-body" onSubmit={(event) => void submitOlxEmail(event)}>
            <div className="settings-fields">
              <label className="admin-field">E-mail exibido nos anúncios<input type="email" value={olxContactEmail} onChange={(event) => setOlxContactEmail(event.target.value)} placeholder="email@exemplo.com" /></label>
              <label className="admin-field">URL do feed XML (padrão VRSync)<input readOnly value={olxFeedUrl} /></label>
            </div>
            <div className="settings-submit">
              <button type="submit" className="button button-dark" disabled={olxEmailSaving}>{olxEmailSaving ? 'Salvando...' : 'Salvar e-mail'}</button>
              <button type="button" className="button button-outline" onClick={() => void copyOlxFeedUrl()}><Clipboard size={15} /> Copiar URL</button>
              <a className="button button-outline" href={olxFeedUrl} target="_blank" rel="noreferrer">Abrir feed</a>
            </div>
            {olxCopyMessage && <div className="admin-alert success-alert" role="status">{olxCopyMessage}</div>}
            {olxEmailError && <div className="admin-alert error-alert" role="alert">{olxEmailError}</div>}
            {olxContactMissing && <div className="admin-alert error-alert" role="alert">Preencha o e-mail exibido nos anúncios (e o nome da empresa, acima) e salve: o Grupo OLX exige esses dados em todos os anúncios.</div>}
            <p className="integration-notice">Selecionados: {olxSelectedProperties.length} · Publicados: {olxPublishedProperties.length} · Prontos para o feed: {olxContactMissing ? 0 : olxPublishedProperties.length - olxPendingProperties.length}. O nível de cada anúncio (Padrão, Destaque, Super destaque) é definido na página de portais e precisa caber no plano contratado.</p>
            <PendingAccordion items={olxPendingProperties} />
          </form>
          </details>
          <details className="admin-panel settings-form settings-accordion">
            <summary className="panel-heading"><div><h2>Integração XML · Wimóveis</h2><p>Envie a URL abaixo ao suporte de integração do Wimóveis (Grupo QuintoAndar). O portal baixa o arquivo, publica o que estiver nele e despublica o que sair.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <div className="settings-accordion-body">
            <div className="settings-fields">
              <label className="admin-field">URL do feed XML (padrão OpenNavent)<input readOnly value={wimoveisFeedUrl} /></label>
            </div>
            <div className="settings-submit">
              <button type="button" className="button button-dark" onClick={() => void navigator.clipboard.writeText(wimoveisFeedUrl)}><Clipboard size={15} /> Copiar URL</button>
              <a className="button button-outline" href={wimoveisFeedUrl} target="_blank" rel="noreferrer">Abrir feed</a>
            </div>
            <p className="integration-notice">Publicados e selecionados: {wimoveisPublishedProperties.length} · Prontos para o feed: {wimoveisPublishedProperties.length - wimoveisPendingProperties.length}. O plano contratado tem limite de anúncios: desmarque o Wimóveis nos imóveis que não devem ir para o portal. O nível (Básico, Destaque, Super destaque) é definido na página de portais.</p>
            <PendingAccordion items={wimoveisPendingProperties} />
          </div>
          </details>
          <details className="admin-panel settings-form settings-accordion">
            <summary className="panel-heading"><div><h2>Integração XML · DF Imóveis</h2><p>Informe o código de cliente fornecido pelo portal e compartilhe a URL do feed com o DF Imóveis.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <form className="settings-accordion-body" onSubmit={(event) => void submitDfImoveisSettings(event)}>
            {dfImoveisConfigLoading
              ? <div className="admin-loading-inline"><span className="spinner" />Carregando configuração...</div>
              : <div className="settings-fields"><label className="admin-field">Código do cliente no DF Imóveis<input value={dfImoveisCustomerCode} onChange={(event) => setDfImoveisCustomerCode(event.target.value)} placeholder="Código fornecido pelo DF Imóveis" /></label></div>}
            <div className="settings-fields">
              <label className="admin-field">URL do feed XML<input readOnly value={dfFeedUrl} /></label>
            </div>
            <div className="settings-submit">
              <button type="submit" className="button button-dark" disabled={dfImoveisConfigLoading || dfImoveisConfigSaving}>{dfImoveisConfigSaving ? 'Salvando...' : 'Salvar código do cliente'}</button>
              <button type="button" className="button button-outline" onClick={() => void copyDfImoveisFeedUrl()}><Clipboard size={15} /> Copiar URL</button>
              <a className="button button-outline" href={dfFeedUrl} target="_blank" rel="noreferrer">Abrir feed</a>
            </div>
            {dfImoveisConfigError && <div className="admin-alert error-alert" role="alert">{dfImoveisConfigError}</div>}
            {dfImoveisConfigSuccess && <div className="admin-alert success-alert" role="status">{dfImoveisConfigSuccess}</div>}
            <p className="integration-notice">Selecionados: {dfSelectedProperties.length} · Publicados: {dfPublishedProperties.length} · Prontos para o feed: {dfImoveisCustomerCode.trim() ? dfReadyProperties.length : 0}. O XML é gerado sob demanda; imóveis com status diferente de Publicado ou campos obrigatórios ausentes não são incluídos.</p>
            <PendingAccordion items={dfPendingProperties} />
          </form>
          </details>
          {/* KENLO-OFF — Importação Kenlo DESATIVADA (11/12/2026, a pedido): código guardado para uso futuro. Para reativar, descomente os trechos marcados com KENLO-OFF.
          <details className="admin-panel settings-form settings-accordion">
            <summary className="panel-heading"><div><h2>Importação · Kenlo Imob (Mundo-K)</h2><p>Traz os anúncios ativos do Kenlo para o site. Imóveis novos entram publicados; anúncios que saem do Kenlo são pausados aqui.</p></div><ChevronDown className="settings-accordion-icon" size={18} aria-hidden="true" /></summary>
            <div className="settings-accordion-body">
            {kenloStatus && !kenloStatus.available && <div className="admin-alert info-alert">Aplique a migration 20261126120000_kenlo_import.sql no Supabase para habilitar a integração.</div>}
            {kenloStatus?.available && <p className="integration-notice">
              Imóveis vinculados ao Kenlo: {kenloStatus.linkedCount}.
              {' '}{kenloStatus.lastSuccess ? `Última sincronização concluída: ${new Date(kenloStatus.lastSuccess.finished_at ?? kenloStatus.lastSuccess.started_at).toLocaleString('pt-BR')} (${kenloStatus.lastSuccess.trigger === 'cron' ? 'automática' : 'manual'}).` : 'Nenhuma sincronização concluída ainda.'}
              {kenloStatus.lastRun?.status === 'running' && ' Há uma sincronização em andamento.'}
              {' '}{kenloStatus.externalImages ? `Fotos ainda hospedadas fora do site (Kenlo): ${kenloStatus.externalImages}.` : 'Todas as fotos estão guardadas no site.'}
            </p>}
            {kenloStatus?.lastRun?.status === 'error' && <div className="admin-alert error-alert" role="alert">Última tentativa ({new Date(kenloStatus.lastRun.started_at).toLocaleString('pt-BR')}) falhou: {kenloStatus.lastRun.error}</div>}
            <div className="settings-submit">
              <button type="button" className="button button-dark" disabled={kenloSyncing || Boolean(imageCopyProgress) || kenloStatus?.available === false} onClick={() => void syncKenlo()}>{kenloSyncing ? 'Sincronizando...' : 'Sincronizar agora'}</button>
              <button type="button" className="button button-outline" disabled={kenloSyncing || Boolean(imageCopyProgress) || kenloStatus?.available === false} onClick={() => void copyImagesToSite()}>{imageCopyProgress ? 'Copiando fotos...' : 'Copiar fotos para o site'}</button>
            </div>
            {imageCopyProgress && <div className="admin-alert info-alert" role="status">{imageCopyProgress}</div>}
            {kenloError && <div className="admin-alert error-alert" role="alert">{kenloError}</div>}
            {kenloSuccess && <div className="admin-alert success-alert" role="status">{kenloSuccess}</div>}
          </div>
          </details>
          */}
          <YouTubeChannelCard />
          {/* Integração do Instagram mantida para reativação futura, mas oculta em Configurações. */}
          {/* <InstagramChannelCard /> */}
        </section>}
      </div>
    </main>
  </div>
}

function formatInteractionDate(value: string): { date: string; time: string } {
  const date = new Date(value)
  return {
    date: date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
  }
}

/** Lista de imóveis com pendências para um portal, recolhida até o usuário abrir. */
function PendingAccordion({ items }: { items: Array<{ property: Property; missing: string[] }> }) {
  if (!items.length) return null
  return <details className="pending-accordion">
    <summary><span><strong>{items.length} {items.length === 1 ? 'imóvel publicado com pendência' : 'imóveis publicados com pendências'}</strong><small>Ficam fora do XML até serem completados</small></span><ChevronDown size={16} aria-hidden="true" /></summary>
    <ul>{items.map(({ property, missing }) => <li key={property.id}><strong>{property.code}</strong><span>{missing.join(', ')}</span></li>)}</ul>
  </details>
}

function InsightStat({ label, value, icon }: { label: string; value: number | string; icon: React.ReactNode }) {
  return <div className="insight-stat"><span className="insight-icon" aria-hidden="true">{icon}</span><div><span>{label}</span><strong>{value}</strong></div></div>
}

/** Linha da lista de e-mails/cliques: foto, imóvel, data e o bloco de contato (children). */
function InteractionRow({ interaction, property, onDelete, children }: { interaction: PropertyInteraction; property?: Property; onDelete?: () => void; children: React.ReactNode }) {
  const when = formatInteractionDate(interaction.occurred_at)
  const region = [interaction.property_neighborhood, interaction.property_city].filter(Boolean).join(' · ')
  return <li className="interaction-item">
    {property ? <Photo property={property} className="interaction-thumb" /> : <span className="interaction-thumb interaction-thumb-empty" aria-hidden="true"><Building2 size={16} /></span>}
    <div className="interaction-main">
      <span className="interaction-code">{interaction.property_code}{!property && <em> · excluído do site</em>}</span>
      <strong className="interaction-title" title={interaction.property_title}>{interaction.property_title}</strong>
      {region && <small className="interaction-region"><MapPin size={10} />{region}{interaction.property_state ? ` - ${interaction.property_state}` : ''}</small>}
    </div>
    <div className="interaction-person">{children}</div>
    <div className="interaction-when">
      <time dateTime={interaction.occurred_at}><strong>{when.date}</strong><span>{when.time}</span></time>
      {onDelete && <button type="button" className="interaction-delete" onClick={onDelete} aria-label={`Apagar registro do imóvel excluído ${interaction.property_code}`} title="Apagar registro"><Trash2 size={13} /></button>}
    </div>
  </li>
}

/** Foto, código, título e região do imóvel de uma interação (o imóvel pode ter sido excluído). */
function InteractionProperty({ interaction, property, compact = false }: { interaction: PropertyInteraction; property?: Property; compact?: boolean }) {
  return <div className={compact ? 'interaction-property is-compact' : 'interaction-property'}>
    {property ? <Photo property={property} className="interaction-thumb" /> : <span className="interaction-thumb interaction-thumb-empty" aria-hidden="true"><Building2 size={18} /></span>}
    <div>
      <span className="interaction-code">{interaction.property_code}{!property && <em> · imóvel excluído do site</em>}</span>
      <strong title={interaction.property_title}>{interaction.property_title}</strong>
      {!compact && <small><MapPin size={11} />{[interaction.property_neighborhood, interaction.property_city].filter(Boolean).join(' · ')}{interaction.property_state ? ` - ${interaction.property_state}` : ''}</small>}
    </div>
  </div>
}

// Logos (ícones oficiais) dos portais nos cards de Portais imobiliários; sem logo, mostra a sigla.
const portalLogos: Partial<Record<IntegrationPortal, string>> = { olx: '/portals/olx.png', dfimoveis: '/portals/dfimoveis.png', wimoveis: '/portals/wimoveis.png' }

function PortalCard({ portal, name, badge, description, active, expanded, missing, published, onToggleActive, onToggleExpanded, children }: {
  portal: IntegrationPortal
  name: string
  badge: string
  description: string
  active: boolean
  expanded: boolean
  missing: string[]
  published: boolean
  onToggleActive: (portal: IntegrationPortal, active: boolean) => void
  onToggleExpanded: (portal: IntegrationPortal) => void
  children: React.ReactNode
}) {
  const panelId = `portal-panel-${portal}`
  const tone = !active ? 'off' : missing.length ? 'pending' : 'ready'
  const status = !active
    ? 'Não publicar neste portal'
    : missing.length
      ? `Falta${missing.length > 1 ? 'm' : ''} ${missing.length} ${missing.length > 1 ? 'itens' : 'item'}`
      : published ? 'Pronto: entra no XML' : 'Completo: entra no XML quando o imóvel for Publicado'
  return <article className={`portal-card is-${tone}${expanded && active ? ' is-open' : ''}`}>
    <div className="portal-card-head">
      <span className={portalLogos[portal] ? 'portal-badge has-logo' : 'portal-badge'} aria-hidden="true">{portalLogos[portal] ? <img src={portalLogos[portal]} alt="" loading="lazy" /> : badge}</span>
      <div className="portal-card-title"><strong>{name}</strong><small>{description}</small></div>
      <label className="portal-switch"><input type="checkbox" role="switch" checked={active} onChange={(event) => onToggleActive(portal, event.target.checked)} aria-label={`Publicar no ${name}`} /><span aria-hidden="true" /></label>
    </div>
    <div className="portal-card-status">
      <span className={`portal-status portal-status-${tone}`}>{tone === 'ready' ? <Check size={12} /> : null}{status}</span>
      {active && <button type="button" className="portal-expand" aria-expanded={expanded} aria-controls={panelId} onClick={() => onToggleExpanded(portal)}>{expanded ? 'Recolher' : 'Configurar'}<ChevronDown size={14} /></button>}
    </div>
    {active && expanded && <div className="portal-card-body" id={panelId}>
      <div className="portal-fields">{children}</div>
      {missing.length > 0 && <div className="portal-missing"><strong>Para entrar no XML, falta preencher:</strong><ul>{missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}
    </div>}
  </article>
}

function PortalField({ label, required, hint, children }: { label: string; required: boolean; hint?: string; children: React.ReactNode }) {
  return <label className="admin-field portal-field"><span className="portal-field-label">{label}<em className={required ? 'is-required' : ''}>{required ? 'Obrigatório' : 'Opcional'}</em></span>{children}{hint && <small>{hint}</small>}</label>
}

/** Saudação conforme a hora do dia (visão geral do painel). */
function greeting(): string {
  const hour = new Date().getHours()
  return hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
}

function Metric({ label, value, icon, tone = '' }: { label: string; value: number | string; icon?: React.ReactNode; tone?: string }) {
  return <div className={`metric-card ${tone}`}><div className="metric-head"><span>{label}</span>{icon && <span className="metric-icon">{icon}</span>}</div><strong>{value}</strong><span className="metric-caption">em toda a carteira</span></div>
}

const portalNames: Record<IntegrationPortal, string> = { olx: 'Grupo OLX', wimoveis: 'Wimóveis', dfimoveis: 'DF Imóveis' }

function PortalTransmissions({ readOnly = false }: { readOnly?: boolean }) {
  const [selectedPortal, setSelectedPortal] = useState<IntegrationPortal | ''>('')
  const [searchedPortal, setSearchedPortal] = useState<IntegrationPortal | ''>('')
  const [listings, setListings] = useState<PortalListing[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [filters, setFilters] = useState({ ...emptyPropertySearch, level: '' })
  const [page, setPage] = useState(1)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const searchRequest = useRef(0)
  const portalRegions = useMemo(() => regionOptions((listings ?? []).map((row) => row.property)), [listings])
  const filteredRows = (listings ?? []).filter(({ property, integration }) =>
    matchesPropertySearch(property, filters) &&
    (!filters.level || (integration.nivel_destaque ?? 'basico') === filters.level),
  ).sort((left, right) => left.property.code.localeCompare(right.property.code, 'pt-BR'))
  useEffect(() => { setPage(1) }, [filters, listings])
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / 10))
  const currentPage = Math.min(page, pageCount)
  const paginatedRows = filteredRows.slice((currentPage - 1) * 10, currentPage * 10)
  const levelCounts = portalHighlightLevels.map(([level, label]) => [label, (listings ?? []).filter(({ integration }) => (integration.nivel_destaque ?? 'basico') === level).length] as const)

  function clearSearch() {
    searchRequest.current++
    setSelectedPortal(''); setSearchedPortal(''); setListings(null); setSearching(false)
    setFilters({ ...emptyPropertySearch, level: '' }); setError(''); setSuccess('')
  }
  async function runSearch(event: React.FormEvent) {
    event.preventDefault()
    if (!selectedPortal) { setError('Selecione um portal para pesquisar.'); return }
    const request = ++searchRequest.current
    setSearching(true); setError(''); setSuccess('')
    try {
      // Mantém a tela "Pesquisando imóveis..." visível por um instante, para não piscar em pesquisas rápidas.
      const [result] = await Promise.all([getPortalListings(selectedPortal), new Promise((resolve) => window.setTimeout(resolve, 800))])
      if (request !== searchRequest.current) return
      setListings(result)
      setSearchedPortal(selectedPortal)
      setFilters({ ...emptyPropertySearch, level: '' })
    } catch (reason) {
      if (request === searchRequest.current) setError(reason instanceof Error ? reason.message : 'Não foi possível consultar os imóveis do portal.')
    } finally {
      if (request === searchRequest.current) setSearching(false)
    }
  }

  async function changeLevel(integrationId: string, level: PortalHighlightLevel, label: string) {
    if (readOnly) return
    setSavingId(integrationId); setError(''); setSuccess('')
    try {
      await updatePortalHighlightLevel(integrationId, level)
      setListings((current) => current?.map((row) => row.integration.id === integrationId ? { ...row, integration: { ...row.integration, nivel_destaque: level } } : row) ?? current)
      setSuccess(`${label} atualizado.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar o nível do anúncio.')
    } finally {
      setSavingId('')
    }
  }

  return <section className="interaction-report-section">
    <div className="admin-page-heading"><div><span className="eyebrow gold">PORTAIS IMOBILIÁRIOS</span><h1>Portais</h1><p>Selecione um portal para consultar os imóveis vinculados a ele e definir o nível do anúncio. Todo imóvel entra como Básico.</p></div></div>
    {error && <div className="admin-alert error-alert">{error}<button onClick={() => setError('')} aria-label="Fechar"><X size={15} /></button></div>}
    {success && <div className="admin-alert success-alert">{success}<button onClick={() => setSuccess('')} aria-label="Fechar"><X size={15} /></button></div>}
    <div className="admin-panel listing-panel">
      {searching && createPortal(<div className="saving-overlay" role="status" aria-live="assertive" aria-busy="true"><div className="saving-dialog"><span className="saving-spinner" aria-hidden="true" /><strong>Pesquisando imóveis...</strong><p>Consultando os imóveis vinculados a {selectedPortal ? portalNames[selectedPortal] : 'este portal'}. Isso pode levar alguns instantes.</p><button type="button" className="button button-outline portal-cancel-search" onClick={() => { searchRequest.current++; setSearching(false) }}>Cancelar</button></div></div>, document.body)}
      <form className="admin-filters portal-search-form" onSubmit={(event) => void runSearch(event)}>
        <select required value={selectedPortal} onChange={(event) => setSelectedPortal(event.target.value as IntegrationPortal | '')} aria-label="Portal imobiliário"><option value="">Selecione o portal *</option>{(Object.keys(portalNames) as IntegrationPortal[]).map((portal) => <option key={portal} value={portal}>{portalNames[portal]}</option>)}</select>
        <button type="submit" className="button button-dark" disabled={searching}><Search size={15} />{searching ? 'Pesquisando...' : 'Pesquisar'}</button>
        {(selectedPortal || listings !== null || searching) && <button type="button" className="button button-outline portal-clear-button" onClick={clearSearch}><RotateCcw size={14} /> Limpar busca</button>}
      </form>
      {listings === null ? <div className="table-empty portal-search-hint">{searching ? 'Consultando imóveis...' : 'Selecione um portal e clique em Pesquisar para ver os imóveis vinculados.'}</div> : <>
        {listings.length > 0 && <FilterBox activeCount={[filters.name.trim(), filters.code.trim(), filters.region, filters.level].filter(Boolean).length} resultLabel={`Ver ${filteredRows.length} ${filteredRows.length === 1 ? 'imóvel' : 'imóveis'}`}><div className="admin-filters"><PropertySearchFields value={filters} onChange={(next) => setFilters((current) => ({ ...current, ...next }))} regions={portalRegions} /><select value={filters.level} onChange={(event) => setFilters((current) => ({ ...current, level: event.target.value }))} aria-label="Filtrar por nível"><option value="">Todos os níveis</option>{portalHighlightLevels.map(([level, label]) => <option key={level} value={level}>{label}</option>)}</select>{(hasPropertySearch(filters) || filters.level) && <button type="button" className="button button-outline portal-clear-button" onClick={() => setFilters({ ...emptyPropertySearch, level: '' })}><X size={14} /> Limpar filtros</button>}</div></FilterBox>}
        <div className="listing-count">{searchedPortal && portalNames[searchedPortal]}: {filteredRows.length} imóveis encontrados{listings.length > 0 && ` · ${levelCounts.map(([label, count]) => `${label}: ${count}`).join(' · ')}`}</div>
        <div className="table-scroll"><table className="property-table portal-table stack-on-mobile"><thead><tr><th>Imóvel</th><th>Situação no portal</th><th>Status do imóvel</th><th>Atualizado em</th><th>Nível do anúncio</th></tr></thead><tbody>
          {paginatedRows.map(({ property, integration }) => {
            const level = integration.nivel_destaque ?? 'basico'
            const missing = integration.portal === 'dfimoveis' ? dfImoveisMissingFields(property) : integration.portal === 'olx' ? vrsyncMissingFields(property) : wimoveisMissingFields(property)
            const feedNote = property.status !== 'PUBLICADO' ? 'Fora do feed: imóvel não publicado' : missing.length ? `Fora do feed: falta ${missing.join(', ')}` : 'No feed XML'
            return <tr key={integration.id}><td><div className="table-property"><Photo property={property} /><div><strong>{property.title}</strong><span>{property.code} · {property.type}</span></div></div></td><td data-label="Situação no portal">{feedNote}</td><td data-label="Status do imóvel">{statusNames[property.status]}</td><td data-label="Atualizado em">{new Date(integration.atualizado_em).toLocaleDateString('pt-BR')}</td><td data-label="Nível do anúncio"><select className="portal-level-select" title={readOnly ? 'Somente consulta' : undefined} aria-label={`Nível do anúncio de ${property.code} no ${portalNames[integration.portal]}`} value={level} disabled={readOnly || savingId === integration.id} onChange={(event) => void changeLevel(integration.id, event.target.value as PortalHighlightLevel, `${property.code} no ${portalNames[integration.portal]}`)}>{portalHighlightLevels.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td></tr>
          })}
          {!filteredRows.length && <tr><td colSpan={5}><div className="table-empty">{listings.length ? 'Nenhum imóvel encontrado com estes filtros.' : `Nenhum registro encontrado para ${searchedPortal ? portalNames[searchedPortal] : 'este portal'}.`}</div></td></tr>}
        </tbody></table></div>
        {filteredRows.length > 0 && <div className="report-pagination"><span>{`Exibindo ${(currentPage - 1) * 10 + 1}–${Math.min(currentPage * 10, filteredRows.length)} de ${filteredRows.length} imóveis`}</span><div><button type="button" className="button button-outline" aria-label="Página anterior" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} /> Anterior</button><span>Página {currentPage} de {pageCount}</span><button type="button" className="button button-outline" aria-label="Próxima página" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Próxima <ChevronRight size={15} /></button></div></div>}
      </>}
    </div>
  </section>
}

function PropertyTable({ properties, onEdit, onDelete, onStatus, readOnly = false, onView }: {
  properties: Property[]
  onEdit: (property: Property) => void
  onDelete: (property: Property) => void
  onStatus: (property: Property, status: PropertyStatus) => void
  /** Administrador consultivo: status só como etiqueta e um único botão que abre o detalhe. */
  readOnly?: boolean
  onView?: (property: Property) => void
}) {
  return <div className="table-scroll"><table className="property-table stack-on-mobile"><thead><tr><th>Imóvel</th><th>Região</th><th>Valor</th><th>Captador</th><th>Cadastro</th><th>Status</th><th aria-label="Ações" /></tr></thead><tbody>
    {properties.map((property) => <tr key={property.id}><td><div className={readOnly ? 'table-property is-clickable' : 'table-property'} onClick={readOnly ? () => onView?.(property) : undefined}><Photo property={property} /><div><strong>{property.title}</strong><span>{property.code} · {property.type}{property.exclusive && <em className="table-exclusive">Exclusividade</em>}</span></div></div></td><td data-label="Região">{property.neighborhood}<small>{property.city}</small></td><td data-label="Valor">{currency(property.sale_price ?? property.rent_price)}</td><td data-label="Captador">{property.captor?.name ?? '—'}</td><td data-label="Cadastro">{new Date(property.created_at).toLocaleDateString('pt-BR')}</td><td data-label="Status">{readOnly ? <span className={`status-select status-${property.status.toLowerCase()} status-readonly`}>{statusNames[property.status]}</span> : <select className={`status-select status-${property.status.toLowerCase()}`} value={property.status} onChange={(event) => onStatus(property, event.target.value as PropertyStatus)} aria-label={`Status de ${property.code}`}>{statuses.map((status) => <option key={status} value={status}>{statusNames[status]}</option>)}</select>}</td><td><div className="table-actions">{readOnly ? <button className="icon-button" onClick={() => onView?.(property)} aria-label={`Ver detalhes de ${property.code}`} title="Ver detalhes"><ArrowUpRight size={16} /></button> : <><button className="icon-button" onClick={() => onEdit(property)} aria-label="Editar"><ArrowUpRight size={16} /></button><button className="icon-button danger" onClick={() => onDelete(property)} aria-label="Excluir"><Trash2 size={16} /></button></>}</div></td></tr>)}
    {!properties.length && <tr><td colSpan={7}><div className="table-empty">Nenhum imóvel encontrado.</div></td></tr>}
  </tbody></table></div>
}

export default function App() {
  const { pathname, search } = useLocation()
  useRevealOnScroll()
  // Guarda a origem da visita (?origem=youtube) para registrar junto com o contato ou o clique no WhatsApp.
  useEffect(() => { captureVisitOrigin(search) }, [search])
  const isPublicPage = !pathname.startsWith('/admin')
  return <><ScrollManager /><Routes><Route path="/" element={<HomePage />} /><Route path="/imoveis" element={<ResultsPage />} /><Route path="/imoveis/:id" element={<DetailPage />} /><Route path="/privacidade" element={<PrivacyPage />} /><Route path="/admin/*" element={<AdminPage />} /><Route path="*" element={<HomePage />} /></Routes>{isPublicPage && <SocialLinks className="social-floating-links" />}<ConfirmDialogHost /><AppStatus /><InstallBanner /></>
}
