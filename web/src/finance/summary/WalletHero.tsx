import type { Ref, RefObject } from 'react'
import type { Category } from '../model/categories'
import { monthLabel, monthName } from '../model/dates'
import { balanceSign, money } from '../model/money'
import type { Monthly } from '../model/transaction'
import type { Comparison } from '../useComparison'
import { hero } from '../../ui/classes'
import { Flow } from './Flow'
import { Amount } from './Amount'
import { TopExpenses, type Shares } from './TopExpenses'

// De um milhão para cima, o saldo usa o degrau menor para caber em 320 px.
const long = 100_000_000
const situation = { positive: 'Sobraram em', negative: 'Faltaram em', zero: 'Nem sobrou nem faltou em' }

// Bloco lilás da Carteira: quanto sobrou no mês, a comparação com o anterior e para onde foi.
// É sempre o do mês inteiro: escolher uma categoria só marca a barra dela.
export function WalletHero({
  scope,
  visual,
  data,
  comparison,
  category,
  select,
  shares,
}: {
  scope: Ref<HTMLElement>
  visual: Ref<HTMLSpanElement>
  data: Monthly
  comparison: Comparison | null | undefined
  category: Category | ''
  select: (category: Category | '') => void
  shares: RefObject<Shares>
}) {
  const { incomeCents, expenseCents, balanceCents } = data.totals
  const sign = balanceSign(balanceCents)
  return (
    <section
      ref={scope}
      id="confirmed-scope"
      tabIndex={-1}
      aria-label={`Resumo de ${monthLabel(data.month)}`}
      className={`wallet-hero grid gap-4 p-4 tabular-nums lg:p-6 ${hero}`}
    >
      <dl className="totals flex min-w-0 flex-wrap content-between gap-x-6 gap-y-3 px-1 pt-1 lg:px-2 lg:py-2">
        <div data-balance={sign} className="balance-surface @container min-w-0 basis-full">
          <dt data-balance-sign className="type-body text-(--text-hero-muted)">
            {situation[sign]} {monthName(data.month)}
          </dt>
          <dd
            className={`mt-1 text-(--balance-ink) [overflow-wrap:anywhere] ${Math.abs(balanceCents) < long ? 'type-balance' : 'type-display'}`}
          >
            <span className="sr-only" data-balance-final>
              {money(balanceCents)}
            </span>
            <Amount key={balanceCents} cents={balanceCents} visual={visual} hidden />
          </dd>
          <dd
            data-comparison={comparison === null ? undefined : comparison ? 'ready' : 'pending'}
            className="mt-1 min-h-[1lh] type-body text-(--text-hero-muted) max-[24rem]:min-h-[2lh]"
          >
            {comparison === null ? '' : (comparison?.text ?? 'Comparando com o mês anterior…')}
          </dd>
        </div>
        <Flow name="Entraram" icon="arrowIn" cents={incomeCents} />
        <Flow name="Saíram" icon="arrowUp" cents={expenseCents} />
      </dl>
      <TopExpenses data={data} category={category} select={select} shares={shares} />
    </section>
  )
}
