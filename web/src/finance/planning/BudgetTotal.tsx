import type { Ref, RefObject } from 'react'
import { hero } from '../../ui/classes'
import type { BudgetView } from '../model/budget'
import { daysInMonth, monthLabel, monthName, monthNameCapital } from '../model/dates'
import { money } from '../model/money'
import { Amount } from '../summary/Amount'
import { ProgressRing } from './ProgressRing'
import { topCents, usedShare, type ShownBudget } from './shownBudget'
import { useCount } from './useCount'

// De um milhão para cima, o valor usa o degrau menor para caber em 320 px.
const long = 100_000_000
type Total = NonNullable<BudgetView['total']>

function headline(phase: BudgetView['phase'], cents: number, month: string) {
  if (phase === 'future') return `Planejado para ${monthName(month)}`
  if (cents < 0) return 'Passou do planejado'
  return phase === 'closed' ? 'Sobrou do planejado' : 'Restam para gastar'
}

function support(phase: BudgetView['phase'], month: string, count: number) {
  const categories = `${count} ${count === 1 ? 'categoria' : 'categorias'}`
  if (phase === 'future') return `Em ${categories}, ainda sem gastos`
  return phase === 'closed'
    ? `Mês encerrado, em ${categories}`
    : `Até ${daysInMonth(month)} de ${monthName(month)}, em ${categories}`
}

// Arredonda para o lado do que falta ou do que passou: só mostra 100% quando o usado é exatamente o planejado.
function usedPercent({ spentCents, limitCents }: Total) {
  const percent = (spentCents / limitCents) * 100
  return percent > 999 ? '+999%' : `${percent > 100 ? Math.ceil(percent) : Math.floor(percent)}%`
}

function center({ phase, daysLeft }: BudgetView, total: Total, month: string): [string, string] {
  if (phase === 'future') return [monthNameCapital(month), 'ainda não começou']
  if (phase === 'closed' || daysLeft === undefined) return [usedPercent(total), 'do planejado']
  return daysLeft === 1 ? ['Último dia', 'do mês'] : [`${daysLeft} dias`, 'para virar o mês']
}

// Bloco lilás do Planejamento: quanto resta no mês, somando as categorias com limite.
export function BudgetTotal({
  view,
  total,
  month,
  scope,
  before,
}: {
  view: BudgetView
  total: Total
  month: string
  scope: Ref<HTMLElement>
  before: RefObject<ShownBudget>
}) {
  const { phase, limited } = view
  const cents = topCents(phase, total)
  const visual = useCount(cents, before.current.totalCents)
  const [large, small] = center(view, total, month)
  const flows =
    phase === 'future'
      ? []
      : ([
          ['Já usou', total.spentCents],
          ['Planejou', total.limitCents],
        ] as const)
  return (
    <section
      ref={scope}
      id="budget-summary"
      tabIndex={-1}
      aria-label={`Planejamento de ${monthLabel(month)}`}
      className={`wallet-hero grid gap-6 p-4 tabular-nums max-lg:min-h-124 lg:p-6 ${hero}`}
    >
      <dl className="flex min-w-0 flex-wrap content-between gap-x-6 gap-y-3 px-1 pt-1 lg:px-2 lg:py-2">
        <div data-budget-total className="@container min-w-0 basis-full">
          <dt className="type-body text-(--text-hero-muted)">{headline(phase, cents, month)}</dt>
          <dd
            className={`mt-1 [overflow-wrap:anywhere] ${cents < 0 ? 'text-(--text-hero-danger)' : ''} ${Math.abs(cents) < long ? 'type-balance' : 'type-display'}`}
          >
            <span className="sr-only">{money(cents)}</span>
            <Amount cents={cents} visual={visual} hidden />
          </dd>
          <dd className="mt-1 type-body text-(--text-hero-muted)">{support(phase, month, limited.length)}</dd>
        </div>
        {flows.map(([name, value]) => (
          <div key={name} className="min-w-0">
            <dt className="type-ui text-(--text-hero-muted)">{name}</dt>
            <dd className="type-section font-bold [overflow-wrap:anywhere]">
              <Amount cents={value} />
            </dd>
          </div>
        ))}
      </dl>
      <ProgressRing
        share={usedShare(total)}
        from={before.current.share}
        weight={8}
        className="size-57 place-self-center"
      >
        <span className="px-6 text-center">
          <strong className="block type-headline">{large}</strong>{' '}
          <span className="type-body text-(--text-hero-muted)">{small}</span>
        </span>
      </ProgressRing>
    </section>
  )
}
