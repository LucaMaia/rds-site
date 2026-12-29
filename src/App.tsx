import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Route, Routes, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, Bath, BedDouble, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, CircleUserRound, DoorOpen, KeyRound, Filter, Home, Instagram, MapPin, Menu, MessageCircle, Play, Rotate3d, Search, SlidersHorizontal, Square, X } from 'lucide-react'
import { AppStatus, InstallAppButton, InstallBanner } from './components/AppInstall'
import { PropertyShare } from './components/PropertyShare'
import { getAdminProperties, getPublicProperties, getSiteSettings, sendPropertyInquiry, trackPropertyWhatsAppClick } from './lib/data'
import { currency, whatsappContactUrl, whatsappUrl, youtubeEmbed, youtubeReferrerPolicy } from './lib/format'
import { ConfirmDialogHost } from './components/ConfirmDialog'
import { captureVisitOrigin } from './lib/visitOrigin'
import { recordPageView, recordPropertyView, recordSearch } from './lib/siteEvents'
import type { SiteSearch } from './lib/siteEvents'
import { RegionMarquee, Showcase3D, StatsStrip, tiltHandlers, useHeaderScrolled, useIsMobile, useRevealOnScroll } from './components/Premium'
import { WatermarkOverlay, watermarkOf } from './components/Watermark'
import { SizedPhoto } from './components/SizedPhoto'
import { propertyFeatureGroups, propertyTypes, statusNames, imageFallback, SiteLogo, Photo, Loading } from './shared'
import type { Property } from './types'

const regions = ['Guará', 'Águas Claras', 'Asa Sul', 'Asa Norte', 'Sudoeste', 'Noroeste', 'Lago Sul', 'Lago Norte', 'Taguatinga', 'Ceilândia', 'Samambaia', 'Vicente Pires', 'Park Sul', 'Jardim Botânico', 'Park Way', 'Sobradinho', 'Valparaíso', 'Cidade Ocidental', 'Planaltina', 'Paranoá', 'Itapoã', 'São Sebastião', 'Santa Maria', 'Recanto das Emas']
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


/** Depois de uma publicação, uma aba antiga pode pedir um arquivo que não existe mais: recarrega uma única vez. */
function reloadOnce(reason: unknown): never {
  const key = 'rds:recarregou'
  if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); window.location.reload() }
  throw reason
}
// O painel só é baixado por quem abre /admin: o site público fica mais leve no celular.
const AdminPage = lazy(() => import('./AdminPage').then((module) => { sessionStorage.removeItem('rds:recarregou'); return module }, reloadOnce))
// Link do proprietário (Central de Acompanhamento): carregado só por quem abre o link.
const OwnerTrackingPage = lazy(() => import('./OwnerTracking').then((module) => { sessionStorage.removeItem('rds:recarregou'); return module }, reloadOnce))
// Planos e assinatura: carregados só quando abertos.
const PlansPage = lazy(() => import('./PlansPage').then((module) => ({ default: module.PlansPage }), reloadOnce))
const SignupPage = lazy(() => import('./PlansPage').then((module) => ({ default: module.SignupPage }), reloadOnce))
// Passeio 3D do imóvel: carregado só quando a pessoa abre (não pesa no detalhe).
const PropertyTour3D = lazy(() => import('./components/PropertyTour3D').then((module) => ({ default: module.PropertyTour3D }), reloadOnce))

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()
  const scrolled = useHeaderScrolled()
  // Na página inicial o cabeçalho fica transparente sobre a foto até a pessoa rolar a página.
  const overHero = pathname === '/' && !scrolled && !menuOpen
  return <><header className={`site-header${overHero ? ' is-over-hero' : ''}${scrolled ? ' is-scrolled' : ''}`}>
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
      <Link to="/planos" onClick={() => setMenuOpen(false)}>Para imobiliárias</Link>
      <Link className="admin-link" to="/admin">Acesso Restrito <ArrowUpRight size={14} /></Link>
      <InstallAppButton className="nav-install-app" />
      <SocialLinks className="social-nav-links" />
    </nav>
  </header>
  {/* Fora do cabeçalho: dentro dele (que tem desfoque) a barra não ficaria presa ao rodapé da tela. */}
  <SiteTabBar /></>
}

