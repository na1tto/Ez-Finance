import { useEffect, useRef, useState, type ReactNode } from 'react'
import { secondary } from './finance-style'

const iconPaths = {
  wallet: 'M3 6h16a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2V6Zm0 0 13-3v3m5 5h-6v4h6m-3-2h.01',
  cards: 'M3 5h18v14H3zM3 9h18M6 15h4m3 0h2',
  analytics: 'M3 3v18h18M7 16l4-5 4 2 5-7m-4 0h4v4',
  transactions: 'M4 7h15m-3-3 3 3-3 3m4 7H5m3-3-3 3 3 3',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.64 5.64l1.42 1.42m9.88 9.88 1.42 1.42m0-12.72-1.42 1.42m-9.88 9.88-1.42 1.42',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M6 18 18 6',
  plus: 'M12 5v14M5 12h14',
  chevron: 'm9 6 6 6-6 6',
  arrowUp: 'M7 17 17 7M7 7h10v10',
  arrowDown: 'M7 7l10 10M7 17h10V7',
  export: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
} as const

export function FinanceIcon({ name, className = 'size-5' }: { name: keyof typeof iconPaths; className?: string }) {
  return <svg aria-hidden="true" className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>
}

const destinations = {
  wallet: { label: 'Carteira', title: 'Resumo mensal' },
  cards: { label: 'Cartões', title: 'Cartões' },
  analytics: { label: 'Análises', title: 'Análises financeiras' },
  transactions: { label: 'Lançamentos', title: 'Lançamentos' },
  settings: { label: 'Configurações', title: 'Configurações' },
} as const
export type FinanceView = keyof typeof destinations
const mainViews = ['wallet', 'cards', 'analytics', 'transactions'] as const
const rail = 'bg-[--rail] text-[--rail-ink] [--focus:var(--rail-accent)]'

function Navigation({ view, email, select, close }: { view: FinanceView; email?: string; select: (view: FinanceView) => void; close?: () => void }) {
  function item(id: FinanceView) {
    return <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => select(id)}
      className="flex min-h-[3.5rem] w-full items-center gap-3 rounded-lg border-s-2 border-transparent px-3 text-left text-sm font-bold text-[--rail-muted] hover:bg-[--rail-hover] hover:text-[--rail-ink] aria-[current=page]:border-[--rail-accent] aria-[current=page]:bg-[--rail-hover] aria-[current=page]:text-[--rail-ink]">
      <FinanceIcon name={id} />{destinations[id].label}
    </button>
  }
  return <nav aria-label="Navegação financeira" className="flex min-h-full flex-col p-5">
    <div className="mb-8 flex items-center justify-between gap-2 px-2 pt-3">
      <span className="flex items-center gap-2.5 whitespace-nowrap font-bold"><b className="text-2xl tracking-tighter text-[--rail-accent]">EZ$</b><span>Ez Finance</span></span>
      {close && <button type="button" autoFocus aria-label="Fechar navegação" onClick={close} className="grid size-11 place-items-center rounded-full bg-[--rail-hover]"><FinanceIcon name="close" /></button>}
    </div>
    <p className="mb-2 px-3 text-xs font-bold uppercase tracking-widest text-[--rail-muted]">Finanças</p>
    <div className="grid gap-1">{mainViews.map(item)}</div>
    <div className="mt-auto pt-10">
      {item('settings')}
      <div className="mt-3 flex items-center gap-3 border-t border-[--rail-hover] px-3 pt-4">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[--rail-hover] text-sm font-bold text-[--rail-accent]">{email?.[0]?.toUpperCase() ?? 'EZ'}</span>
        <div className="min-w-0"><p className="text-xs font-bold">Conta pessoal</p><p className="mt-0.5 text-xs text-[--rail-muted] [overflow-wrap:anywhere]">{email}</p></div>
      </div>
    </div>
  </nav>
}

export function FinanceShell({ view, email, busy, select, signOut, editor, onRegister, children }: {
  view: FinanceView; email?: string; busy: boolean; select: (view: FinanceView) => void; signOut: () => void; editor: boolean; onRegister?: () => void; children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const previousView = useRef(view)

  useEffect(() => {
    const wide = matchMedia('(min-width: 64rem)')
    const closeWide = () => { if (wide.matches) dialog.current?.close() }
    wide.addEventListener('change', closeWide)
    return () => wide.removeEventListener('change', closeWide)
  }, [])
  useEffect(() => {
    if (previousView.current === view) return
    previousView.current = view
    title.current?.focus()
  }, [view])

  function navigate(next: FinanceView) {
    dialog.current?.close()
    select(next)
  }

  return <div className="min-h-screen lg:grid lg:grid-cols-[clamp(14rem,20.833vw,18.75rem)_minmax(0,1fr)]">
    <aside className={`hidden self-start lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto ${rail}`}>
      <Navigation view={view} email={email} select={navigate} />
    </aside>
    <dialog ref={dialog} id="finance-menu" aria-label="Menu financeiro" onClose={() => setMenuOpen(false)}
      className={`m-0 ms-auto h-dvh max-h-none w-[min(18.75rem,calc(100%-1rem))] max-w-none overflow-y-auto overscroll-contain backdrop:bg-black/45 ${rail}`}>
      <Navigation view={view} email={email} select={navigate} close={() => dialog.current?.close()} />
    </dialog>
    <div className="min-w-0">
      <header className="border-b border-[--line] bg-[--paper]">
        <div className="mx-auto flex min-h-[6.5rem] max-w-[90rem] flex-wrap items-center justify-between gap-x-5 gap-y-2 px-[clamp(1rem,3.3vw,3rem)] py-3">
          <div className="min-w-0 flex-1 basis-[10rem]">
            <p className="text-xs font-bold uppercase tracking-[.14em] text-[--muted]">Finanças pessoais</p>
            <h1 ref={title} id="monthly-title" tabIndex={-1} className="mt-1 text-[clamp(1.5rem,1.1rem+1.3vw,2rem)] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{destinations[view].title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editor && <a href="#expense-title" onClick={event => {
              if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) onRegister?.()
            }} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-[--action] px-3 text-sm font-bold text-[--paper] !no-underline hover:bg-[--action-hover]">
              <FinanceIcon name="plus" className="size-4" /> Registrar
            </a>}
            <button type="button" className={`${secondary} text-sm`} disabled={busy} onClick={signOut}>Sair</button>
            <button type="button" aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="finance-menu" aria-label="Abrir navegação"
              onClick={() => { dialog.current?.showModal(); setMenuOpen(true) }} className={`${secondary} grid w-11 place-items-center !px-0 lg:hidden`}>
              <FinanceIcon name="menu" />
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[90rem] gap-6 px-[clamp(1rem,3.3vw,3rem)] py-6 lg:py-8">{children}</div>
    </div>
  </div>
}
