import type { Category } from '../model/categories'
import { pickedDayLabel } from '../model/dates'
import { money } from '../model/money'
import { CategoryPill } from './CategoryPill'
import type { PreviewRow } from './importRun'
import { isLeftOut, situation } from './importText'

type Props = {
  row: PreviewRow
  /** Dia de hoje: o ano só aparece quando não é o corrente. */
  now: string
  locked: boolean
  toggle: (id: string) => void
  setCategory: (id: string, category: Category) => void
}

// Uma linha do extrato. A que fica de fora não tem caixa nem categoria; o motivo vai em texto, depois da data.
export function ImportPreviewRow({ row, now, locked, toggle, setCategory }: Props) {
  const expense = row.kind === 'expense'
  const out = isLeftOut(row)
  const fixed = locked || row.outcome === 'created'
  const status = situation(row)
  const dated = row.blocked !== 'date'
  const amount = `whitespace-nowrap type-body tabular-nums ${out ? 'text-(--text-muted)' : `font-semibold ${expense ? '' : 'text-(--text-accent)'}`}`
  const details = (
    <p className="type-ui text-(--text-muted)">
      <span className="sr-only">{expense ? 'Despesa, ' : 'Receita, '}</span>
      {dated ? <time dateTime={row.occurredOn}>{pickedDayLabel(row.occurredOn, now)}</time> : null}
      {dated && status ? ', ' : null}
      {status ? (
        <span className={row.outcome === 'failed' ? 'font-bold text-(--text-danger)' : ''}>{status}</span>
      ) : null}
    </p>
  )
  return (
    <li className="py-2">
      <div className="flex items-start gap-3">
        {out ? (
          <span className="min-w-0 flex-1 type-body text-(--text-muted) [overflow-wrap:anywhere]">
            {row.description}
          </span>
        ) : (
          <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-2 has-disabled:cursor-not-allowed">
            <input
              type="checkbox"
              className="mt-px size-5 shrink-0 accent-(--surface-accent)"
              checked={row.selected}
              disabled={fixed}
              onChange={() => toggle(row.id)}
            />
            <span className="min-w-0 type-body font-semibold [overflow-wrap:anywhere]">{row.description}</span>
          </label>
        )}
        {/* Sem valor legível no extrato, não há número a mostrar. */}
        {row.blocked === 'amount' ? null : (
          <span className={`${amount} ${out ? '' : 'py-2'}`}>
            {expense ? money(-row.amountCents) : `+${money(row.amountCents)}`}
          </span>
        )}
      </div>
      {out ? (
        details
      ) : (
        <div className="flex items-center justify-between gap-3 ps-8 max-[22rem]:ps-0">
          {details}
          <CategoryPill row={row} disabled={fixed} change={category => setCategory(row.id, category)} />
        </div>
      )}
    </li>
  )
}
