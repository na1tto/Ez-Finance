import { useState, type CSSProperties } from 'react'

// O preenchimento de uma barra, que cresce da largura antiga à nova. Um valor pequeno continua visível; zero, não.
export function GrowingBar({
  share,
  from = 0,
  delay = 0,
  ink,
}: {
  /** Largura, em % do trilho. */
  share: number
  /** Largura de onde a barra cresce. */
  from?: number
  delay?: number
  ink: string
}) {
  // Fica a largura de quando a barra apareceu: mudar no meio faria a animação saltar.
  const [start] = useState(from)
  return (
    <span
      style={{ width: `${share}%`, '--bar-from': `${start}%`, animationDelay: `${delay}ms` } as CSSProperties}
      className={`category-bar block h-full rounded-full ${share > 0 ? 'min-w-1' : ''} ${ink}`}
    />
  )
}
