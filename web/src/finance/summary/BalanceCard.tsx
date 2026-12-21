import type { Ref } from 'react'
import { balanceSign, money } from '../model/money'
import { Icon } from '../../ui/Icon'

export function BalanceCard({
  cents,
  wallet,
  visual,
}: {
  cents: number
  wallet: boolean
  visual: Ref<HTMLSpanElement>
}) {
  const sign = balanceSign(cents)
  return (
    <div
      data-balance={sign}
      className={`balance-surface grid min-w-0 gap-2 overflow-hidden rounded-lg p-4 text-(--balance-ink) ${wallet ? 'col-span-2 lg:grid-cols-[1fr_auto]' : 'sm:col-span-full lg:col-span-1'}`}
    >
      <dt className="type-ui font-semibold text-(--balance-label)">Saldo do período</dt>
      <dd className={`min-w-0 type-display [overflow-wrap:anywhere] ${wallet ? 'lg:col-span-2 lg:row-start-2' : ''}`}>
        <span className="sr-only" data-balance-final>
          {money(cents)}
        </span>
        <span key={cents} ref={visual} aria-hidden="true">
          {money(cents)}
        </span>
      </dd>
      <dd
        data-balance-sign
        className={`flex items-center gap-1 type-micro font-semibold text-(--balance-label) ${wallet ? 'lg:col-start-2 lg:row-start-1 lg:justify-self-end' : ''}`}
      >
        {cents !== 0 && <Icon name={cents > 0 ? 'arrowUp' : 'arrowDown'} className="size-3.5" />}
        {sign === 'positive' ? 'Positivo' : sign === 'negative' ? 'Negativo' : 'Zerado'}
      </dd>
    </div>
  )
}
