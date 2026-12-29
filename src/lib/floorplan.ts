import type { Property } from '../types'

/**
 * Maquete ilustrativa do imóvel: monta uma planta plausível só com os dados do anúncio
 * (tipo, área, quartos, suítes, banheiros, vagas, varanda, áreas de serviço e de lazer).
 * Os cômodos e as quantidades vêm do cadastro; a disposição e as medidas de cada cômodo não,
 * por isso a tela sempre avisa que é ilustrativa. Nada aqui inventa cômodos que o anúncio não tem,
 * exceto sala e cozinha, que todo imóvel residencial tem.
 * Unidades em metros. x cresce para a direita, z para os fundos, y para cima.
 */

export interface Box { x: number; y: number; z: number; w: number; h: number; d: number; color: string; top?: string }
export type RoomKind = 'sala' | 'cozinha' | 'servico' | 'quarto' | 'suite' | 'banho' | 'varanda' | 'circulacao' | 'dependencia' | 'garagem' | 'piscina' | 'churrasqueira' | 'sauna'
export interface Room { kind: RoomKind; label: string; x: number; z: number; w: number; d: number }
export interface FloorPlan {
  rooms: Room[]
  boxes: Box[]
  /** Pontos de referência para os nomes, já na altura do piso. */
  labels: Array<{ text: string; x: number; y: number; z: number }>
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }
  /** Itens do anúncio que não entram na maquete (ex.: lazer do condomínio). */
  extras: string[]
  summary: string[]
}

const WALL = 0.14
const WALL_H = 1.05
const LOW_H = 0.38
const FLOOR_H = 0.06
const BASE = FLOOR_H + 0.02 // móveis apoiados um pouco acima do tapete

const palette = {
  wall: '#f3f0e8', wallTop: '#fbfaf6',
  wood: '#c9a77c', woodDark: '#a7835a', tile: '#e4e1da', tileBlue: '#d9e0e2', deck: '#b8916a', concrete: '#c9c7c0', grass: '#a9b98a', grassDark: '#93a676',
  plinth: '#262722', plinthTop: '#33342e',
  sofa: '#7d8274', fabric: '#ece7dc', pillow: '#fbf8f1', rug: '#d8cbb3', dark: '#3d3e38', counter: '#efece5', stone: '#8d8a82',
  gold: '#a88e60', water: '#7fb6c4', waterTop: '#9fd0dc', glass: '#cfe0e3', plant: '#6f8a5b', car: '#d9d6cf', carTop: '#8b8f93', brick: '#b7795a',
}

interface Door { axis: 'h' | 'v'; at: number; from: number; to: number }

const round = (value: number) => Math.round(value * 100) / 100
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const has = (list: string[] | undefined, ...names: string[]) => names.some((name) => (list ?? []).some((item) => item.toLowerCase() === name.toLowerCase()))

export function canModel(property: Pick<Property, 'type' | 'bedrooms'>) {
  return property.bedrooms > 0 && !['Comercial', 'Terreno'].includes(property.type)
}

