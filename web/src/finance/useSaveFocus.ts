import { useEffect, useRef } from 'react'
import type { FinanceView } from './shell/FinanceShell'
import type { useMonthly } from './useMonthly'

type Attempt = {
  notice: { message: string }
  view: FinanceView
  returnId: string
  listener: AbortController
}

type Options = {
  monthly: ReturnType<typeof useMonthly>
  view: FinanceView
  showEditor: boolean
}

// Devolve o foco à linha salva quando a releitura termina, se a pessoa não foi para outro lugar nesse meio-tempo.
export function useSaveFocus({ monthly, view, showEditor }: Options) {
  const attempt = useRef<Attempt | null>(null)

  function cancel() {
    attempt.current?.listener.abort()
  }

  function track(notice: { message: string }, returnId?: string) {
    cancel()
    attempt.current = null
    const active = document.activeElement
    if (!returnId || !(active === document.body || active?.closest('#transaction-dialog'))) return
    const listener = new AbortController()
    attempt.current = { notice, view, returnId, listener }
    const opener = document.getElementById(`entry-${returnId}`)?.closest('button')
    // A replaced editor control can leave focus on body; only a new target cancels the return.
    document.addEventListener(
      'focusin',
      event => {
        if (event.target !== active && event.target !== opener && event.target !== document.body) listener.abort()
      },
      { signal: listener.signal },
    )
  }

  useEffect(() => () => attempt.current?.listener.abort(), [])

  useEffect(() => {
    const pending = attempt.current
    if (!pending) return
    const eligible =
      showEditor &&
      pending.view === view &&
      monthly.query.afterWrite === pending.notice &&
      !pending.listener.signal.aborted
    if (eligible && monthly.loading) return
    attempt.current = null
    pending.listener.abort()
    if (!eligible) return
    const row = !monthly.failed && document.getElementById(`entry-${pending.returnId}`)?.closest('button')
    const focus = row || document.getElementById('ledger-title') || document.getElementById('monthly-title')
    focus?.focus()
  }, [showEditor, view, monthly.query, monthly.loading, monthly.failed])

  return { track, cancel }
}
