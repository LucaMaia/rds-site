/**
 * Visual premium da área pública (dez/2026).
 * Para voltar ao visual anterior: git checkout versao-antes-visual-premium -- src
 * (ou reverter os commits "Visual premium").
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowUpRight, ChevronLeft, ChevronRight, Hand, MapPin } from 'lucide-react'
import type { Property } from '../types'

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

/** true enquanto a tela for de celular (até 760 px). A vitrine 3D não aparece no celular. */
export function useIsMobile(): boolean {
  const query = '(max-width: 760px)'
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setMobile(list.matches)
    update()
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [])
  return mobile
}

/** Revela com animação os elementos marcados com data-reveal quando entram na tela. */
export function useRevealOnScroll() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) return
    const root = document.documentElement
    root.classList.add('motion-ready')
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-revealed')
        observer.unobserve(entry.target)
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
    const watched = new WeakSet<Element>()
    const scan = () => document.querySelectorAll('[data-reveal]:not(.is-revealed)').forEach((element) => {
      if (watched.has(element)) return
      watched.add(element)
      observer.observe(element)
    })
    scan()
    // O conteúdo chega depois (imóveis carregados do banco): observa novos elementos.
    const mutations = new MutationObserver(scan)
    mutations.observe(document.body, { childList: true, subtree: true })
    return () => { observer.disconnect(); mutations.disconnect() }
  }, [pathname])
}

/** Cabeçalho transparente sobre a foto da capa; fica sólido ao rolar. */
export function useHeaderScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > threshold)
  useEffect(() => {
    let frame = 0
    const update = () => { frame = 0; setScrolled(window.scrollY > threshold) }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [threshold])
  return scrolled
}

/** Inclinação 3D leve que segue o mouse (só em computador com mouse). */
export function tiltHandlers(strength = 7) {
  return {
    onPointerMove(event: React.PointerEvent<HTMLElement>) {
      if (event.pointerType !== 'mouse' || !finePointer() || prefersReducedMotion()) return
      const element = event.currentTarget
      const rect = element.getBoundingClientRect()
      const x = (event.clientX - rect.left) / rect.width
      const y = (event.clientY - rect.top) / rect.height
      element.style.setProperty('--tilt-x', `${((0.5 - y) * strength).toFixed(2)}deg`)
      element.style.setProperty('--tilt-y', `${((x - 0.5) * strength).toFixed(2)}deg`)
      element.style.setProperty('--glare-x', `${(x * 100).toFixed(1)}%`)
      element.style.setProperty('--glare-y', `${(y * 100).toFixed(1)}%`)
      element.classList.add('is-tilting')
    },
    onPointerLeave(event: React.PointerEvent<HTMLElement>) {
      const element = event.currentTarget
      element.classList.remove('is-tilting')
      element.style.removeProperty('--tilt-x')
      element.style.removeProperty('--tilt-y')
    },
  }
}

/** Número que conta de 0 até o valor quando aparece na tela. */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0))
  useEffect(() => {
    if (prefersReducedMotion() || !ref.current || !('IntersectionObserver' in window)) { setShown(value); return }
    let frame = 0
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      const start = performance.now()
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / 1400)
        setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))))
        if (progress < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }, { threshold: 0.4 })
    observer.observe(ref.current)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [value])
  return <span ref={ref}>{shown}</span>
}

/** Faixa de números reais do acervo, logo abaixo da busca. */
export function StatsStrip({ properties, regionCount }: { properties: Property[]; regionCount: number }) {
  if (!properties.length) return null
  const forSale = properties.filter((property) => property.purpose !== 'ALUGUEL').length
  const forRent = properties.filter((property) => property.purpose !== 'VENDA').length
  const items = [
    { value: properties.length, label: 'imóveis disponíveis' },
    { value: regionCount, label: 'regiões com imóveis' },
    { value: forSale, label: 'à venda' },
    { value: forRent, label: 'para alugar' },
  ].filter((item) => item.value > 0)
  return <div className="premium-stats" data-reveal>
    {items.map((item) => <div key={item.label} className="premium-stat"><strong><CountUp value={item.value} /></strong><span>{item.label}</span></div>)}
  </div>
}

function coverOf(property: Property) {
  return property.property_images?.find((image) => image.is_cover)?.url ?? property.property_images?.[0]?.url ?? null
}

function priceOf(property: Property) {
  const value = property.sale_price ?? property.rent_price
  if (value == null) return null
  const text = value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
  return property.sale_price == null ? `${text}/mês` : text
}

