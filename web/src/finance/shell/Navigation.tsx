import { Brand } from '../../ui/Brand'
import { Icon } from '../../ui/Icon'

export const destinations = {
  wallet: { label: 'Carteira', title: 'Resumo mensal' },
  cards: { label: 'Cartões', title: 'Cartões' },
  analytics: { label: 'Análises', title: 'Análises financeiras' },
  transactions: { label: 'Lançamentos', title: 'Lançamentos' },
  settings: { label: 'Configurações', title: 'Configurações' },
} as const
export type FinanceView = keyof typeof destinations
const mainViews = ['wallet', 'cards', 'analytics', 'transactions'] as const

export function Navigation({
  view,
  email,
  select,
  close,
}: {
  view: FinanceView
  email?: string
  select: (view: FinanceView) => void
  close?: () => void
}) {
  function item(id: FinanceView) {
    return (
      <button
        key={id}
        type="button"
        aria-current={view === id ? 'page' : undefined}
        onClick={() => select(id)}
        className="control-motion group flex min-h-11 w-full items-center gap-3 rounded-xs border-s-3 border-transparent px-3 text-left text-sm font-bold hover:bg-(--rail-hover) aria-[current=page]:border-(--action) aria-[current=page]:bg-(--rail-hover) aria-[current=page]:text-(--rail-accent)"
      >
        <Icon
          name={id}
          className="size-7 rounded-full bg-(--wash) p-1 text-(--action-hover) group-aria-[current=page]:bg-(--action) group-aria-[current=page]:text-(--paper)"
        />
        {destinations[id].label}
      </button>
    )
  }
  return (
    <nav aria-label="Navegação financeira" className="flex min-h-full flex-col p-5">
      <div className="mb-8 flex items-center justify-between gap-2 px-2 pt-3">
        <Brand />
        {close && (
          <button
            type="button"
            autoFocus
            aria-label="Fechar navegação"
            onClick={close}
            className="grid size-11 place-items-center rounded-full bg-(--rail-hover)"
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <p className="mb-2 px-3 text-xs font-bold uppercase tracking-widest text-(--rail-muted)">Finanças</p>
      <div className="grid gap-1">{mainViews.map(item)}</div>
      <div className="mt-auto pt-10">
        {item('settings')}
        <div className="mt-3 flex items-center gap-3 border-t border-(--rail-hover) px-3 pt-4">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-(--rail-hover) text-sm font-bold text-(--rail-accent)"
          >
            {email?.[0]?.toUpperCase() ?? 'EZ'}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold">Conta pessoal</p>
            <p className="mt-0.5 text-xs text-(--rail-muted) [overflow-wrap:anywhere]">{email}</p>
          </div>
        </div>
      </div>
    </nav>
  )
}