export function buildFloorPlan(property: Property): FloorPlan {
  const isHouse = /casa|chácara|chacara|sobrado/i.test(property.type)
  const isPenthouse = /cobertura/i.test(property.type)
  const leisure = property.leisure_areas ?? []
  const service = property.service_areas ?? []
  const bedrooms = Math.max(0, Math.min(8, property.bedrooms || 0))
  const suites = Math.min(bedrooms, Math.max(0, property.suites || 0))
  const plainBedrooms = bedrooms - suites
  const socialBaths = Math.min(4, Math.max(0, (property.bathrooms || 0) - suites))
  const livingRooms = clamp(property.living_rooms || 1, 1, 3)
  const gourmet = has(leisure, 'Varanda gourmet')
  const balcony = gourmet || property.social_balcony === true
  const hasService = has(service, 'Área de serviço', 'Lavanderia')
  const maidRoom = has(service, 'Dormitório de empregada')
  const maidBath = has(service, 'Banheiro de empregado')
  // Lazer que fica dentro do lote (casa) ou no terraço (cobertura). Em apartamento é do condomínio.
  const ownLeisure = isHouse || isPenthouse
  const pool = ownLeisure && has(leisure, 'Piscina')
  const grill = has(leisure, 'Churrasqueira') && (ownLeisure || gourmet)
  const sauna = isHouse && has(leisure, 'Sauna')

  // Áreas de referência de cada cômodo (m²). Depois tudo é escalado pela área do anúncio.
  const base = {
    sala: 15 + (livingRooms - 1) * 7, cozinha: 8.5, servico: 4, quarto: 10, suite: 11.5, suiteBath: 3.8, banho: 3.6,
    dependencia: 5.5, varanda: gourmet ? 11 : 6,
  }
  const plannedArea = base.sala + base.cozinha + (hasService ? base.servico : 0) + plainBedrooms * base.quarto + suites * (base.suite + base.suiteBath)
    + socialBaths * base.banho + (maidRoom ? base.dependencia : 0) + (maidBath ? base.banho * 0.8 : 0)
  const corridor = bedrooms > 0 ? 1.15 : 0
  const listed = property.private_area || property.total_area || 0
  // Quanto do anúncio vira cômodo (o resto é parede e circulação). Áreas estranhas (hectare, m² errado) caem no padrão.
  const usable = listed >= plannedArea * 0.45 && listed <= plannedArea * 6 ? listed * 0.82 : plannedArea
  const k = clamp(usable / plannedArea, 0.72, 2.1)
  const s = (area: number) => area * k

  const rooms: Room[] = []
  const doors: Door[] = []
  const boxes: Box[] = []

  // Faixa social: sala, cozinha, área de serviço, dependência. Banheiros sociais além do primeiro também ficam aqui.
  type Unit = { kind: RoomKind; label: string; area: number; stack?: { kind: RoomKind; label: string; area: number } }
  const social: Unit[] = [{ kind: 'sala', label: livingRooms > 1 ? `Sala (${livingRooms} ambientes)` : 'Sala', area: s(base.sala) }, { kind: 'cozinha', label: 'Cozinha', area: s(base.cozinha) }]
  if (hasService) social.push({ kind: 'servico', label: 'Serviço', area: s(base.servico) })
  if (maidRoom) social.push({ kind: 'dependencia', label: 'Dependência', area: s(base.dependencia), stack: maidBath ? { kind: 'banho', label: 'WC', area: s(base.banho * 0.8) } : undefined })
  else if (maidBath) social.push({ kind: 'banho', label: 'WC serviço', area: s(base.banho * 0.8) })
  for (let index = 1; index < socialBaths; index++) social.push({ kind: 'banho', label: 'Banheiro', area: s(base.banho) })

  const intimate: Unit[] = []
  for (let index = 0; index < suites; index++) intimate.push({ kind: 'suite', label: suites > 1 ? `Suíte ${index + 1}` : 'Suíte', area: s(base.suite), stack: { kind: 'banho', label: 'Banho', area: s(base.suiteBath) } })
  for (let index = 0; index < plainBedrooms; index++) intimate.push({ kind: 'quarto', label: plainBedrooms > 1 ? `Quarto ${index + 1}` : 'Quarto', area: s(base.quarto) })
  if (socialBaths > 0) intimate.splice(Math.min(intimate.length, 1), 0, { kind: 'banho', label: 'Banheiro', area: s(base.banho) * 1.2 })

  // Largura da casa: a soma das larguras mínimas de cada faixa, ou um retângulo ~1,25:1 da área.
  const minWidth: Partial<Record<RoomKind, number>> = { sala: 3.4 + (livingRooms - 1) * 1.3, cozinha: 2.4, servico: 1.7, dependencia: 2.3, banho: 1.6, quarto: 2.9, suite: 3.3 }
  const minOf = (units: Unit[]) => units.reduce((sum, unit) => sum + (minWidth[unit.kind] ?? 2), 0)
  const width = round(Math.max(Math.sqrt(plannedArea * k * 1.25), minOf(social), minOf(intimate), 6.5))

  /** Uma faixa de cômodos lado a lado, ocupando a largura toda. Com `stack`, o cômodo fica do lado da porta e o banheiro atrás. */
  const strip = (units: Unit[], z: number, doorSide: 'front' | 'back') => {
    const total = units.reduce((sum, unit) => sum + unit.area + (unit.stack?.area ?? 0), 0)
    const depth = round(clamp(total / width, units.some((unit) => unit.stack) ? 4.4 : 2.8, 7))
    // Cada cômodo ganha a largura mínima e divide o que sobra pela área.
    const spare = width - minOf(units)
    let x = 0
    let used = 0
    units.forEach((unit, index) => {
      used += (minWidth[unit.kind] ?? 2) + spare * (unit.area + (unit.stack?.area ?? 0)) / total
      const right = index === units.length - 1 ? width : round(used)
      const w = round(right - x)
      if (unit.stack) {
        const stackDepth = round(clamp(depth * unit.stack.area / (unit.area + unit.stack.area), 1.6, depth * 0.4))
        const roomZ = doorSide === 'front' ? z : round(z + stackDepth)
        const bathZ = doorSide === 'front' ? round(z + depth - stackDepth) : z
        const fit = Math.min(w, Math.max(1.6, w * 0.62))
        const bathW = w - fit < 0.8 ? w : round(fit)
        rooms.push({ kind: unit.kind, label: unit.label, x, z: roomZ, w, d: round(depth - stackDepth) })
        rooms.push({ kind: unit.stack.kind, label: unit.stack.label, x, z: bathZ, w: bathW, d: stackDepth })
        const seam = doorSide === 'front' ? bathZ : roomZ
        doors.push({ axis: 'h', at: seam, from: round(x + 0.3), to: round(x + Math.min(1.05, bathW - 0.25)) })
        // O resto da faixa do banheiro vira closet, aberto para o quarto.
        if (w - bathW > 0.6) {
          rooms.push({ kind: unit.kind, label: '', x: round(x + bathW), z: bathZ, w: round(right - round(x + bathW)), d: stackDepth })
          doors.push({ axis: 'h', at: seam, from: round(x + bathW + 0.2), to: round(x + w - 0.2) })
        }
      } else rooms.push({ kind: unit.kind, label: unit.label, x, z, w, d: depth })
      x = right
    })
    return depth
  }

  // Ordem de frente para os fundos: varanda, faixa social, corredor, faixa íntima.
  let z = 0
  const socialDepth = strip(social, z, 'back')
  const sala = rooms[0]
  z = round(z + socialDepth)
  let corridorRoom: Room | null = null
  if (intimate.length) {
    corridorRoom = { kind: 'circulacao', label: '', x: 0, z, w: width, d: corridor }
    rooms.push(corridorRoom)
    z = round(z + corridor)
    strip(intimate, z, 'front')
  }
  const houseDepth = rooms.reduce((max, room) => Math.max(max, room.z + room.d), 0)

  // Portas: sala ↔ cozinha (vão aberto), cozinha ↔ serviço, faixa social ↔ corredor, quartos ↔ corredor.
  const byX = rooms.filter((room) => room.z === 0).sort((a, b) => a.x - b.x)
  byX.forEach((room, index) => {
    const next = byX[index + 1]
    if (!next) return
    const span = Math.min(room.d, next.d)
    const wide = room.kind === 'sala' && next.kind === 'cozinha'
    const gap = wide ? Math.min(2.2, span - 0.8) : 0.85
    if (room.kind === 'sala' || next.kind === 'servico' || (room.kind === 'cozinha' && next.kind !== 'banho')) doors.push({ axis: 'v', at: next.x, from: round(span / 2 - gap / 2), to: round(span / 2 + gap / 2) })
  })
  if (corridorRoom) {
    doors.push({ axis: 'h', at: corridorRoom.z, from: round(sala.x + sala.w - Math.min(2, sala.w * 0.5)), to: round(sala.x + sala.w - 0.35) })
    rooms.filter((room) => (room.kind === 'banho' || room.kind === 'dependencia') && Math.abs(room.z + room.d - corridorRoom!.z) < 0.01).forEach((room) => {
      doors.push({ axis: 'h', at: corridorRoom!.z, from: round(room.x + 0.25), to: round(room.x + Math.min(room.w - 0.25, 1.05)) })
    })
    const intimateZ = round(corridorRoom.z + corridor)
    rooms.filter((room) => room.z === intimateZ && room.label).forEach((room) => {
      doors.push({ axis: 'h', at: room.z, from: round(room.x + 0.3), to: round(room.x + Math.min(room.w - 0.3, 1.15)) })
    })
  }

  // Varanda na frente da sala (ou terraço, na cobertura).
  let front = 0
  if (balcony || (isPenthouse && (pool || grill))) {
    const terraceW = isPenthouse ? width : sala.w
    const area = s(base.varanda) + (isPenthouse && pool ? 18 : 0)
    const depth = round(clamp(area / terraceW, 1.7, isPenthouse ? 6 : 3.4))
    front = depth
    rooms.push({ kind: 'varanda', label: isPenthouse ? 'Terraço' : gourmet ? 'Varanda gourmet' : 'Varanda', x: 0, z: -depth, w: terraceW, d: depth })
    doors.push({ axis: 'h', at: 0, from: round(sala.w * 0.15), to: round(sala.w * 0.85) })
  } else if (!isHouse) {
    // Entrada do apartamento pela lateral da sala.
    doors.push({ axis: 'v', at: 0, from: round(sala.d * 0.55), to: round(sala.d * 0.55 + 0.9) })
  } else doors.push({ axis: 'h', at: 0, from: round(sala.w * 0.3), to: round(sala.w * 0.3 + 1.1) })

  // Lote da casa: jardim, garagem na frente, lazer nos fundos.
  const parking = Math.max(0, property.parking_spaces || 0)
  let lot: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null
  if (isHouse) {
    const carsShown = Math.min(parking, 4)
    const frontYard = round(front + (carsShown ? 6.2 : 2.6))
    const backYard = pool || grill || sauna ? 7.6 : 2.4
    const side = 1.6
    const garageW = carsShown * 2.75
    lot = { minX: -side, maxX: round(Math.max(width, garageW + (balcony ? sala.w + 1 : 0)) + side), minZ: -frontYard, maxZ: round(houseDepth + backYard) }
    boxes.push({ x: lot.minX, y: -0.06, z: lot.minZ, w: lot.maxX - lot.minX, h: 0.06, d: lot.maxZ - lot.minZ, color: palette.grassDark, top: palette.grass })
    if (carsShown) {
      const garageX = round(lot.maxX - side - garageW)
      const garageZ = round(lot.minZ + 0.25)
      rooms.push({ kind: 'garagem', label: parking > 1 ? `Garagem (${parking} vagas)` : 'Garagem (1 vaga)', x: garageX, z: garageZ, w: garageW, d: 5.4 })
      for (let index = 0; index < carsShown; index++) car(boxes, garageX + index * 2.75 + 0.47, garageZ + 0.35)
    }
    let bx = 0.2
    const backZ = round(houseDepth + 1)
    if (pool) {
      const pw = Math.min(7.5, Math.max(4.5, width * 0.45))
      rooms.push({ kind: 'piscina', label: 'Piscina', x: bx, z: backZ, w: pw, d: 3.6 })
      poolBoxes(boxes, bx, backZ, pw, 3.6)
      bx += pw + 1
    }
    if (grill) {
      rooms.push({ kind: 'churrasqueira', label: 'Churrasqueira', x: bx, z: backZ + 0.3, w: 3.4, d: 2.6 })
      boxes.push({ x: bx, y: 0, z: backZ + 0.3, w: 3.4, h: 0.05, d: 2.6, color: palette.stone, top: palette.concrete })
      boxes.push({ x: bx + 0.15, y: 0.05, z: backZ + 0.4, w: 3.1, h: 0.85, d: 0.6, color: palette.brick, top: palette.counter })
      boxes.push({ x: bx + 0.6, y: 0.05, z: backZ + 1.5, w: 2.2, h: 0.75, d: 0.9, color: palette.woodDark, top: palette.wood })
      bx += 4.4
    }
    if (sauna) {
      rooms.push({ kind: 'sauna', label: 'Sauna', x: bx, z: backZ + 0.3, w: 2.2, d: 2.2 })
      boxes.push({ x: bx, y: 0, z: backZ + 0.3, w: 2.2, h: 1.0, d: 2.2, color: palette.woodDark, top: palette.wood })
    }
    // Muro baixo em volta do lote, com portão na frente.
    const m = 0.16
    const lw = lot.maxX - lot.minX
    const gateFrom = lot.maxX - side - Math.max(garageW, 2.6)
    boxes.push({ x: lot.minX, y: 0, z: lot.maxZ - m, w: lw, h: 0.55, d: m, color: palette.wall, top: palette.wallTop })
    boxes.push({ x: lot.minX, y: 0, z: lot.minZ, w: gateFrom - lot.minX, h: 0.55, d: m, color: palette.wall, top: palette.wallTop })
    boxes.push({ x: lot.maxX - 0.3, y: 0, z: lot.minZ, w: 0.3, h: 0.55, d: m, color: palette.wall, top: palette.wallTop })
    boxes.push({ x: lot.minX, y: 0, z: lot.minZ + m, w: m, h: 0.55, d: lw > 0 ? lot.maxZ - lot.minZ - 2 * m : 0, color: palette.wall, top: palette.wallTop })
    boxes.push({ x: lot.maxX - m, y: 0, z: lot.minZ + m, w: m, h: 0.55, d: lot.maxZ - lot.minZ - 2 * m, color: palette.wall, top: palette.wallTop })
  } else if (isPenthouse && pool) {
    const terrace = rooms.find((room) => room.kind === 'varanda')!
    const pw = Math.min(5, terrace.w * 0.4)
    poolBoxes(boxes, terrace.x + terrace.w - pw - 0.4, terrace.z + 0.4, pw, Math.max(1.2, terrace.d - 0.8), FLOOR_H)
  }

  // Base (maquete) sob o imóvel, um pouco maior que ele.
  const minX = lot ? lot.minX : -0.6
  const maxX = lot ? lot.maxX : width + 0.6
  const minZ = lot ? lot.minZ : -front - 0.6
  const maxZ = lot ? lot.maxZ : houseDepth + 0.6
  boxes.unshift({ x: minX - 0.25, y: -0.56, z: minZ - 0.25, w: maxX - minX + 0.5, h: 0.5, d: maxZ - minZ + 0.5, color: palette.plinth, top: palette.plinthTop })

  // Pisos.
  rooms.forEach((room) => {
    if (['garagem', 'piscina', 'churrasqueira', 'sauna'].includes(room.kind)) {
      if (room.kind === 'garagem') boxes.push({ x: room.x, y: 0, z: room.z, w: room.w, h: 0.04, d: room.d, color: palette.stone, top: palette.concrete })
      return
    }
    const top = room.kind === 'sala' || room.kind === 'quarto' || room.kind === 'suite' || room.kind === 'circulacao' || room.kind === 'dependencia' ? palette.wood
      : room.kind === 'varanda' ? palette.deck : room.kind === 'banho' ? palette.tileBlue : palette.tile
    boxes.push({ x: room.x, y: 0, z: room.z, w: room.w, h: FLOOR_H, d: room.d, color: palette.woodDark, top })
  })

  walls(rooms, doors, boxes)
  rooms.forEach((room) => furnish(room, boxes, corridorRoom))

  const labels = rooms.filter((room) => room.label && room.kind !== 'circulacao').map((room) => ({ text: room.label, x: room.x + room.w / 2, y: room.kind === 'piscina' ? 0.2 : FLOOR_H, z: room.z + room.d / 2 }))
  const extras: string[] = []
  const drawn = new Set(['Varanda gourmet', ...(pool ? ['Piscina'] : []), ...(grill && (isHouse || gourmet) ? ['Churrasqueira'] : []), ...(sauna ? ['Sauna'] : []), ...(isHouse ? ['Quintal'] : [])])
  leisure.filter((item) => !drawn.has(item)).forEach((item) => extras.push(item))
  if (!isHouse && parking > 0) extras.unshift(parking > 1 ? `${parking} vagas de garagem` : '1 vaga de garagem')
  if (isHouse && parking > 4) extras.unshift(`${parking} vagas (4 na maquete)`)
  service.filter((item) => ['Copa', 'Despensa'].includes(item)).forEach((item) => extras.push(item))

  const summary = [
    `${bedrooms} ${bedrooms === 1 ? 'quarto' : 'quartos'}${suites ? ` (${suites} ${suites === 1 ? 'suíte' : 'suítes'})` : ''}`,
    `${property.bathrooms || 0} ${property.bathrooms === 1 ? 'banheiro' : 'banheiros'}`,
    listed ? `${Math.round(listed).toLocaleString('pt-BR')} m²` : '',
  ].filter(Boolean)

  const maxY = boxes.reduce((max, box) => Math.max(max, box.y + box.h), 0)
  return { rooms, boxes, labels, bounds: { minX: minX - 0.25, maxX: maxX + 0.25, minZ: minZ - 0.25, maxZ: maxZ + 0.25, maxY }, extras, summary }
}

