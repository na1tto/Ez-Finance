import { useLayoutEffect, useRef, useState } from 'react'
import { writeAmount } from '../useBalanceCount'

const duration = 550

// Conta do valor que estava na tela até o novo, nas três partes desenhadas por `Amount`. Devolve a ref do valor.
export function useCount(cents: number, from: number) {
  const visual = useRef<HTMLSpanElement>(null)
  // Fica o valor de quando o bloco apareceu: a cada leitura ele aparece de novo.
  const [start] = useState(from)
  useLayoutEffect(() => {
    const node = visual.current
    if (!node || start === cents || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const began = performance.now()
    let frame = 0
    const draw = (time: number) => {
      const t = Math.max(0, Math.min(1, (time - began) / duration))
      writeAmount(node, start + Math.round((cents - start) * (1 - (1 - t) ** 3)))
      if (t < 1) frame = requestAnimationFrame(draw)
      else delete node.dataset.counting
    }
    node.dataset.counting = 'true'
    writeAmount(node, start)
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      writeAmount(node, cents)
      delete node.dataset.counting
    }
  }, [cents, start])
  return visual
}
