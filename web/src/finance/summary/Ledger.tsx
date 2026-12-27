import type { ReactNode } from 'react'
import { dayHeading } from '../model/dates'
import { money } from '../model/money'
import type { Item } from '../model/transaction'
import { panel, subtitle } from '../../ui/classes'
import { EntryRow } from './EntryRow'

// Daqui em diante a linha só é desenhada quando chega perto da tela: a lista pode ter centenas.
const drawnAtOnce = 24

// Entradas menos saídas, em centavos.
const daySum = (items: Item[]) =>
  items.reduce((sum, item) => sum + (item.kind === 'income' ? item.amountCents : -item.amountCents), 0)

// Lançamentos por dia, na ordem em que a API manda (do mais novo ao mais antigo).
export function Ledger({
  title,
  actions,
  notice,
  items,
  stale,
  open,
  locked,
}: {
  title: string
  /** Ao lado do título. */
  actions?: ReactNode
  notice?: ReactNode
  items: Item[]
  /** Dado de uma leitura anterior: as linhas não abrem o lançamento. */
  stale: boolean
  open: (id: string) => void
  locked: boolean
}) {
  const days = new Map<string, { item: Item; far: boolean }[]>()
  items.forEach((item, index) => {
    const row = { item, far: index >= drawnAtOnce }
    const day = days.get(item.occurredOn)
    if (day) day.push(row)
    else days.set(item.occurredOn, [row])
  })
  return (
    <section aria-labelledby="ledger-title" className={`ledger min-w-0 p-4 lg:px-6 ${panel}`}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h2 id="ledger-title" tabIndex={-1} className={subtitle}>
          {title}
        </h2>
        {actions}
      </div>
      {notice}
      {items.length ? (
        [...days].map(([day, rows]) => (
          <section key={day} aria-labelledby={`day-${day}`} className="mt-3 first-of-type:mt-1">
            <div className="flex items-baseline justify-between gap-3 type-ui text-(--text-muted)">
              <h3 id={`day-${day}`} className="font-semibold">
                {dayHeading(day)}
              </h3>
              {rows.length > 1 ? (
                <p className="whitespace-nowrap tabular-nums">
                  <span className="sr-only">Soma do dia: </span>
                  {money(daySum(rows.map(row => row.item)))}
                </p>
              ) : null}
            </div>
            <ul role="list" className="mt-1">
              {rows.map(({ item, far }) => (
                <EntryRow key={item.id} item={item} far={far} stale={stale} open={open} locked={locked} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="py-4 type-body font-semibold">Nenhum lançamento para este filtro.</p>
      )}
    </section>
  )
}
