import { primary } from '../../ui/classes'
import { Icon } from '../../ui/Icon'

export const destinations = {
  wallet: { label: 'Carteira', title: 'Carteira' },
  planning: { label: 'Planejamento', title: 'Planejamento' },
  analytics: { label: 'Análises', title: 'Análises financeiras' },
  transactions: { label: 'Lançamentos', title: 'Lançamentos' },
  settings: { label: 'Configurações', title: 'Configurações' },
} as const
export type FinanceView = keyof typeof destinations

const mainViews = ['wallet', 'planning', 'analytics', 'transactions'] as const
const leadingViews = ['wallet', 'planning'] as const
const trailingViews = ['analytics', 'transactions'] as const

export function Navigation({
  view,
  compact,
  select,
  onRegister,
}: {
  view: FinanceView
  compact: boolean
  select: (view: FinanceView) => void
  onRegister: (trigger: HTMLButtonElement) => void
}) {
  function railItem(id: FinanceView) {
    return (
      <button
        key={id}
        type="button"
        aria-current={view === id ? 'page' : undefined}
        onClick={() => select(id)}
        className="control-motion shell-nav-item group flex min-h-11 w-full items-center gap-3 rounded-sm px-3 text-left type-ui font-normal text-(--text-muted) hover:text-(--text-strong) aria-[current=page]:bg-(--surface-raised) aria-[current=page]:font-semibold aria-[current=page]:text-(--text-strong)"
      >
        <Icon name={id} className="size-5 group-aria-[current=page]:text-(--icon-accent)" />
        <span>{destinations[id].label}</span>
      </button>
    )
  }

  function dockItem(id: (typeof mainViews)[number]) {
    return (
      <button
        key={id}
        type="button"
        aria-current={view === id ? 'page' : undefined}
        onClick={() => select(id)}
        className="control-motion group flex min-h-[3.375rem] flex-col items-center justify-center gap-1 rounded-lg px-0 text-(--text-muted) hover:text-(--text-strong) aria-[current=page]:font-semibold aria-[current=page]:text-(--text-strong)"
      >
        <Icon name={id} className="size-5 group-aria-[current=page]:text-(--icon-accent)" />
        <span className="shell-dock-label max-[376px]:sr-only">{destinations[id].label}</span>
      </button>
    )
  }

  if (compact) {
    return (
      <nav
        aria-label="Navegação financeira"
        className="shell-dock fixed inset-x-3 bottom-3 z-20 mx-auto grid max-w-[34rem] grid-cols-[1fr_1fr_3.875rem_1fr_1fr] items-center rounded-xl border border-(--border-subtle) bg-(--surface-raised) p-2"
      >
        {leadingViews.map(dockItem)}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={event => onRegister(event.currentTarget)}
          className={`grid size-[3.375rem] place-items-center justify-self-center p-0! ${primary}`}
        >
          <Icon name="plus" className="size-6" />
          <span className="sr-only">Registrar</span>
        </button>
        {trailingViews.map(dockItem)}
      </nav>
    )
  }

  return (
    <nav aria-label="Navegação financeira" className="flex flex-1 flex-col gap-1">
      {mainViews.map(railItem)}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={event => onRegister(event.currentTarget)}
        className={`mt-4 inline-flex w-full items-center justify-center gap-2 ${primary}`}
      >
        <Icon name="plus" className="size-5" />
        <span>Registrar</span>
      </button>
      <div className="mt-auto pt-6">{railItem('settings')}</div>
    </nav>
  )
}
