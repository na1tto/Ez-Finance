import { categories, type Category } from '../model/categories'
import { money } from '../model/money'
import type { Item } from '../model/transaction'
import { subtitle, summaryAction } from '../../ui/classes'

export function CategoryReading({
  items,
  category,
  openCategory,
}: {
  items: Item[]
  category: Category | ''
  openCategory?: (category: Category) => void
}) {
  const totals = new Map<Category, number>()
  for (const item of items)
    if (category ? item.categoryId === category : item.kind === 'expense')
      totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amountCents)
  const ranked = [...totals].sort(
    ([a, amountA], [b, amountB]) => amountB - amountA || categories[a].localeCompare(categories[b], 'pt-BR'),
  )
  const top = ranked[0]?.[1]
  const featured = ranked.filter(([, total]) => total === top)
  const description = category
    ? 'Total da categoria neste recorte.'
    : featured.length > 1
      ? 'Há um empate no maior total de despesas.'
      : 'Maior total de despesas deste recorte.'
  return (
    <section
      className="min-w-0 rounded-lg border-s-3 border-(--border-accent) bg-(--surface-success) p-4 sm:p-6"
      aria-labelledby="period-reading-title"
    >
      <h2 id="period-reading-title" tabIndex={-1} className={subtitle}>
        Leitura do período
      </h2>
      <p className="mt-1 type-ui text-(--text-body)">
        {featured.length
          ? description
          : category
            ? 'Nenhum lançamento para este filtro.'
            : 'Nenhuma despesa neste recorte.'}
      </p>
      {featured.length ? (
        <ul className="mt-3 grid gap-2" role="list">
          {featured.map(([category, total]) => (
            <li
              key={category}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-(--surface-raised) px-3 py-2"
            >
              <div className="min-w-0">
                <strong className="block">{categories[category]}</strong>
                <span className="font-bold tabular-nums text-(--text-accent) [overflow-wrap:anywhere]">
                  {money(total)}
                </span>
              </div>
              {openCategory ? (
                <button
                  id={`category-${category}`}
                  type="button"
                  onClick={() => openCategory(category)}
                  className={summaryAction}
                >
                  Ver lançamentos de {categories[category]}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
