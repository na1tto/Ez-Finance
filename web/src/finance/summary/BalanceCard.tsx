import type { Ref } from 'react'
import { balanceSign, money } from '../model/money'
import { ComparisonNote } from './ComparisonNote'
import { Icon } from '../../ui/Icon'

export function BalanceCard({
  cents,
  wallet,
  visual,
  comparison,
}: {
  cents: number
  wallet: boolean
  visual: Ref<HTMLSpanElement>
  comparison: string | null | undefined
}) {
  const sign = balanceSign(cents)
  return (
    <div
      data-balance={sign}
      className={`balance-surface @container grid min-w-0 overflow-hidden rounded-lg p-4 text-(--balance-ink) ${wallet ? 'col-span-2 grid-cols-[1fr_auto] gap-x-2 gap-y-1 md:col-span-1' : 'gap-2 sm:col-span-full lg:col-span-1'}`}
    >
      <dt className="type-ui font-semibold text-(--balance-label)">Saldo do período</dt>
      <dd
        className={`min-w-0 type-display [overflow-wrap:anywhere] ${wallet ? 'col-span-2 row-start-2' : ''}`}
      >
        <span className="sr-only" data-balance-final>
          {money(cents)}
        </span>
        <span key={cents} ref={visual} aria-hidden="true">
          {money(cents)}
        </span>
      </dd>
      <dd
        data-balance-sign
        className={`flex items-center gap-1 type-micro font-semibold text-(--balance-label) ${wallet ? 'col-start-2 row-start-1' : ''}`}
      >
        {cents !== 0 && <Icon name={cents > 0 ? 'arrowUp' : 'arrowDown'} className="size-3.5" />}
        {sign === 'positive' ? 'Positivo' : sign === 'negative' ? 'Negativo' : 'Zerado'}
      </dd>
      {wallet && <ComparisonNote text={comparison} className="col-span-2 text-(--balance-label)" />}
    </div>
  )
}
