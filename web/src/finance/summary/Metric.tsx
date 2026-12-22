import { panel, panelEdge } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { money } from '../model/money'
import { ComparisonNote } from './ComparisonNote'

const metric = `min-w-0 rounded-lg p-4 [overflow-wrap:anywhere] sm:p-6 ${panelEdge}`

export function Metric({
  name,
  cents,
  wallet,
  comparison,
}: {
  name: string
  cents: number
  wallet: boolean
  comparison: string | null | undefined
}) {
  const amount = money(cents)
  const decimal = amount.lastIndexOf(',')
  const currencyEnd = amount.indexOf('\u00a0')
  if (wallet)
    return (
      <div className={`min-w-0 p-3 [overflow-wrap:anywhere] sm:p-4 ${panel}`}>
        <dt className="flex items-center gap-1 type-ui font-semibold text-(--text-muted)">
          <Icon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />
          {name}
        </dt>
        <dd className="mt-1 type-body font-bold min-[24rem]:type-section">
          <span className="whitespace-nowrap">{amount.slice(0, currencyEnd)}</span>
          {amount[currencyEnd]}
          <wbr />
          {amount.slice(currencyEnd + 1, decimal - 1)}
          <span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
        </dd>
        <ComparisonNote text={comparison} className="text-(--text-muted)" />
      </div>
    )
  return (
    <div className={`${metric} bg-(--surface-raised)`}>
      <dt className="flex items-center gap-3 type-ui font-bold text-(--text-muted)">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-(--surface-tint) text-(--icon-accent)">
          <Icon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />
        </span>
        {name}
      </dt>
      <dd className="mt-3 type-section">
        {amount.slice(0, decimal - 1)}
        <span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
      </dd>
    </div>
  )
}
