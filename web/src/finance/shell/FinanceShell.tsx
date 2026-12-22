import { useEffect, useRef, useState, type ReactNode } from 'react'
import { primary, secondary, title as titleStyle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { destinations, Navigation, type FinanceView } from './Navigation'

export type { FinanceView }

const rail = 'border-e border-(--border-panel) bg-(--surface-raised) text-(--text-strong)'

export function FinanceShell({
  view,
  email,
  busy,
  select,
  signOut,
  editor,
  onRegister,
  toolbar,
  children,
}: {
  view: FinanceView
  email?: string
  busy: boolean
  select: (view: FinanceView) => void
  signOut: () => void
  editor: boolean
  onRegister: (trigger: HTMLButtonElement) => void
  /** Controles do recorte, na linha do título (abaixo dela quando não cabem). */
  toolbar?: ReactNode
  children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const previousView = useRef(view)

  useEffect(() => {
    const wide = matchMedia('(min-width: 64rem)')
    const closeWide = () => {
      if (wide.matches) dialog.current?.close()
    }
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

  function leave() {
    dialog.current?.close()
    signOut()
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
      <a
        href="#monthly-title"
        className="sr-only bg-(--surface-raised) p-3 font-bold text-(--text-link) focus:not-sr-only focus:absolute focus:z-10"
      >
        Pular para o conteúdo
      </a>
      <aside className={`hidden self-start lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto ${rail}`}>
        <Navigation view={view} email={email} select={navigate} />
      </aside>
      <dialog
        ref={dialog}
        id="finance-menu"
        aria-label="Menu financeiro"
        onClose={() => setMenuOpen(false)}
        className={`m-0 ms-auto h-dvh max-h-none w-[min(18.75rem,calc(100%-1rem))] max-w-none overflow-y-auto overscroll-contain backdrop:bg-(--surface-backdrop) ${rail}`}
      >
        <Navigation view={view} email={email} select={navigate} close={() => dialog.current?.close()} signOut={leave} />
      </dialog>
      <div className="min-w-0">
        <header className="border-b border-(--border-subtle) bg-(--surface-raised)">
          <div className="mx-auto flex min-h-18 max-w-[75rem] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-(--page-gutter) py-3">
            <div className="min-w-0 flex-1 basis-32 xl:flex-none xl:basis-auto">
              <h1
                ref={title}
                id="monthly-title"
                tabIndex={-1}
                className={`w-fit max-w-full [overflow-wrap:anywhere] ${titleStyle}`}
              >
                {destinations[view].title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 xl:order-last">
              {editor && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={event => onRegister(event.currentTarget)}
                  className={`inline-flex items-center justify-center gap-2 max-sm:w-11 max-sm:px-0! ${primary}`}
                >
                  <Icon name="plus" className="size-4" />
                  <span className="max-sm:sr-only">Registrar</span>
                </button>
              )}
              <button type="button" className={`max-sm:hidden ${secondary}`} disabled={busy} onClick={signOut}>
                Sair
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                aria-controls="finance-menu"
                aria-label="Abrir navegação"
                onClick={() => {
                  dialog.current?.showModal()
                  setMenuOpen(true)
                }}
                className={`${secondary} grid w-11 place-items-center px-0! lg:hidden`}
              >
                <Icon name="menu" />
              </button>
            </div>
            {toolbar && <div className="min-w-0 basis-full xl:flex-1 xl:basis-0">{toolbar}</div>}
          </div>
        </header>
        <div className="mx-auto grid max-w-[75rem] gap-6 px-(--page-gutter) py-6 lg:py-6">{children}</div>
      </div>
    </div>
  )
}