/** Paredes com vãos de porta. Segmentos colineares viram uma parede só; as verticais param nas horizontais. */
function walls(rooms: Room[], doors: Door[], boxes: Box[]) {
  const closed = rooms.filter((room) => !['varanda', 'garagem', 'piscina', 'churrasqueira', 'sauna'].includes(room.kind))
  const open = rooms.filter((room) => room.kind === 'varanda')
  type Lines = Map<number, Array<[number, number]>>
  const collect = (list: Room[]) => {
    const h: Lines = new Map()
    const v: Lines = new Map()
    const add = (map: Lines, at: number, a: number, b: number) => { const key = round(at); map.set(key, [...(map.get(key) ?? []), [round(a), round(b)]]) }
    list.forEach((room) => {
      add(h, room.z, room.x, room.x + room.w)
      add(h, room.z + room.d, room.x, room.x + room.w)
      add(v, room.x, room.z, room.z + room.d)
      add(v, room.x + room.w, room.z, room.z + room.d)
    })
    return { h, v }
  }
  const union = (spans: Array<[number, number]>) => {
    const sorted = [...spans].sort((a, b) => a[0] - b[0])
    const out: Array<[number, number]> = []
    sorted.forEach(([a, b]) => {
      const last = out[out.length - 1]
      if (last && a <= last[1] + 0.02) last[1] = Math.max(last[1], b)
      else out.push([a, b])
    })
    return out
  }
  const subtract = (spans: Array<[number, number]>, cut: [number, number]) => spans.flatMap(([a, b]): Array<[number, number]> => {
    if (cut[1] <= a || cut[0] >= b) return [[a, b]]
    return ([[a, cut[0]], [cut[1], b]] as Array<[number, number]>).filter(([p, q]) => q - p > 0.03)
  })
  const high = collect(closed)
  const low = collect(open)
  const finish = (lines: Lines, axis: 'h' | 'v', other?: Lines) => {
    const result = new Map<number, Array<[number, number]>>()
    lines.forEach((spans, at) => {
      let merged = union(spans)
      other?.get(at)?.forEach((span) => { merged = union(merged).flatMap((piece) => subtract([piece], span)) })
      doors.filter((door) => door.axis === axis && Math.abs(door.at - at) < 0.01).forEach((door) => { merged = merged.flatMap((piece) => subtract([piece], [door.from + (axis === 'h' ? 0 : 0), door.to])) })
      if (merged.length) result.set(at, merged)
    })
    return result
  }
  // Na vertical, as portas são relativas ao início do cômodo (z = 0 da faixa social); ajuste já vem em metros absolutos.
  const hHigh = finish(high.h, 'h')
  const hLow = finish(low.h, 'h', high.h)
  // As horizontais ganham meia espessura nas pontas para fechar os cantos, menos nas pontas que dão para uma porta.
  const isDoorEdge = (at: number, x: number) => doors.some((door) => door.axis === 'h' && Math.abs(door.at - at) < 0.01 && (Math.abs(door.from - x) < 0.01 || Math.abs(door.to - x) < 0.01))
  const emitted: Array<{ z: number; a: number; b: number }> = []
  const emitH = (lines: Map<number, Array<[number, number]>>, height: number) => lines.forEach((spans, at) => spans.forEach(([a, b]) => {
    const left = isDoorEdge(at, a) ? a : a - WALL / 2
    const right = isDoorEdge(at, b) ? b : b + WALL / 2
    emitted.push({ z: at, a: left, b: right })
    boxes.push({ x: left, y: FLOOR_H, z: at - WALL / 2, w: right - left, h: height, d: WALL, color: palette.wall, top: palette.wallTop })
  }))
  emitH(hHigh, WALL_H)
  emitH(hLow, LOW_H)
  const emitV = (lines: Map<number, Array<[number, number]>>, height: number) => lines.forEach((spans, at) => {
    let pieces = spans
    emitted.forEach(({ z, a, b }) => {
      if (at + WALL / 2 > a + 1e-6 && at - WALL / 2 < b - 1e-6) pieces = pieces.flatMap((piece) => subtract([piece], [z - WALL / 2, z + WALL / 2]))
    })
    pieces.forEach(([a, b]) => boxes.push({ x: at - WALL / 2, y: FLOOR_H, z: a, w: WALL, h: height, d: b - a, color: palette.wall, top: palette.wallTop }))
  })
  emitV(finish(high.v, 'v'), WALL_H)
  emitV(finish(low.v, 'v', high.v), LOW_H)
}

