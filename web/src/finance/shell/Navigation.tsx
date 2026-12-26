import { Brand } from '../../ui/Brand'
import { secondary } from '../../ui/classes'
import { Icon } from '../../ui/Icon'

export const destinations = {
  wallet: { label: 'Carteira', title: 'Resumo mensal' },
  planning: { label: 'Planejamento', title: 'Planejamento' },
  analytics: { label: 'Análises', title: 'Análises financeiras' },
  transactions: { label: 'Lançamentos', title: 'Lançamentos' },
  settings: { label: 'Configurações', title: 'Configurações' },
} as const
export type FinanceView = keyof typeof destinations
const mainViews = ['wallet', 'planning', 'analytics', 'transactions'] as const

export function Navigation({
  view,
  email,
  select,
  close,
  signOut,
}: {
  view: FinanceView
  email?: string
  select: (view: FinanceView) => void
  close?: () => void
  signOut?: () => void
}) {
  function item(id: FinanceView) {
    return (
      <button
        key={id}
        type="button"
        aria-current={view === id ? 'page' : undefined}
        onClick={() => select(id)}
        className="control-motion group flex min-h-11 w-full items-center gap-3 rounded-xs border-s-3 border-transparent px-3 text-left type-ui font-bold hover:bg-(--surface-hover) aria-[current=page]:border-(--border-selected) aria-[current=page]:bg-(--surface-selected) aria-[current=page]:text-(--text-accent)"
      >
        <Icon
          name={id}
          className="size-7 rounded-full bg-(--surface-tint) p-1 text-(--text-accent) group-aria-[current=page]:bg-(--surface-accent) group-aria-[current=page]:text-(--text-on-fill)"
        />
        {destinations[id].label}
      </button>
    )
  }
  return (
    <nav aria-label="Navegação financeira" className="flex min-h-full flex-col p-6">
      <div className="mb-8 flex items-center justify-between gap-2 px-2 pt-3">
        <Brand />
        {close && (
          <button
            type="button"
            aria-label="Fechar navegação"
            onClick={close}
            className="grid size-11 place-items-center rounded-full bg-(--surface-selected)"
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <p className="mb-2 px-3 type-caps text-(--text-muted)">Finanças</p>
      <div className="grid gap-1">{mainViews.map(item)}</div>
      <div className="mt-auto pt-8">
        {item('settings')}
        <div className="mt-3 flex items-center gap-3 border-t border-(--border-subtle) px-3 pt-4">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-(--surface-selected) type-ui font-bold text-(--text-accent)"
          >
            {email?.[0]?.toUpperCase() ?? 'EZ'}
          </span>
          <div className="min-w-0">
            <p className="type-micro font-bold">Conta pessoal</p>
            <p className="mt-1 type-micro text-(--text-muted) [overflow-wrap:anywhere]">{email}</p>
          </div>
        </div>
        {signOut && (
          <button type="button" className={`mt-4 w-full sm:hidden ${secondary}`} onClick={signOut}>
            Sair
          </button>
        )}
      </div>
    </nav>
  )
}
