import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Brand } from './ui/Brand'
import { primary, secondary, title as titleStyle } from './ui/classes'
import { Icon } from './ui/Icon'

const destinations = {
  wallet: { label: 'Carteira', title: 'Resumo mensal' },
  cards: { label: 'Cartões', title: 'Cartões' },
  analytics: { label: 'Análises', title: 'Análises financeiras' },
  transactions: { label: 'Lançamentos', title: 'Lançamentos' },
  settings: { label: 'Configurações', title: 'Configurações' },
} as const
export type FinanceView = keyof typeof destinations
const mainViews = ['wallet', 'cards', 'analytics', 'transactions'] as const
const rail = 'border-e border-(--frame) bg-(--rail) text-(--rail-ink)'

function Navigation({ view, email, select, close }: { view: FinanceView; email?: string; select: (view: FinanceView) => void; close?: () => void }) {
  function item(id: FinanceView) {
    return <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => select(id)}
      className="control-motion group flex min-h-11 w-full items-center gap-3 rounded-xs border-s-3 border-transparent px-3 text-left text-sm font-bold hover:bg-(--rail-hover) aria-[current=page]:border-(--action) aria-[current=page]:bg-(--rail-hover) aria-[current=page]:text-(--rail-accent)">
      <Icon name={id} className="size-7 rounded-full bg-(--wash) p-1 text-(--action-hover) group-aria-[current=page]:bg-(--action) group-aria-[current=page]:text-(--paper)" />{destinations[id].label}
    </button>
  }
  return <nav aria-label="Navegação financeira" className="flex min-h-full flex-col p-5">
    <div className="mb-8 flex items-center justify-between gap-2 px-2 pt-3">
      <Brand />
      {close && <button type="button" autoFocus aria-label="Fechar navegação" onClick={close} className="grid size-11 place-items-center rounded-full bg-(--rail-hover)"><Icon name="close" /></button>}
    </div>
    <p className="mb-2 px-3 text-xs font-bold uppercase tracking-widest text-(--rail-muted)">Finanças</p>
    <div className="grid gap-1">{mainViews.map(item)}</div>
    <div className="mt-auto pt-10">
      {item('settings')}
      <div className="mt-3 flex items-center gap-3 border-t border-(--rail-hover) px-3 pt-4">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-(--rail-hover) text-sm font-bold text-(--rail-accent)">{email?.[0]?.toUpperCase() ?? 'EZ'}</span>
        <div className="min-w-0"><p className="text-xs font-bold">Conta pessoal</p><p className="mt-0.5 text-xs text-(--rail-muted) [overflow-wrap:anywhere]">{email}</p></div>
      </div>
    </div>
  </nav>
}

export function FinanceShell({ view, email, busy, select, signOut, editor, onRegister, children }: {
  view: FinanceView; email?: string; busy: boolean; select: (view: FinanceView) => void; signOut: () => void; editor: boolean; onRegister: (trigger: HTMLButtonElement) => void; children: ReactNode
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

  return <div className="min-h-screen lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
    <a href="#monthly-title" className="sr-only bg-(--paper) p-3 font-bold text-(--link) focus:not-sr-only focus:absolute focus:z-10">Pular para o conteúdo</a>
    <aside className={`hidden self-start lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto ${rail}`}>
      <Navigation view={view} email={email} select={navigate} />
    </aside>
    <dialog ref={dialog} id="finance-menu" aria-label="Menu financeiro" onClose={() => setMenuOpen(false)}
      className={`m-0 ms-auto h-dvh max-h-none w-[min(18.75rem,calc(100%-1rem))] max-w-none overflow-y-auto overscroll-contain backdrop:bg-(--backdrop) ${rail}`}>
      <Navigation view={view} email={email} select={navigate} close={() => dialog.current?.close()} />
    </dialog>
    <div className="min-w-0">
      <header className="border-b border-(--line) bg-(--paper)">
        <div className="mx-auto flex min-h-[5.5rem] max-w-[75rem] flex-wrap items-center justify-between gap-x-5 gap-y-2 px-[clamp(1rem,3.3vw,2rem)] py-3">
          <div className="min-w-0 flex-1 basis-[10rem]">
            <p className="text-xs font-bold uppercase tracking-[.14em] text-(--muted)">Finanças pessoais</p>
            <h1 ref={title} id="monthly-title" tabIndex={-1} className={`mt-1 w-fit max-w-full [overflow-wrap:anywhere] ${titleStyle}`}>{destinations[view].title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editor && <button type="button" aria-haspopup="dialog" onClick={event => onRegister(event.currentTarget)} className={`inline-flex items-center gap-1.5 ${primary}`}>
              <Icon name="plus" className="size-4" /> Registrar
            </button>}
            <button type="button" className={`${secondary} text-sm`} disabled={busy} onClick={signOut}>Sair</button>
            <button type="button" aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="finance-menu" aria-label="Abrir navegação"
              onClick={() => { dialog.current?.showModal(); setMenuOpen(true) }} className={`${secondary} grid w-11 place-items-center px-0! lg:hidden`}>
              <Icon name="menu" />
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[75rem] gap-5 px-[clamp(1rem,3.3vw,2rem)] py-5 lg:py-6">{children}</div>
    </div>
  </div>
}
