import type { ReactNode } from 'react'

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-frame relative isolate grid min-h-dvh grid-rows-[1fr_auto_1fr] gap-4 px-4 py-4">
      <div
        className="auth-corners pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden lg:block"
        aria-hidden="true"
      >
        <div className="auth-corner-top absolute start-0 top-0 bg-(--auth-mint)" />
        <div className="absolute end-0 bottom-8 h-[3.75rem] w-[6.75rem] rounded-tl-[2rem] bg-(--action-hover)" />
        <div className="absolute end-0 bottom-0 h-[3.875rem] w-[13.5rem] rounded-tl-[3.875rem] bg-(--auth-mint)" />
      </div>
      <div className="row-start-2 mx-auto grid w-full max-w-[28.5rem] gap-6">
        <p className="auth-logo text-center font-(family-name:--display) text-4xl leading-tight font-bold tracking-[-.055em] text-(--action-hover)">
          <span aria-hidden="true">EZ$</span>
          <span className="sr-only">Ez Finance</span>
        </p>
        <div className="auth-card rounded-2xl border border-(--line) bg-(--paper) px-0 py-4 sm:p-10 sm:pb-12">
          {children}
        </div>
      </div>
      <footer className="row-start-3 self-end justify-self-center text-xs text-(--muted)">
        <a className="inline-flex min-h-11 items-center px-2" href="/diagnostico">
          Diagnóstico local
        </a>
      </footer>
    </div>
  )
}
