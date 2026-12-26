import { panel } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { money } from '../model/money'

export function Metric({ name, cents }: { name: string; cents: number }) {
  const amount = money(cents)
  const decimal = amount.lastIndexOf(',')
  return (
    <div className={`min-w-0 p-4 [overflow-wrap:anywhere] sm:p-6 ${panel}`}>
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
