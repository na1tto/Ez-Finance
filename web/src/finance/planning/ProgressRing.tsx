import { useState, type CSSProperties, type ReactNode } from 'react'
import '../../styles/motion.css'

// Quanto de um limite já foi usado, em anel, na cor do texto. Decorativo: quem usa traz os mesmos valores em texto.
export function ProgressRing({
  share,
  from,
  weight,
  className,
  children,
}: {
  /** Parte preenchida, de 0 a 100. */
  share: number
  /** Parte de onde o anel cresce. */
  from: number
  /** Espessura do traço, em % do diâmetro. */
  weight: number
  /** Tamanho e cor. */
  className: string
  /** O que fica no meio. */
  children: ReactNode
}) {
  // Fica a parte de quando o anel apareceu: mudar no meio faria a animação saltar.
  const [start] = useState(from)
  const circle = { cx: 50, cy: 50, r: 50 - weight / 2 }
  return (
    <span data-ring className={`relative grid shrink-0 place-items-center ${className}`}>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 100 100"
        fill="none"
        stroke="currentColor"
        strokeWidth={weight}
        className="absolute inset-0 size-full -rotate-90"
      >
        <circle {...circle} className="opacity-15" />
        {share > 0 ? (
          <circle
            {...circle}
            data-ring-share={Math.round(share)}
            pathLength={100}
            strokeDasharray={`${share} 100`}
            // Quase cheio, as pontas redondas se encostariam e o anel pareceria completo.
            strokeLinecap={share > 93 && share < 100 ? 'butt' : 'round'}
            style={{ '--ring-from': `${start} 100` } as CSSProperties}
            className="progress-ring"
          />
        ) : null}
      </svg>
      {children}
    </span>
  )
}
