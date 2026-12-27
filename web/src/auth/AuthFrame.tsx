import type { ReactNode } from 'react'
import { Brand } from '../ui/Brand'
import { AuthBackdrop } from './AuthBackdrop'

export function AuthFrame({ children }: { children: ReactNode }) {
  // Em tela baixa, o espaço de cima deixa de acompanhar o do rodapé: sem isso a página rolaria em notebook.
  return (
    <div className="auth-frame relative isolate grid min-h-dvh grid-rows-[1fr_auto_1fr] gap-4 [@media(height<=47.5rem)]:grid-rows-[auto_auto_auto] [@media(height<=47.5rem)]:content-between bg-(--surface-auth) px-3 py-4 min-[481px]:px-4 [@media(height<=45rem)]:gap-2 [@media(height<=45rem)]:py-2">
      <AuthBackdrop />
      <div className="row-start-2 mx-auto grid w-full max-w-[26.25rem] grid-cols-[minmax(0,1fr)] gap-4 [@media(height<=45rem)]:gap-2">
        <div className="auth-brand justify-self-center">
          <Brand />
        </div>
        <div className="auth-card rounded-xl bg-(--surface-raised)">
          <div className="auth-content">{children}</div>
        </div>
      </div>
      <footer className="row-start-3 self-end justify-self-center type-micro text-(--text-muted)">
        <a className="inline-flex min-h-11 items-center px-2" href="/diagnostico">
          Diagnóstico local
        </a>
      </footer>
    </div>
  )
}