const mod = (value: number, size: number) => ((value % size) + size) % size
/** Ângulo entre -180 e 180 graus. */
const wrapAngle = (angle: number) => mod(angle + 180, 360) - 180

/**
 * Carrossel 3D com TODOS os imóveis: um anel de cards girando sozinho.
 * O anel tem poucos cards (no máximo 8); quando um card passa por trás, ele troca de imóvel,
 * então a cada volta aparecem imóveis novos até passar por todos.
 * O visitante arrasta para girar (mouse ou dedo), usa as setas ou o teclado, e clica no card da frente para abrir.
 */
export function Showcase3D({ properties, variant }: { properties: Property[]; variant: 'hero' | 'section' }) {
  const navigate = useNavigate()
  const items = properties.filter((property) => coverOf(property))
  const total = items.length
  // 8 cards no anel; com menos de 16 imóveis, metade deles (para nunca repetir imóvel na tela).
  const ringSize = 8
  const slots = total <= ringSize ? total : total < ringSize * 2 ? Math.floor(total / 2) : ringSize
  const step = slots ? 360 / slots : 0

  const stageRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef<Array<HTMLAnchorElement | null>>([])
  const motion = useRef({ rot: 0, velocity: 0, target: null as number | null, dragging: false, moved: 0, lastX: 0, lastT: 0, hover: false, visible: false, holdUntil: 0, radius: 260 })
  const [view, setView] = useState({ indexes: [] as number[], front: 0 })

  useEffect(() => {
    if (!slots) return
    const state = motion.current
    const stage = stageRef.current
    const reduced = prefersReducedMotion()
    let frame = 0
    let last = performance.now()
    let signature = ''

    const measure = () => {
      const card = cardRefs.current[0]
      const width = card?.offsetWidth || 170
      // Raio para os cards ficarem lado a lado no anel, com um respiro entre eles.
      state.radius = Math.round((width / 2) / Math.tan(Math.PI / Math.max(slots, 3)) * 1.08)
    }
    measure()
    window.addEventListener('resize', measure)

    const visibility = new IntersectionObserver(([entry]) => { state.visible = entry.isIntersecting })
    if (stage) visibility.observe(stage)

    const render = () => {
      if (ringRef.current) ringRef.current.style.transform = `translateZ(${-state.radius}px) rotateY(${state.rot}deg)`
      const indexes: number[] = []
      let front = 0
      let best = -2
      for (let slot = 0; slot < slots; slot++) {
        const world = slot * step + state.rot
        const facing = Math.cos(wrapAngle(world) * Math.PI / 180)
        // Cada vez que o card passa por trás (180°), ele pula para o próximo grupo de imóveis.
        const lap = Math.floor((world + 180) / 360)
        indexes.push(total <= slots ? slot : mod(slot - lap * slots, total))
        if (facing > best) { best = facing; front = slot }
        const card = cardRefs.current[slot]
        if (card) {
          card.style.transform = `rotateY(${slot * step}deg) translateZ(${state.radius}px)`
          const light = (facing + 1) / 2
          card.style.opacity = String(0.18 + 0.82 * Math.pow(light, 1.6))
          card.style.filter = `brightness(${(0.55 + 0.45 * light).toFixed(3)})`
          card.style.pointerEvents = facing > 0.2 ? 'auto' : 'none'
          card.tabIndex = -1
        }
      }
      const next = `${indexes.join(',')}|${front}`
      if (next !== signature) { signature = next; setView({ indexes, front }) }
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (state.visible && !document.hidden) {
        if (state.dragging) {
          // a posição vem do arraste
        } else if (state.target != null) {
          const diff = state.target - state.rot
          state.rot += diff * Math.min(1, dt * 7)
          if (Math.abs(diff) < 0.05) { state.rot = state.target; state.target = null }
        } else if (Math.abs(state.velocity) > 1) {
          state.rot += state.velocity * dt
          state.velocity *= Math.pow(0.04, dt)
        } else if (!reduced && !state.hover && now > state.holdUntil) {
          state.rot -= 7 * dt
        }
        render()
      }
      frame = requestAnimationFrame(tick)
    }
    render()
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); visibility.disconnect(); window.removeEventListener('resize', measure) }
  }, [slots, step, total])

  if (slots < 3) return null

  const state = motion.current
  const hold = () => { state.holdUntil = performance.now() + 5000 }
  /** Gira até o card indicado ficar de frente. */
  const bringToFront = (slot: number) => {
    const world = wrapAngle(slot * step + state.rot)
    state.velocity = 0
    state.target = state.rot - world
    hold()
  }
  const move = (direction: 1 | -1) => {
    const base = state.target ?? state.rot
    const aligned = base - wrapAngle(view.front * step + base)
    state.velocity = 0
    state.target = aligned - direction * step
    hold()
  }

  const frontProperty = items[view.indexes[view.front] ?? 0]
  return <div className={`showcase-3d showcase-3d-${variant}`}>
    <div
      ref={stageRef}
      className="showcase-stage"
      tabIndex={0}
      role="region"
      aria-roledescription="carrossel"
      aria-label={`Vitrine 3D com ${total} imóveis. Use as setas do teclado para girar.`}
      onMouseEnter={() => { state.hover = true }}
      onMouseLeave={() => { state.hover = false }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') { event.preventDefault(); move(1) }
        if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1) }
        if (event.key === 'Enter' && frontProperty) navigate(`/imoveis/${frontProperty.id}`)
      }}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return
        state.dragging = true
        state.moved = 0
        state.target = null
        state.velocity = 0
        state.lastX = event.clientX
        state.lastT = performance.now()
      }}
      onPointerMove={(event) => {
        if (!state.dragging) return
        const now = performance.now()
        const dx = event.clientX - state.lastX
        state.moved += Math.abs(dx)
        if (state.moved > 6 && !event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId)
        const delta = dx * 0.32
        state.rot += delta
        state.velocity = delta / Math.max(0.008, (now - state.lastT) / 1000)
        state.lastX = event.clientX
        state.lastT = now
      }}
      onPointerUp={() => { state.dragging = false; if (performance.now() - state.lastT > 80) state.velocity = 0; state.velocity = Math.max(-500, Math.min(500, state.velocity)); hold() }}
      onPointerCancel={() => { state.dragging = false; state.velocity = 0 }}
    >
      <div className="showcase-tilt">
      <div className="showcase-ring" ref={ringRef}>
        {Array.from({ length: slots }, (_, slot) => {
          const property = items[view.indexes[slot] ?? slot]
          if (!property) return null
          const isFront = slot === view.front
          return <Link
            key={slot}
            ref={(element) => { cardRefs.current[slot] = element }}
            to={`/imoveis/${property.id}`}
            className={`ring-card${isFront ? ' is-front' : ''}`}
            draggable={false}
            aria-hidden={!isFront}
            onClickCapture={(event) => {
              if (state.moved > 6) { event.preventDefault(); return }
              if (!isFront) { event.preventDefault(); bringToFront(slot) }
            }}
          >
            <img src={coverOf(property)!} alt={isFront ? property.title : ''} loading="lazy" decoding="async" draggable={false} />
            <span className="ring-card-copy"><small>{property.neighborhood || property.city}</small><em>{priceOf(property)}</em></span>
          </Link>
        })}
      </div>
      </div>
    </div>
    {frontProperty && <div className="showcase-caption" aria-live="polite">
      <button type="button" className="showcase-nav" aria-label="Imóvel anterior" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
      <div className="showcase-caption-copy">
        <span className="showcase-count">Imóvel {(view.indexes[view.front] ?? 0) + 1} de {total} · <MapPin size={11} />{frontProperty.neighborhood || frontProperty.city}</span>
        <strong>{frontProperty.title}</strong>
        <span className="showcase-caption-meta">{priceOf(frontProperty) && <em>{priceOf(frontProperty)}</em>}<Link to={`/imoveis/${frontProperty.id}`}>Ver imóvel <ArrowUpRight size={14} /></Link></span>
      </div>
      <button type="button" className="showcase-nav" aria-label="Próximo imóvel" onClick={() => move(1)}><ChevronRight size={18} /></button>
    </div>}
    <span className="showcase-hint"><Hand size={13} /> Arraste para girar · clique para ver</span>
  </div>
}

/** Faixa com os nomes das regiões passando devagar. */
export function RegionMarquee({ regions }: { regions: string[] }) {
  if (!regions.length) return null
  const row = <div className="marquee-row" aria-hidden="true">{regions.map((region) => <Link key={region} to={`/imoveis?q=${encodeURIComponent(region)}`} tabIndex={-1}>{region}<span>✦</span></Link>)}</div>
  return <div className="region-marquee" aria-hidden="true"><div className="marquee-track">{row}{row}</div></div>
}
