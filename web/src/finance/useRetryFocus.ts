import { useEffect, useRef, type RefObject } from 'react'

type Reading = {
  query: { month: string; category?: string; revision: number }
  loading: boolean
  failed: boolean
  reload: () => void
}

type Restore = (failed: boolean) => void

// Recarrega a leitura e, ao terminar, chama `restore` para devolver o foco, a menos que a pessoa
// o tenha movido para outro controle nesse meio-tempo.
export function useReloadFocus({ reading, view }: { reading: Reading; view: string }) {
  const { query } = reading
  const retryFocus = useRef<{
    from: typeof query
    query: typeof query
    listener: AbortController
    restore: Restore
  } | null>(null)

  useEffect(
    () => () => {
      retryFocus.current?.listener.abort()
      retryFocus.current = null
    },
    [view],
  )

  useEffect(() => {
    const attempt = retryFocus.current
    // O clique pode chegar antes dos efeitos da falha: com a consulta de onde ele partiu, a releitura nem começou.
    if (!attempt || attempt.from === query) return
    const matches =
      query.month === attempt.query.month &&
      query.category === attempt.query.category &&
      query.revision === attempt.query.revision
    if (matches && reading.loading && !attempt.listener.signal.aborted) return
    retryFocus.current = null
    const eligible = matches && !attempt.listener.signal.aborted
    attempt.listener.abort()
    if (eligible) attempt.restore(reading.failed)
  }, [query, reading.loading, reading.failed])

  // `start` troca a releitura padrão, para quem precisa contar o motivo dela.
  return function reload(trigger: HTMLButtonElement, restore: Restore, start = reading.reload) {
    retryFocus.current?.listener.abort()
    const listener = new AbortController()
    retryFocus.current = { from: query, query: { ...query, revision: query.revision + 1 }, listener, restore }
    // A removed button leaves focus on body; moving to another control cancels the handoff.
    document.addEventListener(
      'focusin',
      event => {
        if (event.target !== trigger && event.target !== document.body) listener.abort()
      },
      { signal: listener.signal },
    )
    start()
  }
}

// "Tentar novamente": o foco vai ao recorte lido ou volta ao botão, se falhou de novo.
export function useRetryFocus({
  reading,
  view,
  retryButton,
  scope,
}: {
  reading: Reading
  view: string
  retryButton: RefObject<HTMLButtonElement | null>
  scope: RefObject<HTMLElement | null>
}) {
  const reload = useReloadFocus({ reading, view })
  return (trigger: HTMLButtonElement) =>
    reload(trigger, failed => (failed ? retryButton.current : scope.current)?.focus())
}
