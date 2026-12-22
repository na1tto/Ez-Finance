import { categories } from '../model/categories'
import { shortDayLabel } from '../model/dates'
import { money } from '../model/money'
import type { Item } from '../model/transaction'
import { ledgerColumns } from '../../ui/classes'

export function EntryRow({ item, open, locked }: { item: Item; open: (id: string) => void; locked: boolean }) {
  const expense = item.kind === 'expense'
  const day = shortDayLabel(item.occurredOn)
  return (
    <li className="[&:nth-child(n+25)]:[content-visibility:auto] [&:nth-child(n+25)]:[contain-intrinsic-block-size:auto_3.5rem]">
      <button
        type="button"
        aria-labelledby={`entry-${item.id}`}
        aria-describedby={`entry-details-${item.id} entry-amount-${item.id}`}
        disabled={locked}
        onClick={() => open(item.id)}
        className={`relative grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-xs px-2 py-2 text-left enabled:hover:bg-(--surface-tint) enabled:active:bg-(--surface-hover) disabled:cursor-not-allowed disabled:opacity-[.68] ${ledgerColumns}`}
      >
        <strong
          id={`entry-${item.id}`}
          className="font-semibold underline decoration-(--border-control) underline-offset-4 [overflow-wrap:anywhere]"
        >
          {item.description}
        </strong>
        {/* No celular é a segunda linha; em colunas, fica só para leitor de tela. */}
        <span id={`entry-details-${item.id}`} className="col-start-1 type-ui text-(--text-muted) lg:sr-only">
          <span className="sr-only">{expense ? 'Despesa' : 'Receita'} · </span>
          {categories[item.categoryId]} · <time dateTime={item.occurredOn}>{day}</time>
        </span>
        <span aria-hidden="true" className="hidden type-ui text-(--text-muted) lg:block">
          {categories[item.categoryId]}
        </span>
        <span aria-hidden="true" className="hidden type-ui tabular-nums text-(--text-muted) lg:order-first lg:block">
          {day}
        </span>
        <span
          id={`entry-amount-${item.id}`}
          className={`col-start-2 row-start-1 whitespace-nowrap text-right font-semibold tabular-nums lg:col-auto lg:row-auto ${expense ? '' : 'text-(--text-accent)'}`}
        >
          {expense ? money(-item.amountCents) : `+${money(item.amountCents)}`}
        </span>
      </button>
    </li>
  )
}
