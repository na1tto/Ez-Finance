import type { RefObject } from 'react'
import { money } from '../model/money'
import { Amount } from './Amount'
import { useCount, type Shown } from './useCount'

// Total do recorte: conta do valor anterior ao novo. O leitor de tela recebe só o valor final.
export function CountedTotal({
  name,
  counter = name,
  cents,
  shown,
  duration = 350,
}: {
  name: string
  /** Identifica a contagem quando o nome muda com o valor. */
  counter?: string
  cents: number
  shown: RefObject<Shown>
  duration?: number
}) {
  const visual = useCount({ name: counter, cents, shown, duration })
  return (
    <div className="min-w-28">
      <dt className="type-ui text-(--text-hero-muted) [overflow-wrap:anywhere]">{name}</dt>
      <dd className={`type-section font-bold [overflow-wrap:anywhere] ${cents < 0 ? 'text-(--text-hero-danger)' : ''}`}>
        <span className="sr-only" data-total-final>
          {money(cents)}
        </span>
        <Amount key={cents} cents={cents} visual={visual} hidden />
      </dd>
    </div>
  )
}
