import { useEffect, useMemo, useState } from 'react'
import { ApiError, getBudget, getMonthly } from '../api'
import { buildBudget, type BudgetView } from '../model/budget'

type Query = { month: string; revision: number; enabled: boolean }
type Reading = { query: Query; data?: { month: string; view: BudgetView } }

// Lançamentos e limites valem como um par: sem os dois, não há orçamento a mostrar.
export function useBudget({
  month,
  enabled,
  token,
  lifetime,
  expire,
}: {
  month: string
  enabled: boolean
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
}) {
  const [revision, setRevision] = useState(0)
  // `enabled` faz parte da consulta: reabrir a área relê, porque os lançamentos podem ter mudado.
  const query = useMemo<Query>(() => ({ month, revision, enabled }), [month, revision, enabled])
  const [result, setResult] = useState<Reading>()
  const [confirmed, setConfirmed] = useState<Reading['data']>()

  useEffect(() => {
    if (!query.enabled) return
    const controller = new AbortController()
    const signal = AbortSignal.any([lifetime, controller.signal])
    // Sempre o mês inteiro: a categoria escolhida nas outras áreas não entra no orçamento.
    void Promise.all([getMonthly({ token, signal }, query.month, ''), getBudget({ token, signal }, query.month)])
      .then(([monthly, budget]) => {
        if (signal.aborted) return
        const data = { month: query.month, view: buildBudget(monthly, budget) }
        setConfirmed(data)
        setResult({ query, data })
      })
      .catch((error: unknown) => {
        if (signal.aborted) return
        setResult({ query })
        if (error instanceof ApiError && error.status === 401) expire(token)
      })
    return () => controller.abort()
  }, [query, token, lifetime, expire])

  const current = result?.query === query
  const failed = current && !result.data
  const shown = failed ? confirmed : current ? result.data : undefined
  return {
    query,
    /** Mês do que está na tela; com dado anterior, pode não ser o mês escolhido. */
    month: shown?.month,
    view: shown?.view,
    loading: enabled && !current,
    failed,
    stale: failed && confirmed !== undefined,
    reload: () => setRevision(previous => previous + 1),
  }
}
