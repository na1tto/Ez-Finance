import { panel, secondary, subtitle, summaryAction } from '../../ui/classes'
import type { BudgetView } from '../model/budget'
import { categories, type ExpenseCategory } from '../model/categories'
import { money } from '../model/money'

export function UnlimitedCategories({
  title,
  rows,
  openLimit,
  openCategory,
}: {
  title: 'Sem limite' | 'Categorias por gasto'
  rows: BudgetView['unlimited']
  openLimit?: (categoryId: ExpenseCategory, trigger: HTMLButtonElement) => void
  openCategory?: (categoryId: ExpenseCategory) => void
}) {
  return (
    // As ações descem quando o painel é estreito: no celular e na coluna de apoio de 300 px.
    <section className={`@container min-w-0 px-2 py-4 ${panel}`} aria-labelledby="unlimited-title">
      <h2 id="unlimited-title" tabIndex={-1} className={`mx-2 w-fit ${subtitle}`}>
        {title}
      </h2>
      <ul className="mt-2 divide-y divide-(--border-subtle)" role="list">
        {rows.map(({ categoryId, spentCents }) => (
          <li
            key={categoryId}
            id={`budget-line-${categoryId}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-2"
          >
            <span className="flex-1 font-semibold">{categories[categoryId]}</span>
            <strong className="tabular-nums [overflow-wrap:anywhere]">{money(spentCents)}</strong>
            {openLimit || openCategory ? (
              // O recuo desfaz o respiro interno de "Ver lançamentos", que assim começa na margem também quando quebra.
              <span className="-ms-2 flex grow basis-full flex-wrap items-center gap-2 @lg:ms-0 @lg:grow-0 @lg:basis-auto">
                {openLimit ? (
                  <button
                    type="button"
                    id={`define-limit-${categoryId}`}
                    aria-haspopup="dialog"
                    onClick={event => openLimit(categoryId, event.currentTarget)}
                    className={`ms-2 border-(--border-accent)! @lg:ms-0 ${secondary}`}
                  >
                    Definir limite <span className="sr-only">de {categories[categoryId]}</span>
                  </button>
                ) : null}
                {openCategory ? (
                  <button type="button" onClick={() => openCategory(categoryId)} className={`px-2! ${summaryAction}`}>
                    Ver lançamentos <span className="sr-only">de {categories[categoryId]}</span>
                  </button>
                ) : null}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
