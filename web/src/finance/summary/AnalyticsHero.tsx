import type { Ref, RefObject } from 'react'
import { categories, incomeCategories, type Category } from '../model/categories'
import { monthLabel, monthName, moveMonth } from '../model/dates'
import { money } from '../model/money'
import { largestItem } from '../model/summary'
import type { Monthly } from '../model/transaction'
import type { Comparison } from '../useComparison'
import { hero, heroAction, heroAmount } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { Amount } from './Amount'
import { CountedTotal } from './CountedTotal'
import { useCount, type Shown } from './useCount'

// O mesmo tempo das barras (`category-bar`, em styles/motion.css).
const duration = 560

// Bloco lilás de Análises: quanto saiu no mês ou, com filtro, quanto a categoria movimentou.
export function AnalyticsHero({
  scope,
  whole,
  data,
  category,
  comparison,
  shown,
  openEntries,
}: {
  scope: Ref<HTMLElement>
  /** O mês inteiro. */
  whole: Monthly
  /** Só a categoria escolhida. */
  data: Monthly
  category: Category | ''
  comparison: Comparison | null | undefined
  shown: RefObject<Shown>
  /** Falta com dado anterior: a lista de agora pode ser outra. */
  openEntries?: () => void
}) {
  const kind = category in incomeCategories ? 'income' : 'expense'
  const { incomeCents, expenseCents, balanceCents } = data.totals
  const cents = kind === 'income' ? incomeCents : expenseCents
  const largest = largestItem(data.items.filter(item => item.kind === kind))
  const month = monthName(data.month)
  const title = category ? `${categories[category]} em ${month}` : `Você gastou em ${month}`
  const visual = useCount({ name: 'main', cents, shown, duration })
  return (
    <section
      ref={scope}
      id="confirmed-scope"
      tabIndex={-1}
      aria-label={`Resumo de ${monthLabel(data.month)}${category ? ` · ${categories[category]}` : ''}`}
      className={`analytics-hero p-4 tabular-nums lg:p-6 ${hero}`}
    >
      <p role="status" className="sr-only">
        {category ? `${title}: ${money(cents)}` : ''}
      </p>
      <dl data-main-total className="@container min-w-0 px-1 pt-1 lg:px-2">
        <dt className="type-body text-(--text-hero-muted) [overflow-wrap:anywhere]">{title}</dt>
        <dd className={`mt-1 [overflow-wrap:anywhere] ${heroAmount(cents)}`}>
          <span className="sr-only" data-total-final>
            {money(cents)}
          </span>
          <Amount key={cents} cents={cents} visual={visual} hidden />
        </dd>
        <dd
          data-comparison={comparison === null ? undefined : comparison ? 'ready' : 'pending'}
          className="mt-1 min-h-[1lh] type-body text-(--text-hero-muted) max-[24rem]:min-h-[2lh]"
        >
          {!category && comparison?.previousExpenseCents
            ? `Em ${monthName(moveMonth(data.month, -1))} inteiro, saíram ${money(comparison.previousExpenseCents)}.`
            : null}
        </dd>
      </dl>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 px-1 lg:px-2">
        {/* Com despesa no mês são três fatos, em duas linhas no celular: filtrar tira dois sem mexer no que vem abaixo. */}
        <dl
          className={`totals flex min-w-0 flex-wrap content-start gap-x-6 gap-y-3 max-[28rem]:basis-full ${
            whole.totals.expenseCents ? 'min-h-11 max-[28rem]:min-h-25' : 'min-h-11'
          }`}
        >
          {category ? null : (
            <>
              <CountedTotal name="Entraram" cents={incomeCents} shown={shown} duration={duration} />
              <CountedTotal
                name={balanceCents < 0 ? 'Faltaram' : 'Sobraram'}
                counter="balance"
                cents={balanceCents}
                shown={shown}
                duration={duration}
              />
            </>
          )}
          {largest ? (
            <CountedTotal
              name={`${kind === 'income' ? 'Maior entrada' : 'Maior gasto'}: ${largest.description}`}
              counter="largest"
              cents={largest.amountCents}
              shown={shown}
              duration={duration}
            />
          ) : null}
        </dl>
        {openEntries ? (
          <button
            id="analytics-entries"
            type="button"
            className={`inline-flex shrink-0 items-center gap-1 pe-3! ${heroAction}`}
            onClick={openEntries}
          >
            Ver lançamentos
            <Icon name="chevron" className="size-4" />
          </button>
        ) : null}
      </div>
    </section>
  )
}
