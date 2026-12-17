// Inteligência Imobiliária: visão do mercado e avaliação mercadológica.
import { useState } from 'react'
import { ChartNoAxesCombined, Scale } from 'lucide-react'
import type { PropertyStatus } from '../types'
import MarketIntelligence from './MarketIntelligence'
import PropertyValuation from './PropertyValuation'

type Tab = 'mercado' | 'avaliacao'
const STORAGE_KEY = 'rds-intelligence-tab'

export default function IntelligenceHub({ statusNames, readOnly }: { statusNames: Record<PropertyStatus, string>; readOnly: boolean }) {
  const [tab, setTab] = useState<Tab>(() => sessionStorage.getItem(STORAGE_KEY) === 'avaliacao' ? 'avaliacao' : 'mercado')
  // A aba já aberta continua montada: trocar de aba não perde filtros nem uma avaliação em andamento.
  const [visited, setVisited] = useState<Tab[]>([tab])
  const open = (next: Tab) => { sessionStorage.setItem(STORAGE_KEY, next); setVisited((current) => [...new Set([...current, next])]); setTab(next) }
  return <>
    <div className="metrics-tabs" role="tablist" aria-label="Inteligência Imobiliária">
      <button type="button" role="tab" aria-selected={tab === 'mercado'} className={tab === 'mercado' ? 'is-active' : ''} onClick={() => open('mercado')}><ChartNoAxesCombined size={14} /> Visão do mercado</button>
      <button type="button" role="tab" aria-selected={tab === 'avaliacao'} className={tab === 'avaliacao' ? 'is-active' : ''} onClick={() => open('avaliacao')}><Scale size={14} /> Avaliação Mercadológica</button>
    </div>
    {visited.includes('mercado') && <div hidden={tab !== 'mercado'}><MarketIntelligence statusNames={statusNames} /></div>}
    {visited.includes('avaliacao') && <div hidden={tab !== 'avaliacao'}><PropertyValuation statusNames={statusNames} readOnly={readOnly} /></div>}
  </>
}
