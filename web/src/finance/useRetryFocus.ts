import { useEffect, useRef, type RefObject } from 'react'

type Reading = {
  query: { month: string; category?: string; revision: number }
  loading: boolean
  failed: boolean
  reload: () => void
}

// Recarrega a leitura e, ao terminar, devolve o foco ao recorte (ou ao botão, se falhou de novo),
// a menos que a pessoa tenha movido o foco para outro controle nesse meio-tempo.
export function useRetryFocus({
  reading,
  view,
  retryButton,
  scope,
}: {
  reading: Reading
  view: string
  retryButton: RefObject<HTMLButtonElement | null>
  scope: RefObject<HTMLDivElement | null>
}) {
  const { query } = reading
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
    if (matches && reading.loading && !attempt.listener.signal.aborted) return
    retryFocus.current = null
    const restore = matches && !attempt.listener.signal.aborted
    attempt.listener.abort()
    if (restore) (reading.failed ? retryButton.current : scope.current)?.focus()
  }, [query, reading.loading, reading.failed, retryButton, scope])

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
    reading.reload()
  }
}
