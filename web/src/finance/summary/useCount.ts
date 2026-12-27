import { useLayoutEffect, useRef, type RefObject } from 'react'
import { writeAmount } from '../useBalanceCount'

/** Último valor desenhado de cada total, pelo nome. */
export type Shown = Map<string, number>

// Conta um valor do anterior ao novo, escrevendo em `Amount`. Quem usa dá a ele `key={cents}`.
export function useCount({
  name,
  cents,
  shown,
  duration,
}: {
  name: string
  cents: number
  shown: RefObject<Shown>
  duration: number
}) {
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
  }, [name, cents, shown, duration])

  return visual
}