function car(boxes: Box[], x: number, z: number) {
  boxes.push({ x, y: 0.08, z, w: 1.8, h: 0.5, d: 4.3, color: palette.car, top: palette.car })
  boxes.push({ x: x + 0.15, y: 0.58, z: z + 1.25, w: 1.5, h: 0.42, d: 2.0, color: palette.carTop, top: palette.car })
}

function poolBoxes(boxes: Box[], x: number, z: number, w: number, d: number, y = 0) {
  boxes.push({ x, y, z, w, h: 0.12, d, color: palette.counter, top: palette.counter })
  boxes.push({ x: x + 0.3, y: y + 0.12, z: z + 0.3, w: w - 0.6, h: 0.02, d: d - 0.6, color: palette.water, top: palette.water })
}

/** Móveis simples, longe da parede do corredor (onde ficam as portas). */
function furnish(room: Room, boxes: Box[], corridor: Room | null) {
  const inset = WALL / 2 + 0.08
  const x0 = room.x + inset
  const z0 = room.z + inset
  const w = room.w - inset * 2
  const d = room.d - inset * 2
  if (w < 0.9 || d < 0.9) return
  const put = (x: number, z: number, bw: number, bd: number, h: number, color: string, top?: string, y = BASE) => {
    if (bw <= 0.05 || bd <= 0.05) return
    boxes.push({ x: round(x), y, z: round(z), w: round(bw), h, d: round(bd), color, top })
  }
  // Lado das portas: a faixa social abre para trás (corredor) e a íntima para a frente.
  const doorsFront = !!corridor && room.z > corridor.z
  switch (room.kind) {
    case 'sala': {
      // TV na parede da frente, sofá encostado na de trás (lado esquerdo; a porta do corredor fica à direita).
      const sofaW = Math.min(2.4, w * 0.55)
      const sx = x0 + 0.1
      const backZ = z0 + d - 0.24
      const seatZ = backZ - 0.85
      put(sx, seatZ, sofaW, 0.85, 0.42, palette.sofa, palette.sofa)
      put(sx, backZ, sofaW, 0.22, 0.78, palette.sofa, '#8a8f80')
      const tvW = Math.min(1.8, sofaW)
      put(sx + (sofaW - tvW) / 2, z0 + 0.02, tvW, 0.42, 0.5, palette.dark, '#4a4b44')
      const rugTop = z0 + 0.6
      if (seatZ + 0.4 - rugTop > 0.8) put(sx, rugTop, sofaW, seatZ + 0.4 - rugTop, 0.012, palette.rug, palette.rug, FLOOR_H)
      if (seatZ - 0.75 > z0 + 0.6) put(sx + sofaW / 2 - 0.5, seatZ - 0.75, 1.0, 0.55, 0.36, palette.woodDark, palette.wood)
      const tableZ = Math.max(z0 + 0.62, z0 + d / 2 - 0.75)
      if (w > 4.2 && tableZ + 1.1 < z0 + d - 0.05) put(x0 + w - 1.6, tableZ, 1.3, 1.1, 0.74, palette.woodDark, palette.wood)
      if (w > 3) put(x0 + w - 0.52, z0 + 0.05, 0.45, 0.45, 0.7, palette.plant, '#7f9c69')
      break
    }
    case 'cozinha': {
      put(x0 + 0.02, z0 + 0.02, w - 0.04, 0.62, 0.9, palette.counter, palette.stone)
      if (w > 2.4 && d > 2.8) put(x0 + w / 2 - 0.6, z0 + d / 2 + 0.1, 1.2, 0.8, 0.9, palette.counter, palette.stone)
      break
    }
    case 'servico':
      put(x0 + 0.02, z0 + 0.02, Math.min(0.62, w * 0.45), 0.62, 0.85, '#f8f8f6', '#e9eae8')
      if (w > 1.4) put(x0 + 0.72, z0 + 0.02, Math.min(0.6, w - 0.8), 0.5, 0.8, palette.counter, palette.stone)
      break
    case 'quarto':
    case 'suite':
    case 'dependencia': {
      if (!room.label) { // closet da suíte
        put(x0, room.z + inset, w, 0.55, 0.95, palette.woodDark, palette.wood)
        break
      }
      const double = room.kind === 'suite'
      const bw = Math.min(double ? 1.6 : room.kind === 'dependencia' ? 0.9 : 1.2, w - 0.9)
      const bd = Math.min(2.0, d - 0.9)
      if (bw < 0.7 || bd < 1.3) break
      const wardrobe = w >= bw + 1.9 && d > 2.6
      const free = w - (wardrobe ? 0.7 : 0)
      const bx = x0 + (free - bw) / 2
      // Cabeceira na parede oposta às portas.
      const bz = doorsFront ? z0 + d - 0.1 - bd : z0 + 0.1
      put(bx, bz, bw, bd, 0.42, palette.fabric, palette.fabric)
      const pillowZ = doorsFront ? bz + bd - 0.44 : bz + 0.08
      put(bx + 0.1, pillowZ, bw / 2 - 0.15, 0.36, 0.1, palette.pillow, palette.pillow, BASE + 0.42)
      put(bx + bw / 2 + 0.05, pillowZ, bw / 2 - 0.15, 0.36, 0.1, palette.pillow, palette.pillow, BASE + 0.42)
      put(bx + 0.03, doorsFront ? bz + 0.05 : bz + bd * 0.45, bw - 0.06, bd * 0.5, 0.06, palette.gold, '#b89c6c', BASE + 0.42)
      if (bx - 0.5 >= x0) put(bx - 0.48, doorsFront ? bz + bd - 0.42 : bz, 0.42, 0.4, 0.5, palette.woodDark, palette.wood)
      if (wardrobe) put(x0 + w - 0.6, z0 + d / 2 - 0.6, 0.58, 1.2, 1.0, palette.woodDark, palette.wood)
      break
    }
    case 'banho': {
      put(x0 + 0.04, doorsFront ? z0 + d - 0.5 : z0 + 0.04, Math.min(0.95, w * 0.5), 0.46, 0.85, palette.counter, '#f9f9f7')
      if (w > 1.3) put(x0 + w - 0.48, doorsFront ? z0 + d - 0.65 : z0 + 0.06, 0.42, 0.6, 0.42, '#f6f6f4', '#ffffff')
      if (d > 1.7) put(x0 + w - Math.min(1.0, w * 0.55), doorsFront ? z0 + 0.04 : z0 + d - Math.min(1.0, d * 0.45), Math.min(1.0, w * 0.55) - 0.04, Math.min(0.95, d * 0.45), 0.02, palette.glass, palette.glass, FLOOR_H)
      break
    }
    case 'varanda': {
      if (room.label === 'Terraço') { put(x0 + 0.2, z0 + 0.2, 1.8, 0.7, 0.35, palette.fabric, palette.fabric); break }
      const tw = Math.min(1.2, w * 0.3)
      if (d > 1.4) put(x0 + w * 0.2, z0 + d / 2 - Math.min(0.8, d - 0.6) / 2, tw, Math.min(0.8, d - 0.6), 0.74, palette.woodDark, palette.wood)
      if (w > 3 && x0 + w * 0.2 > x0 + 0.6) put(x0 + 0.08, z0 + 0.08, 0.42, 0.42, 0.7, palette.plant, '#7f9c69')
      if (room.label === 'Varanda gourmet' && w > 2.8) put(x0 + w * 0.6, z0 + 0.04, Math.min(1.6, w * 0.36), 0.6, 0.9, palette.brick, palette.counter)
      else if (w > 2.4) put(x0 + w - 0.5, z0 + 0.08, 0.42, 0.42, 0.55, palette.plant, '#7f9c69')
      break
    }
    default:
  }
}
