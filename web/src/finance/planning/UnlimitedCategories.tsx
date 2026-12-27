import { CategoryIcon } from '../../ui/CategoryIcon'
import { panel, secondary, subtitle } from '../../ui/classes'
import type { BudgetView } from '../model/budget'
import { categories, type ExpenseCategory } from '../model/categories'
import { money } from '../model/money'
import { SeeEntries } from './SeeEntries'

export function UnlimitedCategories({
  rows,
  openLimit,
  openCategory,
}: {
  rows: BudgetView['unlimited']
  openLimit?: (categoryId: ExpenseCategory, trigger: HTMLButtonElement) => void
  openCategory?: (categoryId: ExpenseCategory) => void
}) {
  return (
    <section className={`min-w-0 p-4 lg:p-6 ${panel}`} aria-labelledby="unlimited-title">
      <h2 id="unlimited-title" className={`w-fit ${subtitle}`}>
        Ainda sem limite
      </h2>
      <ul className="mt-2" role="list">
        {rows.map(({ categoryId, spentCents }) => (
          // As ações descem quando o texto ficaria estreito demais, como em 320 px.
          <li
            key={categoryId}
            id={`budget-line-${categoryId}`}
            className="-mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm px-2 py-2"
          >
            <CategoryIcon category={categoryId} />
            <span className="min-w-0 flex-1 basis-24 [overflow-wrap:anywhere]">
              <span className="block type-body font-semibold">{categories[categoryId]}</span>{' '}
              <span className="block type-ui tabular-nums text-(--text-muted)">
                {spentCents ? `Gastou ${money(spentCents)}` : 'Nenhum gasto ainda'}
              </span>
            </span>
            <span className="ms-auto flex items-center gap-2">
              {openLimit ? (
                <button
                  type="button"
                  id={`define-limit-${categoryId}`}
                  aria-haspopup="dialog"
                  onClick={event => openLimit(categoryId, event.currentTarget)}
                  className={`whitespace-nowrap ${secondary}`}
                >
                  Definir limite <span className="sr-only">de {categories[categoryId]}</span>
                </button>
              ) : null}
              {openCategory ? <SeeEntries category={categoryId} open={openCategory} /> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
