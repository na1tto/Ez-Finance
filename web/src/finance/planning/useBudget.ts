import { useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, getBudget, getMonthly } from '../api'
import { buildBudget, type BudgetView } from '../model/budget'

type Query = { month: string; revision: number; enabled: boolean }
// Quem folheia os meses não gasta um par de leituras por mês: a API limita leituras por pessoa.
const pauseMs = 400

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
  /** Gravação já confirmada que esta releitura ainda não mostrou. */
  const [wrote, setWrote] = useState<{ month: string; message: string }>()
  const asked = useRef<Query>(undefined)

  useEffect(() => {
    const before = asked.current
    asked.current = query
    if (!query.enabled) return
    // Só a troca de mês espera; abrir a área e recarregar leem na hora.
    const paging = before?.enabled && before.revision === query.revision && before.month !== query.month
    const controller = new AbortController()
    const signal = AbortSignal.any([lifetime, controller.signal])
    // O 401 é visto em cada leitura: o par só informa a primeira falha.
    const watch = (error: unknown) => {
      if (!signal.aborted && error instanceof ApiError && error.status === 401) expire(token)
      throw error
    }
    const read = () => {
      // Sempre o mês inteiro: a categoria escolhida nas outras áreas não entra no orçamento.
      void Promise.all([
        getMonthly({ token, signal }, query.month, '').catch(watch),
        getBudget({ token, signal }, query.month).catch(watch),
      ])
        .then(([monthly, budget]) => {
          if (signal.aborted) return
          const data = { month: query.month, view: buildBudget(monthly, budget) }
          setConfirmed(data)
          setWrote(undefined)
          setResult({ query, data })
        })
        .catch(() => {
          if (!signal.aborted) setResult({ query })
        })
    }
    const pause = paging ? setTimeout(read, pauseMs) : undefined
    if (!paging) read()
    return () => {
      clearTimeout(pause)
      controller.abort()
    }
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
    /** O que foi salvo antes desta leitura, enquanto nenhuma chegou depois. */
    wrote: wrote?.month === month ? wrote.message : undefined,
    /** `message` diz o que acabou de ser salvo, para uma falha de leitura não parecer falha de gravação. */
    reload: (message?: string) => {
      if (message) setWrote({ month, message })
      setRevision(previous => previous + 1)
    },
  }
}
