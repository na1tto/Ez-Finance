import type { Ref } from 'react'
import { moneyParts } from '../model/money'

// Valor em destaque, com a moeda e os centavos menores. A contagem do saldo escreve nestas três partes.
export function Amount({ cents, visual, hidden }: { cents: number; visual?: Ref<HTMLSpanElement>; hidden?: boolean }) {
  const [currency, whole, fraction] = moneyParts(cents)
  return (
    <span ref={visual} aria-hidden={hidden}>
      <span className="type-fraction">{currency}</span>
      <span>{whole}</span>
      <span className="type-fraction">{fraction}</span>
    </span>
  )
}
