import { categories } from '../model/categories'
import { dayLabel } from '../model/dates'
import { money } from '../model/money'
import type { Item } from '../model/transaction'

export function EntryRow({
  item,
  open,
  locked,
  wallet,
}: {
  item: Item
  open: (id: string) => void
  locked: boolean
  wallet: boolean
}) {
  const expense = item.kind === 'expense'
  return (
    <li className="[&:nth-child(n+25)]:[content-visibility:auto] [&:nth-child(n+25)]:[contain-intrinsic-block-size:auto_4.75rem]">
      <button
        type="button"
        aria-labelledby={`entry-${item.id}`}
        aria-describedby={`entry-details-${item.id} entry-amount-${item.id}`}
        disabled={locked}
        onClick={() => open(item.id)}
        className="flex min-h-11 w-full flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xs px-2 py-3 text-left enabled:hover:bg-(--surface-tint) enabled:active:bg-(--surface-hover) disabled:cursor-not-allowed disabled:opacity-[.68] lg:grid lg:grid-cols-[minmax(0,1fr)_7rem_9rem]"
      >
        <span className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
          <strong
            id={`entry-${item.id}`}
            className={`underline decoration-(--border-control) underline-offset-4 ${wallet ? 'font-semibold' : ''}`}
          >
            {item.description}
          </strong>
          <span id={`entry-details-${item.id}`} className="mt-1 block type-ui text-(--text-muted)">
            {expense ? 'Despesa' : 'Receita'} · {categories[item.categoryId]}{' '}
            <span className="lg:sr-only">
              · <time dateTime={item.occurredOn}>{dayLabel(item.occurredOn)}</time>
            </span>
          </span>
        </span>
        <time aria-hidden="true" dateTime={item.occurredOn} className="hidden type-ui text-(--text-muted) lg:block">
          {dayLabel(item.occurredOn)}
        </time>
        <span
          id={`entry-amount-${item.id}`}
          className={`ms-auto whitespace-nowrap text-right tabular-nums ${wallet ? 'font-semibold' : 'font-bold'}`}
        >
          {money(expense ? -item.amountCents : item.amountCents)}
        </span>
      </button>
    </li>
  )
}
