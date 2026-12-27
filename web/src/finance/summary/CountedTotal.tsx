import { useLayoutEffect, useRef, type RefObject } from 'react'
import { money } from '../model/money'
import { writeAmount } from '../useBalanceCount'
import { Amount } from './Amount'

/** Último valor desenhado de cada total, pelo nome. */
export type Shown = Map<string, number>

const duration = 350

// Total do recorte: conta do valor anterior ao novo. O leitor de tela recebe só o valor final.
export function CountedTotal({ name, cents, shown }: { name: string; cents: number; shown: RefObject<Shown> }) {
  const visual = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const node = visual.current
    const last = shown.current
    const from = last.get(name) ?? cents
    last.set(name, cents)
    if (!node || from === cents || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let start: number | undefined
    let frame = 0
    const show = (value: number) => {
      last.set(name, value)
      writeAmount(node, value)
    }
    const draw = (time: number) => {
      start ??= time
      const t = Math.min(1, (time - start) / duration)
      show(from + Math.round((cents - from) * (1 - (1 - t) ** 3)))
      if (t < 1) frame = requestAnimationFrame(draw)
      else delete node.dataset.counting
    }
    node.dataset.counting = 'true'
    show(from)
    frame = requestAnimationFrame(draw)
    // Interrompida, a próxima contagem parte do valor que estava na tela.
    return () => cancelAnimationFrame(frame)
  }, [name, cents, shown])

  return (
    <div className="min-w-28">
      <dt className="type-ui text-(--text-hero-muted)">{name}</dt>
      <dd className="type-section font-bold [overflow-wrap:anywhere]">
        <span className="sr-only" data-total-final>
          {money(cents)}
        </span>
        <Amount key={cents} cents={cents} visual={visual} hidden />
      </dd>
    </div>
  )
}
