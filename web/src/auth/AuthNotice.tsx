import { useEffect, useRef, type ReactNode } from 'react'
import { authLink } from '../routes'
import { Icon, type IconName } from '../ui/Icon'
import { secondary, title as titleStyle } from '../ui/classes'

// Aviso que ocupa o cartão da entrada: ícone num anel, título, texto e uma ação. Ao aparecer, foca o título.
export function AuthNotice({
  icon,
  titleId,
  title,
  opening,
  action,
  back,
  children,
}: {
  icon: IconName
  titleId: string
  title: string
  /** Resposta a uma ação da pessoa: o aviso abre e o anel se desenha. */
  opening: boolean
  action?: ReactNode
  /** Texto do link que leva para a entrada. */
  back?: string
  children: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <section
      aria-labelledby={titleId}
      className={`grid content-center justify-items-center gap-2 text-center ${opening ? 'auth-opening' : ''}`}
    >
      <span className="relative grid size-(--auth-ring) place-items-center text-(--icon-accent)">
        <svg aria-hidden="true" className="absolute inset-0 -rotate-90" viewBox="0 0 96 96" fill="none">
          <circle
            className="auth-ring"
            cx="48"
            cy="48"
            r="44.5"
            pathLength="100"
            stroke="currentColor"
            strokeWidth="7"
          />
        </svg>
        <Icon name={icon} className="size-8" />
      </span>
      <h1 ref={heading} tabIndex={-1} id={titleId} className={`${titleStyle} mt-2`}>
        {title}
      </h1>
      <div className="grid max-w-80 type-body text-(--text-muted) *:[grid-area:1/1]">{children}</div>
      {action}
      {back && (
        <a
          className={`${secondary} mt-2 inline-grid place-items-center px-6 hover:bg-(--surface-control-hover)`}
          href={authLink(false)}
        >
          {back}
        </a>
      )}
    </section>
  )
}