/** Atalhos fixos embaixo, só no celular (CSS): no app instalado não há barra nem botão de voltar do navegador. */
function SiteTabBar() {
  const { pathname, hash } = useLocation()
  const items: Array<[string, string, React.ReactNode, boolean]> = [
    ['/', 'Início', <Home size={20} />, pathname === '/' && !['#regioes', '#contato'].includes(hash)],
    ['/imoveis', 'Imóveis', <Search size={20} />, pathname.startsWith('/imoveis')],
    ['/#regioes', 'Regiões', <MapPin size={20} />, pathname === '/' && hash === '#regioes'],
    ['/#contato', 'Contato', <MessageCircle size={20} />, hash === '#contato'],
    ['/admin', 'Equipe', <KeyRound size={20} />, false],
  ]
  return <nav className="site-tabbar" aria-label="Atalhos do site">{items.map(([to, label, icon, active]) => <Link key={to} to={to} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>{icon}<span>{label}</span></Link>)}</nav>
}

/** Arrastar o dedo para os lados troca a foto. Devolve true no clique logo após um arraste (para não abrir a foto ampliada). */
function useSwipe(onSwipe: (direction: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  return {
    handlers: {
      onTouchStart: (event: React.TouchEvent) => { const touch = event.touches[0]; start.current = { x: touch.clientX, y: touch.clientY }; swiped.current = false },
      onTouchEnd: (event: React.TouchEvent) => {
        const from = start.current; start.current = null
        if (!from) return
        const touch = event.changedTouches[0], dx = touch.clientX - from.x, dy = touch.clientY - from.y
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped.current = true; onSwipe(dx < 0 ? 1 : -1) }
      },
    },
    wasSwipe: () => { const value = swiped.current; swiped.current = false; return value },
  }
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
      <li><strong>Páginas visitadas:</strong> contamos cada página aberta no site, com data, hora, tipo de aparelho e site de origem, para saber quantas pessoas nos visitam. Para distinguir visitantes, guardamos no seu navegador um segundo código aleatório, que não identifica você e pode ser apagado limpando os dados do site. Esses registros não têm nome, contato nem endereço IP e são apagados do nosso banco após 400 dias. O sinal “não rastrear” também desativa essa contagem.</li>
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




const propertyInquiryWhatsAppRecipient = '+55 61 99944 9411'

function PropertyCard({ property, photoSizes = '(max-width: 760px) 333px, 420px' }: { property: Property; photoSizes?: string }) {
  const sale = property.sale_price != null ? currency(property.sale_price) : null
  const rent = property.rent_price != null ? currency(property.rent_price) : null
  return <article className="property-card" data-reveal {...tiltHandlers(6)}>
    <span className="card-glare" aria-hidden="true" />
    <Link to={`/imoveis/${property.id}`} className="card-photo-wrap">
      <Photo property={property} className="card-photo" sizes={photoSizes} />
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
        <div className="region-grid">{regionCards.map(({ region, count, photo, watermark }, index) => <Link key={region} to={`/imoveis?q=${encodeURIComponent(region)}`} className="region-tile" data-reveal style={{ ['--reveal-delay' as string]: `${(index % 3) * 70}ms` }}>{photo && <SizedPhoto url={photo} sizes="(max-width: 760px) 160px, 300px" className="region-photo" />}<WatermarkOverlay settings={watermark} /><span>{count ? `${count} IMÓVEIS` : `DF · ${String(index + 1).padStart(2, '0')}`}</span><strong>{region}</strong><ArrowUpRight size={18} /></Link>)}</div>
      </section>
      <section className="editorial section" id="sobre"><div className="editorial-image" data-reveal><img src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=85" alt="Sala ampla com luz natural" loading="lazy" /><div className="editorial-badge" aria-hidden="true"><strong>RD&amp;S</strong><span>Curadoria de imóveis<br />em Brasília e Goiás</span></div></div><div className="editorial-copy" data-reveal><span className="eyebrow gold">MAIS DO QUE UM IMÓVEL</span><h2>Seu próximo capítulo começa com um <em>endereço.</em></h2><p>Acreditamos que encontrar um imóvel é encontrar um jeito de viver. Por isso, cada espaço da nossa curadoria é escolhido com atenção aos detalhes, à localização e às possibilidades que ele oferece.</p><Link to="/imoveis" className="button button-outline">Encontre seu lugar <ArrowRight size={16} /></Link></div></section>
      <section className="plans-cta" data-reveal aria-labelledby="plans-cta-title"><div><span className="eyebrow">PARA IMOBILIÁRIAS E CORRETORES</span><h2 id="plans-cta-title">Anuncie seus imóveis com a<br /><em>estrutura da RDS.</em></h2><p>Cadastre a sua carteira, acompanhe os contatos de cada imóvel e mostre resultados ao proprietário. Conheça os planos.</p></div><Link className="button button-gold" to="/planos">Ver os planos <ArrowRight size={16} /></Link></section>
      <section className="contact-banner"><div className="contact-banner-inner" data-reveal><span className="eyebrow">ESTAMOS AQUI PARA AJUDAR</span><h2>O próximo passo é seu.</h2><p>Conte para a gente o que procura. Vamos encontrar juntos.</p><div className="contact-banner-actions">{contactSettings.whatsapp && <a className="button button-gold" href={whatsappContactUrl(contactSettings.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle size={16} />Falar no WhatsApp</a>}<Link className="button button-ghost-light" to="/imoveis">Ver todos os imóveis <ArrowRight size={16} /></Link></div></div></section>
    </main>
    <Footer />
  </>
}

// Celular: a lista vem em partes, e voltar de um imóvel devolve a pessoa ao mesmo ponto da lista.
const RESULTS_STEP = 12
let resultsMemory: { search: string; limit: number; y: number; sort: string; filters: { type: string; state: string; neighborhood: string } } | null = null

function ResultsPage() {
  const { search: locationSearch } = useLocation()
  const navigationType = useNavigationType()
  const isMobile = useIsMobile()
  const [memory] = useState(() => navigationType === 'POP' && resultsMemory?.search === locationSearch ? resultsMemory : null)
  const [limit, setLimit] = useState(memory?.limit ?? RESULTS_STEP)
  const [searchParams, setSearchParams] = useSearchParams()
  const [properties, setProperties] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(() => !window.matchMedia('(max-width: 760px)').matches)
  const query = searchParams.get('q') ?? ''
  const purpose = searchParams.get('finalidade') ?? ''
  const [sort, setSort] = useState(memory?.sort ?? 'recentes')
  const [filters, setFilters] = useState(memory?.filters ?? { type: searchParams.get('tipo') ?? '', state: '', neighborhood: '' })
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
  const listKey = JSON.stringify([query, purpose, filters, sort])
  const lastListKey = useRef(listKey)
  useEffect(() => { if (lastListKey.current !== listKey) { lastListKey.current = listKey; setLimit(RESULTS_STEP) } }, [listKey])
  const listState = useRef({ search: locationSearch, limit, sort, filters })
  listState.current = { search: locationSearch, limit, sort, filters }
  useEffect(() => {
    // Guarda ao tocar em um link: depois disso a página já rolou para o topo.
    const remember = () => { resultsMemory = { ...listState.current, y: window.scrollY } }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [])
  useEffect(() => {
    if (!memory || loading) return
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, memory.y)))
    return () => cancelAnimationFrame(frame)
  }, [memory, loading])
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
        {loading ? <Loading message="Buscando imóveis" /> : results.length ? isMobile ? <><div className="results-list">{results.slice(0, limit).map((property) => <PropertyCard key={property.id} property={property} photoSizes="130px" />)}</div>{results.length > limit && <button type="button" className="button button-outline results-more" onClick={() => setLimit(limit + RESULTS_STEP)}>Mostrar mais imóveis <span>{limit} de {results.length}</span></button>}</> : <PropertyCarousel properties={results} desktopGrid /> : <div className="empty-state"><Search size={28} /><h3>Nenhum imóvel encontrado</h3><p>Tente ajustar ou limpar os filtros para ampliar sua busca.</p><button className="button button-outline" onClick={clearFilters}>Limpar filtros</button></div>}
      </section>
    </div>
  </main><Footer /></>
}

function DetailPage() {
  const { id = '' } = useParams()
  // Modo consulta: aberto pela listagem do painel (administrador consultivo). Só leitura: sem formulário de contato,
  // sem a janela automática e sem registrar clique no WhatsApp; "Voltar" devolve à listagem com os filtros.
  const location = useLocation()
  const navigate = useNavigate()
  const swipeTarget = useRef<(direction: number) => void>(() => undefined)
  const swipe = useSwipe((direction) => swipeTarget.current(direction))
  const fromAdmin = typeof (location.state as { fromAdmin?: unknown } | null)?.fromAdmin === 'string' && ((location.state as { fromAdmin: string }).fromAdmin).startsWith('/admin') ? (location.state as { fromAdmin: string }).fromAdmin : ''
  const [property, setProperty] = useState<Property | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [settingsError, setSettingsError] = useState('')
  const [settings, setSettings] = useState({ company_name: 'RDS Imóveis', whatsapp: '', contact_email: '', instagram_url: '' })
  const [photo, setPhoto] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const [tour, setTour] = useState(false)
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
  swipeTarget.current = shiftPhoto
  // Veio da lista do site: voltar pelo histórico devolve a lista no mesmo ponto e com os mesmos filtros.
  const cameFromList = location.key !== 'default' && !fromAdmin
  const detailFeatureGroups = [
    ...propertyFeatureGroups.map(([label, key]) => ({ label, items: property[key] ?? [] })),
    ...(property.social_balcony ? [{ label: 'Área social', items: ['Sacada ou varanda na área social'] }] : []),
  ].filter((group) => group.items.length > 0)
  const groupedFeatureNames = new Set(detailFeatureGroups.flatMap((group) => group.items))
  const otherFeatures = property.features.filter((feature) => !groupedFeatureNames.has(feature))
  const hasVideo = Boolean(property.property_videos?.some((video) => youtubeEmbed(video.url)))
  return <><Header /><main className="detail-page">
    <div className="detail-topline">{fromAdmin ? <Link to={fromAdmin}><ArrowLeft size={15} /> Voltar à listagem</Link> : <Link to="/imoveis" onClick={(event) => { if (cameFromList) { event.preventDefault(); navigate(-1) } }}><ArrowLeft size={15} /> {cameFromList ? 'Voltar' : 'Ver todos os imóveis'}</Link>}<span>{property.code}{fromAdmin ? ` · ${statusNames[property.status]}` : ''}</span></div>
    <div className="gallery">
      <div className={watermark?.position === 'bottom_right' ? 'gallery-main-wrap count-left' : 'gallery-main-wrap'}>
        <button className="gallery-main" {...swipe.handlers} onClick={() => { if (!swipe.wasSwipe()) setLightbox(true) }} aria-label="Ampliar foto"><SizedPhoto url={images[photo].url} sizes="(max-width: 760px) 333px, 1200px" full eager alt={`${property.title} — foto ${photo + 1}`} /><WatermarkOverlay settings={watermark} /></button>
        <div className="gallery-badges">
          <span className="gallery-count">{photo + 1} / {images.length} <ArrowUpRight size={14} /></span>
          {(property.property_images?.length ?? 0) >= 2 && <button type="button" className="gallery-tour-button" onClick={() => setTour(true)}><Rotate3d size={13} /> Passeio 3D</button>}
          {hasVideo && <button type="button" className="gallery-video-button" onClick={() => document.getElementById('video-do-imovel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Play size={13} fill="currentColor" /> Ver vídeo</button>}
        </div>
      </div>
      <div className="gallery-thumbs">{images.slice(0, 4).map((image, index) => <button key={image.id} className={index === photo ? 'thumb active' : 'thumb'} onClick={() => setPhoto(index)}><SizedPhoto url={image.url} sizes="(max-width: 760px) 80px, 300px" alt={`Miniatura ${index + 1}`} /><WatermarkOverlay settings={watermark} /></button>)}{images.length > 4 && <button className="more-photos" onClick={() => setLightbox(true)}>+{images.length - 4}<span>fotos</span></button>}</div>
    </div>
    <div className="detail-grid">
      <article className="detail-main">
        <span className="eyebrow gold">{property.type} <span>·</span> {property.neighborhood}, {property.city}</span>
        <h1>{property.title}</h1>
        <PropertyShare id={property.id} title={property.title} cover={images[0]?.url} />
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
        {hasVideo && <div className="detail-section" id="video-do-imovel"><h2>Conheça por vídeo</h2><div className="video-grid">{(property.property_videos ?? []).map((video) => { const embed = youtubeEmbed(video.url); return embed ? <iframe key={video.id} src={embed} title={`Vídeo de ${property.title}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerPolicy={youtubeReferrerPolicy} allowFullScreen /> : null })}</div></div>}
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
    {/* Celular: preço e WhatsApp sempre à mão (no computador o cartão de contato já acompanha a página). */}
    {!fromAdmin && contactPhone && <div className="detail-contact-bar"><div><strong>{currency(property.sale_price ?? property.rent_price)}</strong><span>{property.sale_price != null ? 'Venda' : property.rent_price != null ? 'Aluguel por mês' : property.code}</span></div><a className="button button-dark" href={whatsappUrl(contactPhone, property.code)} target="_blank" rel="noreferrer" onClick={trackWhatsAppClick}><MessageCircle size={16} /> WhatsApp</a></div>}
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
    {tour && <Suspense fallback={null}><PropertyTour3D images={images} title={property.title} watermark={watermark} start={photo} onClose={() => setTour(false)} /></Suspense>}
    {lightbox && <div className="lightbox" role="dialog" aria-modal="true" aria-label="Galeria de fotos"><button className="lightbox-close" onClick={() => setLightbox(false)} aria-label="Fechar"><X /></button><button className="lightbox-arrow prev" onClick={() => shiftPhoto(-1)} aria-label="Foto anterior"><ChevronLeft /></button><div className="lightbox-photo" {...swipe.handlers}><img src={images[photo].url} alt={property.title} /><WatermarkOverlay settings={watermark} /></div><button className="lightbox-arrow next" onClick={() => shiftPhoto(1)} aria-label="Próxima foto"><ChevronRight /></button><span>{photo + 1} / {images.length}</span></div>}
  </main><Footer /></>
}

export default function App() {
  const { pathname, search } = useLocation()
  useRevealOnScroll()
  // Guarda a origem da visita (?origem=youtube) para registrar junto com o contato ou o clique no WhatsApp.
  useEffect(() => { captureVisitOrigin(search) }, [search])
  // Métricas / Site: cada página aberta conta um acesso (depois de guardar a origem, para registrá-la junto).
  useEffect(() => { recordPageView(pathname) }, [pathname])
  const isOwnerPage = pathname.startsWith('/acompanhamento/')
  const isPublicPage = !pathname.startsWith('/admin') && !isOwnerPage
  return <><ScrollManager /><Routes><Route path="/" element={<HomePage />} /><Route path="/imoveis" element={<ResultsPage />} /><Route path="/imoveis/:id" element={<DetailPage />} /><Route path="/privacidade" element={<PrivacyPage />} /><Route path="/planos" element={<><Header /><Suspense fallback={<Loading message="Carregando os planos" />}><PlansPage /></Suspense><Footer /></>} /><Route path="/planos/assinar" element={<><Header /><Suspense fallback={<Loading message="Abrindo a assinatura" />}><SignupPage /></Suspense><Footer /></>} /><Route path="/acompanhamento/:token" element={<Suspense fallback={<Loading message="Abrindo o acompanhamento" />}><OwnerTrackingPage /></Suspense>} /><Route path="/admin/*" element={<Suspense fallback={<Loading message="Abrindo o painel" />}><AdminPage /></Suspense>} /><Route path="*" element={<HomePage />} /></Routes>{isPublicPage && <SocialLinks className="social-floating-links" />}<ConfirmDialogHost /><AppStatus />{!isOwnerPage && <InstallBanner />}</>
}
