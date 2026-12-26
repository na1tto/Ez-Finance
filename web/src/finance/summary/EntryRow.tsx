import { categories } from '../model/categories'
import { dayLabel } from '../model/dates'
import { money } from '../model/money'
import type { Item } from '../model/transaction'
import { CategoryIcon } from '../../ui/CategoryIcon'

const layout =
  'grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-sm px-2 py-2 text-left type-body lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,16.25rem)_9.75rem] lg:py-1'

export function EntryRow({
  item,
  far,
  stale,
  open,
  locked,
}: {
  item: Item
  far: boolean
  stale: boolean
  open: (id: string) => void
  locked: boolean
}) {
  const expense = item.kind === 'expense'
  const category = categories[item.categoryId]
  const content = (
    <>
      <span className="row-span-2 lg:row-span-1">
        <CategoryIcon category={item.categoryId} />
      </span>
      <strong id={`entry-${item.id}`} className="self-end font-semibold [overflow-wrap:anywhere] lg:self-center">
        {item.description}
      </strong>
      {/* No celular é a segunda linha; em colunas, fica só para leitor de tela. */}
      <span
        id={`entry-details-${item.id}`}
        className="col-start-2 self-start type-ui text-(--text-muted) [overflow-wrap:anywhere] lg:sr-only"
      >
        <span className="sr-only">{expense ? 'Despesa' : 'Receita'} · </span>
        {category}
        <span className="sr-only">
          {' '}
          · <time dateTime={item.occurredOn}>{dayLabel(item.occurredOn)}</time>
        </span>
      </span>
      <span aria-hidden="true" className="hidden type-ui text-(--text-muted) [overflow-wrap:anywhere] lg:block">
        {category}
      </span>
      <span
        id={`entry-amount-${item.id}`}
        className={`col-start-3 row-span-2 row-start-1 justify-self-end whitespace-nowrap font-semibold tabular-nums lg:col-start-4 lg:row-span-1 ${expense ? '' : '-me-1 rounded-full bg-(--surface-income) px-2 py-1 text-(--text-accent)'}`}
      >
        {expense ? money(-item.amountCents) : `+${money(item.amountCents)}`}
      </span>
    </>
  )
  return (
    <li
      className={`-mx-2 ${far ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_3.5rem] focus-within:[content-visibility:visible]' : ''}`}
    >
      {stale ? (
        <div className={layout}>{content}</div>
      ) : (
        <button
          type="button"
          aria-labelledby={`entry-${item.id}`}
          aria-describedby={`entry-details-${item.id} entry-amount-${item.id}`}
          disabled={locked}
          onClick={() => open(item.id)}
          className={`enabled:hover:bg-(--surface-tint) enabled:active:bg-(--surface-hover) disabled:cursor-not-allowed disabled:opacity-[.68] ${layout}`}
        >
          {content}
        </button>
      )}
    </li>
  )
}
