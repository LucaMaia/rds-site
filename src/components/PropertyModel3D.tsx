import { useEffect, useMemo, useRef, useState } from 'react'
import { Box as BoxIcon, Eye, EyeOff, Info, RotateCw, Scan, X } from 'lucide-react'
import type { Property } from '../types'
import { buildFloorPlan, type Box, type FloorPlan } from '../lib/floorplan'
import '../property-model.css'

/**
 * Maquete 3D do imóvel (só no detalhe), vista de cima, sem telhado, montada com os dados do anúncio.
 * Desenhada num canvas com projeção ortográfica (como uma maquete na mesa): as caixas são pintadas de
 * trás para a frente com ordenação por eixo separador, então não precisa de WebGL nem de biblioteca.
 */

type Camera = { yaw: number; pitch: number; zoom: number; panX: number; panY: number }
const DEFAULT: Camera = { yaw: -32, pitch: 52, zoom: 1, panX: 0, panY: 0 }
const TOP_PITCH = 89
const LIGHT = normalize([0.42, 1, -0.6])

function normalize(v: number[]) {
  const length = Math.hypot(v[0], v[1], v[2])
  return v.map((value) => value / length)
}

const shadeCache = new Map<string, string>()
function shade(hex: string, factor: number) {
  const key = `${hex}|${factor.toFixed(2)}`
  let color = shadeCache.get(key)
  if (!color) {
    const value = parseInt(hex.slice(1), 16)
    const channel = (shift: number) => Math.min(255, Math.round(((value >> shift) & 255) * factor))
    color = `rgb(${channel(16)},${channel(8)},${channel(0)})`
    shadeCache.set(key, color)
  }
  return color
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Desenha a maquete inteira. `rise` (0–1) faz as paredes e móveis "subirem" na abertura. */
function draw(context: CanvasRenderingContext2D, plan: FloorPlan, camera: Camera, width: number, height: number, rise: number, labels: boolean, font: string) {
  context.clearRect(0, 0, width, height)
  const yaw = camera.yaw * Math.PI / 180
  const pitch = camera.pitch * Math.PI / 180
  // Direção da câmera (da maquete para quem olha), eixos da tela.
  const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
  const right = [Math.cos(yaw), 0, Math.sin(yaw)]
  const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)]
  const { minX, maxX, minZ, maxZ, maxY } = plan.bounds
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  const cy = maxY * 0.25
  const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2
  // Cabe girando em qualquer direção: na largura, a diagonal inteira; na altura, a diagonal achatada pela inclinação.
  const tall = 2 * radius * Math.sin(pitch) + (maxY + 0.6) * Math.cos(pitch)
  const scale = Math.min(width * 0.94 / (2 * radius), height * 0.88 / tall) * camera.zoom
  const ox = width / 2 + camera.panX
  const oy = height / 2 + camera.panY
  const lift = (y: number) => (y > 0.07 ? 0.07 + (y - 0.07) * rise : y)
  const project = (x: number, y: number, z: number): [number, number] => {
    const px = x - cx
    const py = lift(y) - cy
    const pz = z - cz
    return [ox + (px * right[0] + py * right[1] + pz * right[2]) * scale, oy - (px * up[0] + py * up[1] + pz * up[2]) * scale]
  }

  // Projeta as caixas e guarda o retângulo na tela para só comparar as que se cruzam.
  const items = plan.boxes.map((box) => {
    const x2 = box.x + box.w
    const y2 = box.y + box.h
    const z2 = box.z + box.d
    const corners = [
      project(box.x, box.y, box.z), project(x2, box.y, box.z), project(x2, box.y, z2), project(box.x, box.y, z2),
      project(box.x, y2, box.z), project(x2, y2, box.z), project(x2, y2, z2), project(box.x, y2, z2),
    ]
    let left = Infinity
    let top = Infinity
    let rightEdge = -Infinity
    let bottom = -Infinity
    corners.forEach(([sx, sy]) => { left = Math.min(left, sx); rightEdge = Math.max(rightEdge, sx); top = Math.min(top, sy); bottom = Math.max(bottom, sy) })
    const depth = (box.x + box.w / 2) * dir[0] + (box.y + box.h / 2) * dir[1] + (box.z + box.d / 2) * dir[2]
    return { box, corners, left, top, right: rightEdge, bottom, depth }
  })

  // Ordem de pintura: para cada par que se sobrepõe na tela, o eixo que separa as duas caixas diz qual fica na frente.
  const count = items.length
  const after: number[][] = Array.from({ length: count }, () => [])
  const pending = new Array<number>(count).fill(0)
  const eps = 1e-4
  for (let i = 0; i < count; i++) {
    const a = items[i]
    for (let j = i + 1; j < count; j++) {
      const b = items[j]
      if (a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top) continue
      const order = frontOf(a.box, b.box, dir, eps)
      if (order === 1) { after[i].push(j); pending[j]++ } else if (order === -1) { after[j].push(i); pending[i]++ }
    }
  }
  const done = new Array<boolean>(count).fill(false)
  const sorted: number[] = []
  while (sorted.length < count) {
    let pick = -1
    for (let i = 0; i < count; i++) if (!done[i] && pending[i] === 0 && (pick < 0 || items[i].depth < items[pick].depth)) pick = i
    // Ciclo (raro): sai pela caixa mais distante.
    if (pick < 0) for (let i = 0; i < count; i++) if (!done[i] && (pick < 0 || items[i].depth < items[pick].depth)) pick = i
    done[pick] = true
    sorted.push(pick)
    after[pick].forEach((next) => { pending[next]-- })
  }

  // Sombra macia da maquete sobre a mesa.
  const base = items[0]
  context.save()
  context.shadowColor = 'rgba(34,35,31,0.32)'
  context.shadowBlur = 40
  context.shadowOffsetY = 22
  context.fillStyle = '#262722'
  polygon(context, [base.corners[0], base.corners[1], base.corners[2], base.corners[3]])
  context.fill()
  context.restore()

  context.lineJoin = 'round'
  const faces: Array<{ normal: number[]; corners: number[] }> = [
    { normal: [0, 1, 0], corners: [4, 5, 6, 7] },
    { normal: [1, 0, 0], corners: [1, 2, 6, 5] },
    { normal: [-1, 0, 0], corners: [0, 3, 7, 4] },
    { normal: [0, 0, 1], corners: [3, 2, 6, 7] },
    { normal: [0, 0, -1], corners: [0, 1, 5, 4] },
  ]
  sorted.forEach((index) => {
    const { box, corners } = items[index]
    faces.forEach((face) => {
      if (face.normal[0] * dir[0] + face.normal[1] * dir[1] + face.normal[2] * dir[2] <= 1e-3) return
      const light = Math.max(0, face.normal[0] * LIGHT[0] + face.normal[1] * LIGHT[1] + face.normal[2] * LIGHT[2])
      const color = face.normal[1] === 1 ? shade(box.top ?? box.color, 0.9 + 0.12 * light) : shade(box.color, 0.66 + 0.34 * light)
      polygon(context, face.corners.map((corner) => corners[corner]))
      context.fillStyle = color
      context.fill()
      context.strokeStyle = color
      context.lineWidth = 0.8
      context.stroke()
      if (box.h > 0.3) {
        context.strokeStyle = 'rgba(34,35,31,0.14)'
        context.lineWidth = 0.6
        context.stroke()
      }
    })
  })

  if (!labels || rise < 0.98) return
  // Nomes dos cômodos, sem sobrepor uns aos outros (os maiores primeiro).
  context.font = `600 ${width < 600 ? 10 : 11}px ${font}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const placed: Array<[number, number, number, number]> = []
  const rooms = plan.labels.map((label) => ({ label, at: project(label.x, label.y + 0.02, label.z) }))
  rooms.forEach(({ label, at }) => {
    const text = label.text.toUpperCase()
    const textWidth = context.measureText(text).width + text.length * 0.6
    const w = textWidth + 16
    const h = 20
    const rect: [number, number, number, number] = [at[0] - w / 2, at[1] - h / 2, at[0] + w / 2, at[1] + h / 2]
    if (placed.some((other) => rect[0] < other[2] + 3 && other[0] < rect[2] + 3 && rect[1] < other[3] + 3 && other[1] < rect[3] + 3)) return
    if (rect[0] < 4 || rect[2] > width - 4 || rect[1] < 4 || rect[3] > height - 4) return
    placed.push(rect)
    context.fillStyle = 'rgba(255,255,255,0.92)'
    context.shadowColor = 'rgba(34,35,31,0.18)'
    context.shadowBlur = 8
    context.shadowOffsetY = 2
    roundRect(context, rect[0], rect[1], w, h, 10)
    context.fill()
    context.shadowColor = 'transparent'
    context.fillStyle = '#22231f'
    if ('letterSpacing' in context) (context as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.6px'
    context.fillText(text, at[0] + 0.3, at[1] + 0.5)
    if ('letterSpacing' in context) (context as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'
  })
}

/** 1: `b` fica na frente de `a`; -1: `a` na frente de `b`; 0: tanto faz (não se cobrem). */
function frontOf(a: Box, b: Box, dir: number[], eps: number) {
  const axes: Array<[number, number, number, number, number]> = [
    [a.y, a.y + a.h, b.y, b.y + b.h, dir[1]],
    [a.x, a.x + a.w, b.x, b.x + b.w, dir[0]],
    [a.z, a.z + a.d, b.z, b.z + b.d, dir[2]],
  ]
  for (const [aMin, aMax, bMin, bMax, toward] of axes) {
    if (Math.abs(toward) < 1e-6) continue
    if (aMax <= bMin + eps) return toward > 0 ? 1 : -1
    if (bMax <= aMin + eps) return toward > 0 ? -1 : 1
  }
  return 0
}

function polygon(context: CanvasRenderingContext2D, points: Array<[number, number]>) {
  context.beginPath()
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)))
  context.closePath()
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath()
  context.moveTo(x + r, y)
  context.arcTo(x + w, y, x + w, y + h, r)
  context.arcTo(x + w, y + h, x, y + h, r)
  context.arcTo(x, y + h, x, y, r)
  context.arcTo(x, y, x + w, y, r)
  context.closePath()
}

export function PropertyModel3D({ property, onClose }: { property: Property; onClose: () => void }) {
  const plan = useMemo(() => buildFloorPlan(property), [property])
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const reduced = useMemo(prefersReducedMotion, [])
  const state = useRef({
    camera: { ...DEFAULT, pitch: reduced ? DEFAULT.pitch : 80, zoom: reduced ? 1 : 0.86 },
    target: { ...DEFAULT } as Camera | null,
    rise: reduced ? 1 : 0,
    spin: !reduced,
    velocity: 0,
    pointers: new Map<number, { x: number; y: number }>(),
    moved: 0,
    pinch: 0,
    frame: 0,
    labels: true,
    font: 'system-ui, sans-serif',
  })
  const [labels, setLabels] = useState(true)
  const [spin, setSpin] = useState(!reduced)
  const [topView, setTopView] = useState(false)

  const paint = () => {
    const canvas = canvasRef.current
    const stage = stageRef.current
    if (!canvas || !stage) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const width = stage.clientWidth
    const height = stage.clientHeight
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    const current = state.current
    draw(context, plan, current.camera, width, height, current.rise, current.labels, current.font)
  }

  const tick = () => {
    const current = state.current
    current.frame = 0
    let moving = false
    if (current.rise < 1) { current.rise = Math.min(1, current.rise + 0.022); moving = true }
    const camera = current.camera
    if (current.target) {
      const target = current.target
      let settled = true
      ;(['yaw', 'pitch', 'zoom', 'panX', 'panY'] as const).forEach((key) => {
        const diff = target[key] - camera[key]
        camera[key] += diff * 0.09
        if (Math.abs(diff) > (key === 'zoom' ? 0.002 : 0.05)) settled = false
      })
      if (settled) { Object.assign(camera, target); current.target = null } else moving = true
    }
    if (current.pointers.size === 0 && Math.abs(current.velocity) > 0.02) {
      camera.yaw += current.velocity
      current.velocity *= 0.94
      moving = true
    } else if (current.spin && current.pointers.size === 0) {
      camera.yaw += 0.14
      moving = true
    }
    paint()
    if (moving) kick()
  }
  const kick = () => {
    if (!state.current.frame) state.current.frame = requestAnimationFrame(tick)
  }

  useEffect(() => {
    state.current.font = getComputedStyle(document.body).fontFamily || state.current.font
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      const camera = state.current.camera
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        stopSpin()
        state.current.target = { ...camera, ...(state.current.target ?? {}), yaw: (state.current.target?.yaw ?? camera.yaw) + (event.key === 'ArrowLeft' ? 30 : -30) }
        kick()
      }
    }
    window.addEventListener('keydown', onKey)
    const observer = new ResizeObserver(() => paint())
    if (stageRef.current) observer.observe(stageRef.current)
    kick()
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
      observer.disconnect()
      cancelAnimationFrame(state.current.frame)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stopSpin = () => {
    state.current.spin = false
    setSpin(false)
  }
  const goTo = (changes: Partial<Camera>) => {
    const current = state.current
    current.target = { ...current.camera, ...changes }
    current.velocity = 0
    kick()
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button > 0 && event.pointerType === 'mouse' && event.button !== 2) return
    const current = state.current
    stopSpin()
    current.target = null
    current.velocity = 0
    current.moved = 0
    current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (current.pointers.size === 2) {
      const [a, b] = [...current.pointers.values()]
      current.pinch = Math.hypot(a.x - b.x, a.y - b.y)
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = state.current
    const previous = current.pointers.get(event.pointerId)
    if (!previous) return
    const dx = event.clientX - previous.x
    const dy = event.clientY - previous.y
    current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    current.moved += Math.abs(dx) + Math.abs(dy)
    const camera = current.camera
    if (current.pointers.size >= 2) {
      // Dois dedos: pinça aproxima, arrastar junto move a maquete.
      const [a, b] = [...current.pointers.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      if (current.pinch > 0) camera.zoom = Math.max(0.6, Math.min(4, camera.zoom * distance / current.pinch))
      current.pinch = distance
      camera.panX += dx / 2
      camera.panY += dy / 2
    } else if (event.shiftKey || (event.pointerType === 'mouse' && event.buttons === 2)) {
      camera.panX += dx
      camera.panY += dy
    } else {
      camera.yaw -= dx * 0.45
      camera.pitch = Math.max(18, Math.min(TOP_PITCH, camera.pitch + dy * 0.35))
      current.velocity = current.velocity * 0.5 + -dx * 0.45 * 0.5
      setTopView(camera.pitch > 80)
    }
    paint()
  }
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = state.current
    current.pointers.delete(event.pointerId)
    if (current.pointers.size < 2) current.pinch = 0
    if (current.pointers.size === 0) {
      current.velocity = Math.max(-6, Math.min(6, current.velocity))
      if (current.moved < 4) current.velocity = 0
      kick()
    }
  }
  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const camera = state.current.camera
    stopSpin()
    state.current.target = null
    camera.zoom = Math.max(0.6, Math.min(4, camera.zoom * Math.exp(-event.deltaY * 0.0015)))
    paint()
  }

  const toggleLabels = () => {
    state.current.labels = !labels
    setLabels(!labels)
    paint()
  }
  const toggleView = () => {
    stopSpin()
    setTopView(!topView)
    goTo(topView ? { pitch: DEFAULT.pitch } : { pitch: TOP_PITCH, yaw: Math.round(state.current.camera.yaw / 90) * 90 })
  }
  const toggleSpin = () => {
    state.current.spin = !spin
    setSpin(!spin)
    if (!spin) { state.current.target = null; kick() }
  }
  const reset = () => {
    stopSpin()
    setTopView(false)
    goTo({ ...DEFAULT, yaw: state.current.camera.yaw - ((((state.current.camera.yaw - DEFAULT.yaw) % 360) + 540) % 360 - 180) })
  }

  const roomNames = plan.labels.map((label) => label.text).join(', ')
  return <div className="model3d" role="dialog" aria-modal="true" aria-label={`Maquete 3D: ${property.title}`}>
    <div className="model3d-top">
      <span className="model3d-badge"><BoxIcon size={15} /> Maquete 3D</span>
      <span className="model3d-title">{property.title}</span>
      <button ref={closeRef} type="button" className="model3d-close" onClick={onClose} aria-label="Fechar a maquete 3D"><X /></button>
    </div>
    <div
      ref={stageRef}
      className="model3d-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onDoubleClick={reset}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} role="img" aria-label={`Maquete ilustrativa com: ${roomNames}.`} />
      <div className="model3d-summary">
        {plan.summary.map((item) => <span key={item}>{item}</span>)}
      </div>
    </div>
    <div className="model3d-bottom">
      <div className="model3d-controls">
        <button type="button" onClick={toggleView} aria-pressed={topView}><Scan size={15} /> {topView ? 'Ver em 3D' : 'Vista de cima'}</button>
        <button type="button" onClick={toggleSpin} aria-pressed={spin}><RotateCw size={15} /> {spin ? 'Parar' : 'Girar'}</button>
        <button type="button" onClick={toggleLabels} aria-pressed={labels}>{labels ? <EyeOff size={15} /> : <Eye size={15} />} {labels ? 'Ocultar nomes' : 'Mostrar nomes'}</button>
      </div>
      <p className="model3d-note"><Info size={14} /> <span>Maquete ilustrativa montada com os dados do anúncio: os cômodos são os informados, mas a disposição e as medidas são aproximadas. A planta real pode ser diferente.{plan.extras.length ? <> Também no anúncio: {plan.extras.join(', ')}.</> : null}</span></p>
      <p className="model3d-hint">Arraste para girar · pinça ou roda do mouse para aproximar · dois toques para voltar</p>
    </div>
  </div>
}
