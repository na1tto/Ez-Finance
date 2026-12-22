import type { ReactNode } from 'react'
import { Brand } from '../ui/Brand'
import { AuthBackdrop } from './AuthBackdrop'

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-frame relative isolate grid min-h-dvh grid-rows-[1fr_auto_1fr] gap-4 bg-(--surface-tint) p-4">
      <AuthBackdrop />
      <div className="row-start-2 mx-auto grid w-full max-w-[25rem] grid-cols-[minmax(0,1fr)] gap-4">
        <div className="auth-brand justify-self-center">
          <Brand />
        </div>
        <div className="auth-card rounded-lg border border-(--border-subtle) bg-(--surface-raised) p-4 min-[22rem]:p-6 sm:p-8">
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
