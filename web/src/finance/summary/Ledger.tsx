import { categories, type Category } from '../model/categories'
import { dayLabel } from '../model/dates'
import { money } from '../model/money'
import type { Item } from '../model/transaction'
import { panel, subtitle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { ReceiptArt } from '../../ui/ReceiptArt'

const formLink = 'inline-flex min-h-11 items-center rounded-xs text-sm font-bold text-(--action-hover)'

export function Ledger({
  items,
  category,
  wallet,
  failed,
  open,
  locked,
  register,
}: {
  items: Item[]
  category: Category | ''
  wallet: boolean
  failed: boolean
  open: (id: string) => void
  locked: boolean
  register: (trigger: HTMLButtonElement) => void
}) {
  return (
    <div className={`ledger mt-5 p-4 sm:p-6 ${panel}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="ledger-title" tabIndex={-1} className={subtitle}>
            {wallet ? 'Lançamentos do período' : 'Histórico do período'}
          </h2>
          <p className="mt-1 text-sm text-(--muted)">Selecione um lançamento para ver ou editar.</p>
        </div>
        {!wallet ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-(--line) px-3 py-2 text-xs font-bold text-(--muted)">
            <Icon name="export" className="size-4" /> Exportação em breve
          </span>
        ) : null}
      </div>
      {items.length ? (
        <>
          <div
            aria-hidden="true"
            className={`mt-4 hidden grid-cols-[minmax(0,1fr)_7rem_9rem] gap-4 px-2 py-3 text-(--muted) lg:grid ${wallet ? 'border-b border-(--line) text-sm font-medium' : 'rounded-lg bg-(--canvas) text-xs font-bold uppercase tracking-wide'}`}
          >
            <span>Descrição</span>
            <span>Data</span>
            <span className="text-right">Valor</span>
          </div>
          <ul className="mt-3 divide-y divide-(--line) border-t border-(--line) lg:mt-0 lg:border-t-0" role="list">
            {items.map(item => (
              <EntryRow key={item.id} item={item} open={open} locked={locked} wallet={wallet} />
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-(--wash) p-4">
          {!category && <ReceiptArt className="h-20 w-26 text-(--action-hover)" />}
          <div>
            <p className="text-sm font-bold">
              {category ? 'Nenhum lançamento para este filtro.' : 'Nenhum lançamento neste mês.'}
            </p>
            {!failed && !category && (
              <>
                <p className="mt-1 text-sm text-(--body-ink)">
                  Registre uma receita ou despesa para começar o extrato.
                </p>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className={formLink}
                  onClick={event => register(event.currentTarget)}
                >
                  Ir para o formulário
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function EntryRow({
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
        className="flex min-h-11 w-full flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xs px-2 py-3 text-left enabled:hover:bg-(--wash) enabled:active:bg-(--hover) disabled:cursor-not-allowed disabled:opacity-[.68] lg:grid lg:grid-cols-[minmax(0,1fr)_7rem_9rem]"
      >
        <span className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
          <strong
            id={`entry-${item.id}`}
            className={`underline decoration-(--control-line) underline-offset-4 ${wallet ? 'font-semibold' : ''}`}
          >
            {item.description}
          </strong>
          <span id={`entry-details-${item.id}`} className="mt-1 block text-sm text-(--muted)">
            {expense ? 'Despesa' : 'Receita'} · {categories[item.categoryId]}{' '}
            <span className="lg:sr-only">
              · <time dateTime={item.occurredOn}>{dayLabel(item.occurredOn)}</time>
            </span>
          </span>
        </span>
        <time aria-hidden="true" dateTime={item.occurredOn} className="hidden text-sm text-(--muted) lg:block">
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
