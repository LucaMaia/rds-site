/**
 * Visual premium da área pública (dez/2026).
 * Para voltar ao visual anterior: git checkout versao-antes-visual-premium -- src
 * (ou reverter os commits "Visual premium").
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, MapPin } from 'lucide-react'
import type { Property } from '../types'

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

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

/** Vitrine 3D na capa: até 3 imóveis em destaque empilhados em perspectiva, acompanhando o mouse. */
export function HeroShowcase({ properties }: { properties: Property[] }) {
  const stageRef = useRef<HTMLDivElement>(null)
  const items = properties.filter((property) => coverOf(property)).slice(0, 3)
  useEffect(() => {
    const hero = stageRef.current?.closest('.hero')
    if (!hero || !finePointer() || prefersReducedMotion()) return
    let frame = 0
    const onMove = (event: Event) => {
      const pointer = event as PointerEvent
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const rect = hero.getBoundingClientRect()
        const x = (pointer.clientX - rect.left) / rect.width - 0.5
        const y = (pointer.clientY - rect.top) / rect.height - 0.5
        stageRef.current?.style.setProperty('--px', x.toFixed(3))
        stageRef.current?.style.setProperty('--py', y.toFixed(3))
      })
    }
    hero.addEventListener('pointermove', onMove)
    return () => { hero.removeEventListener('pointermove', onMove); cancelAnimationFrame(frame) }
  }, [items.length])
  if (!items.length) return null
  return <div className="hero-showcase" ref={stageRef} aria-label="Imóveis em destaque">
    {items.map((property, index) => <Link key={property.id} to={`/imoveis/${property.id}`} className={`showcase-card showcase-card-${index}`}>
      <img src={coverOf(property)!} alt={property.title} loading={index ? 'lazy' : 'eager'} decoding="async" />
      <span className="showcase-copy">
        <small><MapPin size={11} />{property.neighborhood || property.city}</small>
        <strong>{property.title}</strong>
        {priceOf(property) && <em>{priceOf(property)}</em>}
      </span>
      <ArrowUpRight className="showcase-arrow" size={16} />
    </Link>)}
  </div>
}

/** Faixa com os nomes das regiões passando devagar. */
export function RegionMarquee({ regions }: { regions: string[] }) {
  if (!regions.length) return null
  const row = <div className="marquee-row" aria-hidden="true">{regions.map((region) => <Link key={region} to={`/imoveis?q=${encodeURIComponent(region)}`} tabIndex={-1}>{region}<span>✦</span></Link>)}</div>
  return <div className="region-marquee" aria-hidden="true"><div className="marquee-track">{row}{row}</div></div>
}
