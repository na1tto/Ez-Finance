import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Brand } from '../../ui/Brand'
import { title as titleStyle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { destinations, Navigation, type FinanceView } from './Navigation'

export type { FinanceView }

const compactQuery = '(width < 64rem)'

function subscribeCompact(onChange: () => void) {
  const query = matchMedia(compactQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

const isCompact = () => matchMedia(compactQuery).matches

export function FinanceShell({
  view,
  select,
  onRegister,
  back,
  month,
  toolbar,
  children,
}: {
  view: FinanceView
  select: (view: FinanceView) => void
  onRegister: (trigger: HTMLButtonElement) => void
  /** Volta à tela de origem, acima do título. */
  back?: ReactNode
  /** Seletor de mês, alinhado à direita do título. */
  month?: ReactNode
  /** Seletor secundário do recorte (categoria), numa linha abaixo do título. */
  toolbar?: ReactNode
  children: ReactNode
}) {
  const compact = useSyncExternalStore(subscribeCompact, isCompact, () => false)
  const title = useRef<HTMLHeadingElement>(null)
  const previousView = useRef(view)

  useEffect(() => {
    if (previousView.current === view) return
    previousView.current = view
    title.current?.focus()
  }, [view])

  const heading = (
    <h1
      ref={title}
      id="monthly-title"
      tabIndex={-1}
      className={`w-fit max-w-full [overflow-wrap:anywhere] ${titleStyle}`}
    >
      {destinations[view].title}
    </h1>
  )

  return (
    <div className="finance-shell mx-auto min-h-screen max-w-[85rem] lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)]">
      <a
        href="#monthly-title"
        className="sr-only rounded-sm bg-(--surface-raised) p-3 font-bold text-(--text-link) focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        Pular para o conteúdo
      </a>
      {compact ? (
        <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
          <Brand />
          <button
            type="button"
            aria-current={view === 'settings' ? 'page' : undefined}
            onClick={() => select('settings')}
            className="control-motion shell-nav-item grid size-11 shrink-0 place-items-center rounded-sm text-(--text-muted) hover:text-(--text-strong) aria-[current=page]:bg-(--surface-raised) aria-[current=page]:text-(--icon-accent)"
          >
            <Icon name="settings" className="size-5" />
            <span className="sr-only">Configurações</span>
          </button>
        </header>
      ) : (
        <aside className="sticky top-0 flex h-screen flex-col overflow-y-auto py-6 ps-4 pe-2">
          <div className="px-2 pb-6">
            <Brand />
          </div>
          <Navigation view={view} compact={false} select={select} onRegister={onRegister} />
        </aside>
      )}
      <div className="shell-main min-w-0 px-3 pt-2 lg:px-6 lg:pt-6 lg:pb-8">
        {back}
        {compact ? (
          <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-3 px-1 max-[376px]:flex-col max-[376px]:items-start">
            {heading}
            {month}
          </div>
        ) : (
          <header className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
            {heading}
            {month}
          </header>
        )}
        {toolbar ? <div className="mb-4 empty:hidden">{toolbar}</div> : null}
        <div className="grid gap-6">{children}</div>
      </div>
      {compact ? <Navigation view={view} compact select={select} onRegister={onRegister} /> : null}
    </div>
  )
}
