// Inteligência Imobiliária: visão do mercado, avaliação mercadológica e histórico.
import { useEffect, useRef, useState } from 'react'
import { ChartNoAxesCombined, History, Scale } from 'lucide-react'
import type { PropertyStatus } from '../types'
import MarketHistory from './MarketHistory'
import MarketIntelligence from './MarketIntelligence'
import PropertyValuation from './PropertyValuation'

/** No celular as três abas cabem na tela com o nome curto. */
const shortNames: Record<Tab, string> = { mercado: 'Mercado', avaliacao: 'Avaliação', historico: 'Histórico' }
type Tab = 'mercado' | 'avaliacao' | 'historico'
const tabs: Array<[Tab, string, React.ReactNode]> = [['mercado', 'Visão do mercado', <ChartNoAxesCombined size={14} />], ['avaliacao', 'Avaliação Mercadológica', <Scale size={14} />], ['historico', 'Histórico e Tendências', <History size={14} />]]
const STORAGE_KEY = 'rds-intelligence-tab'

export default function IntelligenceHub({ statusNames, readOnly }: { statusNames: Record<PropertyStatus, string>; readOnly: boolean }) {
  const [tab, setTab] = useState<Tab>(() => tabs.find(([key]) => key === sessionStorage.getItem(STORAGE_KEY))?.[0] ?? 'mercado')
  // A aba já aberta continua montada: trocar de aba não perde filtros nem uma avaliação em andamento.
  const [visited, setVisited] = useState<Tab[]>([tab])
  const [region, setRegion] = useState({ name: '', request: 0 })
  const open = (next: Tab) => { sessionStorage.setItem(STORAGE_KEY, next); setVisited((current) => [...new Set([...current, next])]); setTab(next) }
  // No celular as abas rolam para o lado: mantém a ativa à vista.
  const tabList = useRef<HTMLDivElement>(null)
  useEffect(() => { const list = tabList.current, active = list?.querySelector<HTMLElement>('.is-active'); if (list && active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2 }, [tab])
  return <>
    <div ref={tabList} className="metrics-tabs mh-tabs" role="tablist" aria-label="Inteligência Imobiliária">
      {tabs.map(([key, label, icon]) => <button key={key} type="button" role="tab" aria-selected={tab === key} aria-label={label} className={tab === key ? 'is-active' : ''} onClick={() => open(key)}>{icon} <span className="tab-full">{label}</span><span className="tab-short" aria-hidden="true">{shortNames[key]}</span></button>)}
    </div>
    {visited.includes('mercado') && <div hidden={tab !== 'mercado'}><MarketIntelligence statusNames={statusNames} onHistory={(name) => { setRegion((current) => ({ name, request: current.request + 1 })); open('historico'); window.scrollTo({ top: 0 }) }} /></div>}
    {visited.includes('avaliacao') && <div hidden={tab !== 'avaliacao'}><PropertyValuation statusNames={statusNames} readOnly={readOnly} /></div>}
    {visited.includes('historico') && <div hidden={tab !== 'historico'}><MarketHistory key={region.request} initialRegion={region.name} statusNames={statusNames} readOnly={readOnly} /></div>}
  </>
}
