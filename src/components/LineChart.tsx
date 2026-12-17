// Gráfico de linhas do painel: uma escala, até 4 séries, com valores ao passar o mouse, tocar ou usar as setas.
import { useEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { dayText } from '../lib/marketHistory'

export interface LineSeries { name: string; points: Array<{ day: string; value: number | null; detail?: string }> }
/** Cores testadas para daltonismo, nesta ordem (no máximo 4). */
export const lineColors = ['#b07a12', '#2a6fb5', '#8a3d6e', '#1f9d8a']
const H = 240, LEFT = 58, RIGHT = 12, TOP = 14, BOTTOM = 30
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 2 })

function ticks(low: number, high: number, whole: boolean): number[] {
  const span = high - low || Math.abs(high) || 1, raw = span / 3, power = 10 ** Math.floor(Math.log10(raw))
  let step = [1, 2, 2.5, 5, 10].find((size) => size * power >= raw)! * power
  if (whole) step = Math.max(1, Math.ceil(step))
  const result: number[] = []
  for (let value = Math.floor(low / step) * step; ; value += step) { result.push(value); if (value >= high || result.length > 8) return result }
}

export function LineChart({ series, format, label, fromZero = false, empty }: { series: LineSeries[]; format: (value: number) => string; label: string; fromZero?: boolean; empty: string }) {
  const [active, setActive] = useState<number | null>(null)
  // Desenha na largura real: letras e traços ficam do mesmo tamanho em qualquer tela.
  const [W, setWidth] = useState(640)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(Math.max(240, Math.round(entry.contentRect.width) - 36)) })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])
  const days = [...new Set(series.flatMap((item) => item.points.filter((point) => point.value != null).map((point) => point.day)))].sort()
  if (days.length < 2) return <div ref={box}><p className="mi-empty"><Info size={16} />{empty}</p></div>
  const values = series.flatMap((item) => item.points.flatMap((point) => point.value == null ? [] : [point.value]))
  const scale = ticks(fromZero ? 0 : Math.min(...values), Math.max(...values, fromZero ? 1 : -Infinity), fromZero)
  const low = scale[0], high = scale[scale.length - 1], time = (day: string) => Date.parse(`${day}T12:00:00Z`)
  const x = (day: string) => LEFT + (time(day) - time(days[0])) / (time(days[days.length - 1]) - time(days[0])) * (W - LEFT - RIGHT)
  const y = (value: number) => TOP + (1 - (value - low) / (high - low || 1)) * (H - TOP - BOTTOM)
  const path = (item: LineSeries) => {
    // Intervalo sem amostra suficiente interrompe a linha: não ligamos pontos por cima da falta de dados.
    let drawing = false
    return item.points.map((point) => { if (point.value == null) { drawing = false; return '' } const step = `${drawing ? 'L' : 'M'}${x(point.day).toFixed(1)} ${y(point.value).toFixed(1)}`; drawing = true; return step }).join('')
  }
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    const area = event.currentTarget.getBoundingClientRect(), at = (event.clientX - area.left) / area.width * W
    setActive(days.reduce((best, day, index) => Math.abs(x(day) - at) < Math.abs(x(days[best]) - at) ? index : best, 0))
  }
  const shown = active == null ? null : days[Math.min(active, days.length - 1)]
  const labels = days.length <= 4 ? days : [0, 1, 2, 3].map((index) => days[Math.round(index * (days.length - 1) / 3)])
  return <div ref={box}><div className="mh-chart">
    {series.length > 1 && <div className="mh-legend">{series.map((item, index) => <span key={item.name}><i style={{ background: lineColors[index] }} />{item.name}</span>)}</div>}
    <div className="mh-plot"><svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} aria-label={`${label}. De ${dayText(days[0])} a ${dayText(days[days.length - 1])}. ${series.map((item) => { const last = item.points.filter((point) => point.value != null).at(-1); return last ? `${item.name}: ${format(last.value!)}` : `${item.name}: sem dados` }).join('; ')}`}
      onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
      onKeyDown={(event) => { const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (step) { event.preventDefault(); setActive((current) => Math.max(0, Math.min(days.length - 1, (current ?? (step > 0 ? -1 : days.length)) + step))) } }}>
      {scale.map((value) => <g key={value}><line x1={LEFT} x2={W - RIGHT} y1={y(value)} y2={y(value)} className="mh-grid" /><text x={LEFT - 9} y={y(value) + 4} textAnchor="end">{compact.format(value)}</text></g>)}
      {labels.map((day, index) => <text key={day} x={x(day)} y={H - 8} textAnchor={index === 0 ? 'start' : index === labels.length - 1 ? 'end' : 'middle'}>{dayText(day).slice(0, 5)}</text>)}
      {shown && <line x1={x(shown)} x2={x(shown)} y1={TOP} y2={H - BOTTOM} className="mh-cross" />}
      {series.map((item, index) => <g key={item.name}><path d={path(item)} stroke={lineColors[index]} />
        {item.points.filter((point, at, all) => point.value != null && (point.day === shown || (shown == null && !all.slice(at + 1).some((next) => next.value != null)))).map((point) => <circle key={point.day} cx={x(point.day)} cy={y(point.value!)} r="5" fill={lineColors[index]} />)}</g>)}
    </svg>
    {shown && <div className="mh-tip" style={{ left: `${x(shown) / W * 100}%`, transform: `translateX(${x(shown) > W * .7 ? '-100%' : x(shown) < W * .3 ? '0' : '-50%'})` }} aria-live="polite"><small>{dayText(shown)}</small>{series.map((item, index) => { const point = item.points.find((entry) => entry.day === shown); return <span key={item.name}><i style={{ background: lineColors[index] }} /><b>{point?.value == null ? 'Sem dados' : format(point.value)}</b>{series.length > 1 && item.name}{point?.detail && <small>{point.detail}</small>}</span> })}</div>}</div>
  </div></div>
}
