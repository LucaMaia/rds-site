import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ExternalLink, LogOut, Menu, RotateCw, X } from 'lucide-react'

export interface AdminNavItem { key: string; label: string; short?: string; icon: React.ReactNode; active: boolean; badge?: number; open: () => void }

/** Navegação do painel no celular: atalhos fixos embaixo e o menu completo em uma folha. No computador não aparece (CSS). */
export function AdminMobileNav({ items, shortcuts, menuOpen, onOpenMenu, onCloseMenu, userName, roleName, onLogout }: {
  items: AdminNavItem[]
  shortcuts: string[]
  menuOpen: boolean
  onOpenMenu: () => void
  onCloseMenu: () => void
  userName: string
  roleName: string
  onLogout: () => void
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onCloseMenu)
  onCloseRef.current = onCloseMenu
  useEffect(() => {
    if (!menuOpen) return
    const previousFocus = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseRef.current() }
    // Virou tela larga (girou o aparelho): a folha não existe lá.
    const wide = window.matchMedia('(min-width: 761px)')
    const onWide = () => { if (wide.matches) onCloseRef.current() }
    window.addEventListener('keydown', onKeyDown)
    wide.addEventListener('change', onWide)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      wide.removeEventListener('change', onWide)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus?.({ preventScroll: true })
    }
  }, [menuOpen])

  return <>
    <nav className="admin-tabbar" aria-label="Atalhos">
      {shortcuts.map((key) => items.find((item) => item.key === key)).filter((item): item is AdminNavItem => Boolean(item)).map((item) => <button key={item.key} type="button" className={item.active ? 'is-active' : ''} aria-current={item.active ? 'page' : undefined} onClick={item.open}>{item.icon}<span>{item.short ?? item.label}</span></button>)}
      {/* O menu completo do painel fica aqui embaixo, ao alcance do polegar. */}
      <button type="button" className={menuOpen ? 'is-active' : ''} aria-expanded={menuOpen} aria-haspopup="dialog" onClick={onOpenMenu}><Menu size={19} /><span>Menu</span></button>
    </nav>
    {menuOpen && createPortal(<div className="admin-menu-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onCloseMenu() }}>
      <div className="admin-menu-sheet" role="dialog" aria-modal="true" aria-label="Menu do painel">
        <header><div><strong>{userName}</strong><small>{roleName}</small></div><button type="button" ref={closeRef} onClick={onCloseMenu} aria-label="Fechar menu"><X size={18} /></button></header>
        <div className="admin-menu-grid">
          {items.map((item) => <button key={item.key} type="button" className={item.active ? 'is-active' : ''} aria-current={item.active ? 'page' : undefined} onClick={() => { onCloseMenu(); item.open() }}>{item.icon}<span>{item.label}</span>{item.badge != null && <em>{item.badge}</em>}</button>)}
        </div>
        <footer><button type="button" onClick={() => window.location.reload()}><RotateCw size={15} /> Atualizar</button><Link to="/" onClick={onCloseMenu}><ExternalLink size={15} /> Ver site</Link><button type="button" onClick={() => { onCloseMenu(); onLogout() }}><LogOut size={15} /> Sair</button></footer>
      </div>
    </div>, document.body)}
  </>
}
