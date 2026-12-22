import { categories, type Category } from '../model/categories'
import { money } from '../model/money'
import { rankCategories } from '../model/summary'
import type { Item } from '../model/transaction'
import { panel, subtitle } from '../../ui/classes'

const shown = 4

export function TopExpenses({
  items,
  category,
  disabled,
  select,
}: {
  items: Item[]
  category: Category | ''
  disabled: boolean
  select: (category: Category | '') => void
}) {
  const ranked = rankCategories(items.filter(item => item.kind === 'expense')).slice(0, shown)
  const top = ranked[0]?.[1]
  if (!top) return null
  return (
    <section className={`min-w-0 px-2 py-4 ${panel}`} aria-labelledby="top-expenses-title">
      <h2 id="top-expenses-title" className={`px-2 ${subtitle}`}>
        Maiores despesas
      </h2>
      <ul className="mt-2" role="list">
        {ranked.map(([id, total]) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={category === id}
              disabled={disabled}
              onClick={() => select(category === id ? '' : id)}
              className="control-motion block min-h-11 w-full rounded-xs px-2 py-2 text-left type-ui enabled:hover:bg-(--surface-hover) aria-pressed:bg-(--surface-selected)"
            >
              <span className="flex flex-wrap justify-between gap-x-3">
                <span>{categories[id]}</span>{' '}
                <span className="font-semibold tabular-nums [overflow-wrap:anywhere]">{money(total)}</span>
              </span>
              <span
                aria-hidden="true"
                style={{ width: `${(total / top) * 100}%` }}
                className="mt-1 block h-2 min-w-1 rounded-e-sm border border-(--flow-expense-stroke) bg-(--flow-expense)"
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
