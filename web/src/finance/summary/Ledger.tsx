import type { ReactNode } from 'react'
import { dayHeading } from '../model/dates'
import type { Item } from '../model/transaction'
import { panel, subtitle } from '../../ui/classes'
import { EntryRow } from './EntryRow'

// Daqui em diante a linha só é desenhada quando chega perto da tela: a lista pode ter centenas.
const drawnAtOnce = 24

// Lançamentos por dia, na ordem em que a API manda (do mais novo ao mais antigo).
export function Ledger({
  title,
  actions,
  notice,
  items,
  empty,
  stale,
  open,
  locked,
}: {
  title: string
  /** Ao lado do título. */
  actions?: ReactNode
  notice?: ReactNode
  items: Item[]
  /** No lugar da lista quando não há lançamento. */
  empty: ReactNode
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
      {items.length
        ? [...days].map(([day, rows]) => (
            <section key={day} aria-labelledby={`day-${day}`} className="mt-3 first-of-type:mt-1">
              <h3 id={`day-${day}`} className="type-ui font-semibold text-(--text-muted)">
                {dayHeading(day)}
              </h3>
              <ul role="list" className="mt-1">
                {rows.map(({ item, far }) => (
                  <EntryRow key={item.id} item={item} far={far} stale={stale} open={open} locked={locked} />
                ))}
              </ul>
            </section>
          ))
        : empty}
    </section>
  )
}
