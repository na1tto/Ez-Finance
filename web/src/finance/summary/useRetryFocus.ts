import { useEffect, useRef, type RefObject } from 'react'
import type { useMonthly } from '../useMonthly'

type Monthly = ReturnType<typeof useMonthly>

// Recarrega o resumo e, ao terminar, devolve o foco ao recorte (ou ao botão, se falhou de novo),
// a menos que a pessoa tenha movido o foco para outro controle nesse meio-tempo.
export function useRetryFocus({
  monthly,
  view,
  retryButton,
  scope,
}: {
  monthly: Monthly
  view: string
  retryButton: RefObject<HTMLButtonElement | null>
  scope: RefObject<HTMLDivElement | null>
}) {
  const { query } = monthly
  const retryFocus = useRef<{ query: typeof query; listener: AbortController } | null>(null)

  useEffect(
    () => () => {
      retryFocus.current?.listener.abort()
      retryFocus.current = null
    },
    [view],
  )

  useEffect(() => {
    const attempt = retryFocus.current
    if (!attempt) return
    const matches =
      query.month === attempt.query.month &&
      query.category === attempt.query.category &&
      query.revision === attempt.query.revision
    if (matches && monthly.loading && !attempt.listener.signal.aborted) return
    retryFocus.current = null
    const restore = matches && !attempt.listener.signal.aborted
    attempt.listener.abort()
    if (restore) (monthly.failed ? retryButton.current : scope.current)?.focus()
  }, [query, monthly.loading, monthly.failed, retryButton, scope])

  return function retry(trigger: HTMLButtonElement) {
    retryFocus.current?.listener.abort()
    const listener = new AbortController()
    retryFocus.current = { query: { ...query, revision: query.revision + 1 }, listener }
    // A removed button leaves focus on body; moving to another control cancels the handoff.
    document.addEventListener(
      'focusin',
      event => {
        if (event.target !== trigger && event.target !== document.body) listener.abort()
      },
      { signal: listener.signal },
    )
    monthly.reload()
  }
}
