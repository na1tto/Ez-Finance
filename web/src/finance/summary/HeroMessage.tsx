import type { ReactNode, Ref } from 'react'
import { hero } from '../../ui/classes'

// Bloco lilás quando não há número para mostrar: mês vazio ou leitura que falhou.
export function HeroMessage({
  scope,
  id,
  title,
  alert = false,
  art,
  actions,
  children,
}: {
  scope?: Ref<HTMLElement>
  id?: string
  title: string
  /** Lê a mensagem em voz alta assim que ela aparece. */
  alert?: boolean
  art: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      ref={scope}
      id={id}
      tabIndex={scope ? -1 : undefined}
      aria-label={title}
      className={`wallet-hero grid items-center gap-3 p-6 lg:px-8 ${hero}`}
    >
      <div className="min-w-0">
        <div role={alert ? 'alert' : undefined}>
          <h2 className="max-w-[17ch] type-headline text-balance">{title}</h2>
          <div className="mt-3 max-w-[42ch] type-field text-(--text-hero-muted)">{children}</div>
        </div>
        {actions ? <div className="mt-6 flex flex-wrap gap-3 max-sm:flex-col">{actions}</div> : null}
      </div>
      <div className="w-48 text-(--text-hero) max-lg:order-first max-lg:-ms-4 lg:w-75 lg:justify-self-center">
        {art}
      </div>
    </section>
  )
}
