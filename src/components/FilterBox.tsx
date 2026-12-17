import { useState } from 'react'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'

/**
 * Filtros das listagens do painel. No computador ficam sempre à vista, como antes;
 * no celular viram uma barra "Filtros" que abre e fecha, para a listagem aparecer logo.
 */
export function FilterBox({ activeCount, resultLabel, children }: {
  activeCount: number
  /** Texto do botão que fecha os filtros no celular (listas que filtram na hora). */
  resultLabel?: string
  /** Recebe a função que fecha os filtros, para usar no botão de aplicar. */
  children: React.ReactNode | ((close: () => void) => React.ReactNode)
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return <div className={open ? 'filter-box is-open' : 'filter-box'}>
    <button type="button" className="filter-box-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <SlidersHorizontal size={16} aria-hidden="true" /><strong>Filtros</strong>
      <span className={activeCount ? 'filter-box-state is-active' : 'filter-box-state'}>{activeCount ? `${activeCount} ${activeCount === 1 ? 'ativo' : 'ativos'}` : 'Nenhum ativo'}</span>
      <ChevronDown size={17} aria-hidden="true" />
    </button>
    <div className="filter-box-body">
      {typeof children === 'function' ? children(close) : children}
      {resultLabel && <button type="button" className="button button-dark filter-box-done" onClick={close}>{resultLabel}</button>}
    </div>
  </div>
}
