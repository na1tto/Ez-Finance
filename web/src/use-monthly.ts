import { useEffect, useState } from 'react'
import { ApiError, getMonthly } from './api'
import { today, type Category, type Monthly } from './finance'

type WriteNotice = { message: string }
type Query = { month: string; category: Category | ''; revision: number; afterWrite?: WriteNotice }
type Result = { query: Query; data?: Monthly }

export function useMonthly(token: string, lifetime: AbortSignal, expire: (token: string) => void) {
  const [query, setQuery] = useState<Query>(() => ({ month: today().slice(0, 7), category: '', revision: 0 }))
  const [result, setResult] = useState<Result>()
  const [confirmed, setConfirmed] = useState<Result>()
  const reload = () => setQuery(q => ({ ...q, revision: q.revision + 1 }))
  const refreshAfterWrite = (afterWrite: WriteNotice) => setQuery(q => ({ ...q, revision: q.revision + 1, afterWrite }))
  const selectMonth = (month: string) => setQuery(q => q.month === month ? q : { ...q, month, afterWrite: undefined })
  const selectCategory = (category: Category | '') => setQuery(q => q.category === category ? q : { ...q, category, afterWrite: undefined })
  const selectScope = (scope: Pick<Query, 'month' | 'category'>) => setQuery(q =>
    q.month === scope.month && q.category === scope.category ? q : { ...q, ...scope, afterWrite: undefined })

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([lifetime, controller.signal])
    void getMonthly({ token, signal }, query.month, query.category).then(data => {
      if (signal.aborted) return
      setConfirmed({ query, data })
      setResult({ query, data })
    }).catch(error => {
      if (signal.aborted) return
      setResult({ query })
      if (error instanceof ApiError && error.status === 401) expire(token)
    })
    return () => controller.abort()
  }, [query, token, lifetime, expire])

  const current = result?.query === query
  const loading = !current
  const failed = current && !result.data
  return { query, selectMonth, selectCategory, selectScope, reload, refreshAfterWrite, loading, failed, display: failed ? confirmed : current ? result : undefined }
}
