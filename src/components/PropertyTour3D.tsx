import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Rotate3d, X } from 'lucide-react'
import type { PropertyImage } from '../types'
import { photoFallback, photoVariant } from './SizedPhoto'
import { WatermarkOverlay, type WatermarkSettings } from './Watermark'
import '../property-tour.css'

/**
 * Passeio 3D do imóvel (só no detalhe): a pessoa fica no meio de uma sala circular cujas paredes são
 * as fotos do anúncio e gira para olhar em volta (arrastar, setas, teclado ou tocando numa foto).
 * O 3D é da montagem com as fotos, não uma reconstrução do imóvel.
 * Sem preserve-3d (o Safari achata): cada foto recebe a transformação inteira, com a mesma perspectiva;
 * as que ficam atrás de quem olha são escondidas e a ordem de profundidade vai no z-index.
 */

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const wrapAngle = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180

export function PropertyTour3D({ images, title, watermark, start = 0, onClose }: {
  images: PropertyImage[]
  title: string
  watermark: WatermarkSettings | null
  start?: number
  onClose: () => void
}) {
  const total = images.length
  // Com poucas fotos, a sala ganha vãos (paredes lisas) para não virar um tubo apertado.
  const slots = Math.max(total, 6)
  const step = 360 / slots
  const stageRef = useRef<HTMLDivElement>(null)
  const panelRefs = useRef<Array<HTMLButtonElement | null>>([])
  const closeRef = useRef<HTMLButtonElement>(null)
  const motion = useRef({ view: start * step, pitch: 0, velocity: 0, target: null as number | null, dragging: false, moved: 0, lastX: 0, lastY: 0, lastT: 0, frame: 0 })
  const [current, setCurrent] = useState(start)

  // Foco, Esc para fechar e trava a rolagem da página enquanto o passeio está aberto.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') go(1)
      else if (event.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
      cancelAnimationFrame(motion.current.frame)
    }
    // go/onClose são estáveis o bastante para o ciclo de vida do passeio
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const render = () => {
    const state = motion.current
    const stage = stageRef.current
    if (!stage) return
    // Raio da sala: as fotos lado a lado, com um respiro. A da frente fica a "um raio" de quem olha.
    const width = stage.clientWidth
    const height = stage.clientHeight
    // Celular em pé: fotos maiores e um pouco mais altas (4:3); computador: 3:2.
    const narrow = width < 700
    const panelWidth = narrow ? Math.min(width * 0.84, height * 0.9) : Math.min(width * 0.62, height * 1.05, 900)
    const radius = (panelWidth / 2) / Math.tan(Math.PI / slots) * 1.04
    stage.style.setProperty('--panel-w', `${panelWidth.toFixed(0)}px`)
    let best = -2
    let front = 0
    panelRefs.current.forEach((panel, slot) => {
      if (!panel) return
      const a = wrapAngle(slot * step - state.view)
      const facing = Math.cos(a * Math.PI / 180)
      // Atrás de quem olha: some (também evita a foto "atravessar" a câmera).
      if (facing < 0.25) {
        panel.style.visibility = 'hidden'
        return
      }
      panel.style.visibility = ''
      // Câmera um pouco atrás do centro da sala (1,5 raio): a foto da frente fica em tamanho real e as
      // laterais crescem ao se aproximar, como olhar em volta dentro do cômodo.
      panel.style.transform = `translate(-50%, -50%) perspective(${(radius * 1.5).toFixed(0)}px) translateZ(${radius.toFixed(0)}px) rotateX(${state.pitch.toFixed(2)}deg) rotateY(${(-a).toFixed(2)}deg) translateZ(${(-radius).toFixed(0)}px)`
      panel.style.zIndex = String(Math.round(facing * 100))
      panel.style.filter = `brightness(${(0.45 + 0.55 * facing).toFixed(3)})`
      if (facing > best) { best = facing; front = slot }
    })
    if (front < total) setCurrent((previous) => previous === front ? previous : front)
  }

  const tick = () => {
    const state = motion.current
    state.frame = 0
    let moving = false
    if (!state.dragging) {
      if (state.target !== null) {
        const diff = state.target - state.view
        state.view += prefersReducedMotion() ? diff : diff * 0.12
        if (Math.abs(diff) < 0.05) { state.view = state.target; state.target = null } else moving = true
      } else if (Math.abs(state.velocity) > 0.02) {
        state.view += state.velocity
        state.velocity *= 0.93
        if (Math.abs(state.velocity) < 0.3) { state.velocity = 0; state.target = nearestPhoto(state.view) }
        moving = true
      }
      if (Math.abs(state.pitch) > 0.05) { state.pitch *= 0.9; moving = true }
    }
    render()
    if (moving) kick()
  }
  const kick = () => {
    if (!motion.current.frame) motion.current.frame = requestAnimationFrame(tick)
  }
  /** Ângulo da foto mais próxima (pula os vãos sem foto). */
  const nearestPhoto = (view: number) => {
    let best = view
    let distance = Infinity
    for (let slot = 0; slot < total; slot++) {
      const delta = wrapAngle(slot * step - view)
      if (Math.abs(delta) < distance) { distance = Math.abs(delta); best = view + delta }
    }
    return best
  }
  const goTo = (slot: number) => {
    const state = motion.current
    state.velocity = 0
    state.target = state.view + wrapAngle(slot * step - state.view)
    kick()
  }
  function go(by: number) {
    goTo((((current + by) % total) + total) % total)
  }

  useEffect(() => {
    render()
    const onResize = () => render()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button > 0) return
    const state = motion.current
    state.dragging = true
    state.target = null
    state.velocity = 0
    state.moved = 0
    state.lastX = event.clientX
    state.lastY = event.clientY
    state.lastT = performance.now()
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = motion.current
    if (!state.dragging) return
    const dx = event.clientX - state.lastX
    const dy = event.clientY - state.lastY
    const now = performance.now()
    const dt = Math.max(1, now - state.lastT)
    state.lastX = event.clientX
    state.lastY = event.clientY
    state.lastT = now
    state.moved += Math.abs(dx) + Math.abs(dy)
    // Arrastar para a esquerda olha para a direita, como girar a cabeça na sala.
    const turn = -dx * 0.22
    state.view += turn
    state.velocity = state.velocity * 0.5 + (turn / dt) * 16 * 0.5
    state.pitch = Math.max(-7, Math.min(7, state.pitch + dy * 0.04))
    render()
  }
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = motion.current
    if (!state.dragging) return
    state.dragging = false
    if (state.moved < 6) {
      // Toque numa foto: vira para ela.
      const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-tour-slot]')
      if (hit) { goTo(Number(hit.dataset.tourSlot)); return }
    }
    state.velocity = Math.max(-8, Math.min(8, state.velocity))
    if (Math.abs(state.velocity) < 0.3) state.target = nearestPhoto(state.view)
    kick()
  }

  return <div className="tour3d" role="dialog" aria-modal="true" aria-label={`Passeio 3D: ${title}`}>
    <div className="tour3d-top">
      <span className="tour3d-badge"><Rotate3d size={15} /> Passeio 3D</span>
      <span className="tour3d-title">{title}</span>
      <button ref={closeRef} type="button" className="tour3d-close" onClick={onClose} aria-label="Fechar o passeio 3D"><X /></button>
    </div>
    <div ref={stageRef} className="tour3d-stage" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      {Array.from({ length: slots }, (_, slot) => {
        const image = images[slot]
        return image
          ? <button key={slot} type="button" tabIndex={-1} className="tour3d-panel" data-tour-slot={slot} ref={(element) => { panelRefs.current[slot] = element }} aria-label={`Foto ${slot + 1}`}>
              <img src={photoVariant(image.url, 'media')} alt="" draggable={false} decoding="async" onError={(event) => { if (event.currentTarget.src !== photoFallback) event.currentTarget.src = photoFallback }} />
              <WatermarkOverlay settings={watermark} />
            </button>
          : <span key={slot} className="tour3d-panel is-wall" aria-hidden="true" ref={(element) => { panelRefs.current[slot] = element as unknown as HTMLButtonElement }} />
      })}
      <div className="tour3d-floor" aria-hidden="true" />
    </div>
    <div className="tour3d-bottom">
      <button type="button" className="tour3d-arrow" onClick={() => go(-1)} aria-label="Foto anterior"><ChevronLeft /></button>
      <div className="tour3d-hint" aria-live="polite"><strong>Foto {current + 1} de {total}</strong><span>Arraste para olhar em volta</span></div>
      <button type="button" className="tour3d-arrow" onClick={() => go(1)} aria-label="Próxima foto"><ChevronRight /></button>
    </div>
  </div>
}
