import type { Ref } from 'react'
import { heading, panel } from '../../ui/classes'
import type { BudgetView } from '../model/budget'
import { money } from '../model/money'
import { BudgetBar } from './BudgetBar'

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`

export function BudgetTotal({
  view: { phase, daysLeft, limited },
  total: { limitCents, spentCents, remainingCents },
  titleRef,
}: {
  view: BudgetView
  total: NonNullable<BudgetView['total']>
  titleRef: Ref<HTMLHeadingElement>
}) {
  const future = phase === 'future'
  const over = !future && remainingCents < 0
  const lead = future ? 'Limite de' : phase === 'closed' ? 'Sobraram' : 'Restam'
  const categories = count(limited.length, 'categoria', 'categorias')
  const ending = daysLeft === undefined ? 'mês encerrado' : `${count(daysLeft, 'dia', 'dias')} até o fim do mês`
  return (
    <section className={`@container min-w-0 p-4 sm:p-6 ${panel}`} aria-labelledby="budget-title">
      <h2
        ref={titleRef}
        id="budget-title"
        tabIndex={-1}
        className={`w-fit max-w-full tabular-nums [overflow-wrap:anywhere] ${heading} type-display`}
      >
        {over ? (
          `${money(-remainingCents)} acima`
        ) : (
          <>
            <span className="text-(--text-muted)">{lead}</span> {money(future ? limitCents : remainingCents)}
          </>
        )}
      </h2>
      <p className="mt-2 type-ui tabular-nums text-(--text-body)">
        {future
          ? `em ${categories} · Ainda sem gastos`
          : `de ${money(limitCents)} em ${categories} com limite · ${ending}`}
      </p>
      {future ? null : (
        <div className="mt-3">
          <BudgetBar spentCents={spentCents} limitCents={limitCents} />
        </div>
      )}
    </section>
  )
}
