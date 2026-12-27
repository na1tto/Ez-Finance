import type { ReactNode } from 'react'
import { heading } from '../../ui/classes'

// Grupo da revisão: título com a contagem ao lado e, se preciso, uma frase de apoio.
export function ImportGroup({
  id,
  title,
  count,
  hint,
  children,
}: {
  id: string
  title: string
  count: number
  hint?: string | undefined
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="flex items-baseline gap-2">
        <span className={`${heading} type-section`}>{title}</span>{' '}
        <span className="type-ui font-normal text-(--text-muted)">{count}</span>
      </h3>
      {hint ? <p className="type-ui text-(--text-muted)">{hint}</p> : null}
      <ul className="mt-1 divide-y divide-(--border-subtle)" role="list">
        {children}
      </ul>
    </section>
  )
}
