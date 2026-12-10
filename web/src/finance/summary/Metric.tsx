import { panelEdge } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { money } from '../model/money'

const metric = `min-w-0 rounded-xl p-4 [overflow-wrap:anywhere] sm:p-5 ${panelEdge}`

export function Metric({ name, cents, wallet }: { name: string; cents: number; wallet: boolean }) {
  const amount = money(cents)
  const decimal = amount.lastIndexOf(',')
  const currencyEnd = amount.indexOf('\u00a0')
  if (wallet)
    return (
      <div className="min-w-0 px-1 py-2 [overflow-wrap:anywhere]">
        <dt className="flex items-center gap-1 text-sm font-medium text-(--muted)">
          <Icon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />
          {name}
        </dt>
        <dd className="mt-2 text-base font-bold lg:text-lg/7">
          <span className="whitespace-nowrap">{amount.slice(0, currencyEnd)}</span>
          {amount[currencyEnd]}
          <wbr />
          {amount.slice(currencyEnd + 1, decimal - 1)}
          <span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
        </dd>
      </div>
    )
  return (
    <div className={`${metric} bg-(--paper)`}>
      <dt className="flex items-center gap-2.5 text-sm font-bold text-(--muted)">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-(--wash) text-(--action)">
          <Icon name={name === 'Receitas' ? 'arrowUp' : 'arrowDown'} className="size-4" />
        </span>
        {name}
      </dt>
      <dd className="mt-3 text-2xl font-bold leading-tight">
        {amount.slice(0, decimal - 1)}
        <span className="whitespace-nowrap">{amount.slice(decimal - 1)}</span>
      </dd>
    </div>
  )
}
