import { categoriesFor, type Category } from '../model/categories'
import { dayLabel } from '../model/dates'
import { money } from '../model/money'
import { blockedLabel } from '../model/statementImport'
import { field } from '../../ui/classes'
import type { PreviewRow } from './useStatementImport'

type Props = {
  row: PreviewRow
  locked: boolean
  toggle: (id: string) => void
  setCategory: (id: string, category: Category) => void
}

// A situação da linha vai sempre em texto; a cor só reforça.
function situation(row: PreviewRow) {
  if (row.existing) return { text: 'Já importado', className: '' }
  if (row.repeated) return { text: 'Repetida no extrato', className: '' }
  if (row.blocked) return { text: blockedLabel[row.blocked], className: '' }
  if (row.outcome === 'failed') return { text: 'Não importado', className: 'text-(--text-danger) font-bold' }
  if (row.outcome === 'created') return { text: 'Importado', className: '' }
  return null
}

// Uma transação da prévia, no mesmo padrão de layout da linha do extrato (summary/EntryRow).
export function ImportPreviewRow({ row, locked, toggle, setCategory }: Props) {
  const expense = row.kind === 'expense'
  const status = situation(row)
  const fixed = locked || Boolean(row.blocked) || row.existing || row.repeated || row.outcome === 'created'
  const options = Object.entries(categoriesFor(row.kind))
  return (
    <li className="px-2 py-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <label className="flex min-h-11 min-w-0 flex-1 basis-36 items-start gap-3 [overflow-wrap:anywhere]">
          <input
            type="checkbox"
            className="mt-3 size-6 shrink-0 accent-(--surface-accent) disabled:cursor-not-allowed"
            checked={row.selected}
            disabled={fixed}
            onChange={() => toggle(row.id)}
          />
          <strong className="pt-3 type-body">{row.description}</strong>
        </label>
        <span className="ms-auto whitespace-nowrap text-right font-bold tabular-nums">
          {money(expense ? -row.amountCents : row.amountCents)}
        </span>
      </div>
      <div className="ms-8 grid gap-x-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <p className="type-ui text-(--text-muted)">
          {expense ? 'Despesa' : 'Receita'}
          {row.blocked === 'date' ? null : (
            <>
              {' · '}
              <time dateTime={row.occurredOn}>{dayLabel(row.occurredOn)}</time>
            </>
          )}
          {status ? (
            <>
              {' · '}
              <span className={status.className}>{status.text}</span>
            </>
          ) : null}
        </p>
        <select
          className={`${field} sm:max-w-56`}
          aria-label={`Categoria de ${row.description}`}
          value={row.categoryId}
          disabled={fixed}
          onChange={event => {
            const chosen = options.find(([id]) => id === event.target.value)
            if (chosen) setCategory(row.id, chosen[0] as Category)
          }}
        >
          {options.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </li>
  )
}
