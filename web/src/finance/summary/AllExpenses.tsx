import type { Category } from '../model/categories'
import { money } from '../model/money'
import { roundButton, subtitle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { SheetDialog } from '../../ui/SheetDialog'
import { CategoryBar } from './CategoryBar'

// Painel com todas as categorias de gasto do mês. Só a lista rola.
export function AllExpenses({
  open,
  dismiss,
  month,
  ranked,
  category,
  select,
}: {
  open: boolean
  dismiss: () => void
  month: string
  ranked: [Category, number][]
  category: Category | ''
  select: (category: Category | '') => void
}) {
  const total = ranked.reduce((sum, [, cents]) => sum + cents, 0)
  const top = ranked[0]?.[1] ?? 1
  return (
    <SheetDialog
      open={open}
      dismiss={dismiss}
      labelledBy="all-expenses-title"
      className="max-sm:h-auto! max-sm:max-h-[88dvh]!"
      header={
        <header className="flex shrink-0 items-start gap-3 border-b border-(--border-subtle) px-4 pt-4 pb-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 id="all-expenses-title" className={subtitle}>
              Para onde foi
            </h2>
            <p className="type-ui text-(--text-muted)">
              {money(total)} em {ranked.length} categorias, {month}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={dismiss}
            className={`${roundButton} hover:bg-(--surface-hover)`}
          >
            <Icon name="close" />
          </button>
        </header>
      }
    >
      {open ? (
        <ul role="list" className="py-2">
          {ranked.map(([id, cents], index) => (
            <CategoryBar
              key={id}
              category={id}
              cents={cents}
              share={(cents / top) * 100}
              delay={Math.min(index, 12) * 22}
              selected={category === id}
              select={select}
            />
          ))}
        </ul>
      ) : null}
    </SheetDialog>
  )
}
