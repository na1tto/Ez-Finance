import type { ReactNode } from 'react'

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-frame relative isolate grid min-h-dvh grid-rows-[1fr_auto_1fr] gap-4 px-4 py-4">
      <div
        className="auth-corners pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden lg:block"
        aria-hidden="true"
      >
        <div className="auth-corner-top absolute start-0 top-0" />
        <div className="auth-corner-accent absolute end-0 bottom-8" />
        <div className="auth-corner-bottom absolute end-0 bottom-0" />
      </div>
      <div className="row-start-2 mx-auto grid w-full max-w-[28.5rem] gap-6">
        <p className="auth-logo text-center type-title">
          <span aria-hidden="true">EZ$</span>
          <span className="sr-only">Ez Finance</span>
        </p>
        <div className="auth-card rounded-lg border border-(--border-subtle) bg-(--surface-raised) px-0 py-4 sm:p-8">
          {children}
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
