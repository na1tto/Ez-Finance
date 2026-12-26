import type { Ref } from 'react'
import { balanceSign, money, moneyParts } from '../model/money'
import { hero } from '../../ui/classes'
import { Icon } from '../../ui/Icon'

export function BalanceCard({ cents, visual }: { cents: number; visual: Ref<HTMLSpanElement> }) {
  const sign = balanceSign(cents)
  const [currency, whole, fraction] = moneyParts(cents)
  return (
    <div
      data-balance={sign}
      className={`balance-surface @container grid min-w-0 gap-2 overflow-hidden p-4 sm:col-span-full lg:col-span-1 ${hero}`}
    >
      <dt className="type-ui font-semibold text-(--text-hero-muted)">Saldo do período</dt>
      <dd className="min-w-0 type-display text-(--balance-ink) [overflow-wrap:anywhere]">
        <span className="sr-only" data-balance-final>
          {money(cents)}
        </span>
        {/* As três partes que a contagem do saldo escreve. */}
        <span key={cents} ref={visual} aria-hidden="true">
          <span>{currency}</span>
          <span>{whole}</span>
          <span>{fraction}</span>
        </span>
      </dd>
      <dd data-balance-sign className="flex items-center gap-1 type-micro font-semibold text-(--text-hero-muted)">
        {cents !== 0 && <Icon name={cents > 0 ? 'arrowUp' : 'arrowDown'} className="size-3.5" />}
        {sign === 'positive' ? 'Positivo' : sign === 'negative' ? 'Negativo' : 'Zerado'}
      </dd>
    </div>
  )
}
