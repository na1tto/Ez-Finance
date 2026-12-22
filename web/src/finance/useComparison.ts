import { useEffect, useState } from 'react'
import { ApiError, getMonthly } from './api'
import { moveMonth, today } from './model/dates'
import { compareMonths, type Comparison } from './model/summary'
import type { Monthly } from './model/transaction'
import type { useMonthly } from './useMonthly'

// Quem folheia os meses não gasta uma segunda leitura por mês: a API limita leituras por pessoa.
const pauseMs = 400

// Lê o mês anterior depois que o recorte foi confirmado. É um complemento: uma falha aqui não vira erro
// da tela nem atrasa os totais. `undefined` = lendo; `null` = sem comparação.
export function useComparison({
  display,
  enabled,
  token,
  lifetime,
  expire,
}: {
  display: ReturnType<typeof useMonthly>['display']
  enabled: boolean
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
}): Comparison | null | undefined {
  const [result, setResult] = useState<{ data: Monthly; comparison: Comparison | null }>()
  const data = display?.data
  const category = display?.query.category ?? ''
  const previous = data && data.month <= today().slice(0, 7) ? moveMonth(data.month, -1) : undefined
  const comparable = data !== undefined && previous !== undefined && previous !== data.month
  const settled = result !== undefined && result.data === data

  useEffect(() => {
    if (!enabled || !comparable || settled) return
    const controller = new AbortController()
    const signal = AbortSignal.any([lifetime, controller.signal])
    const pause = setTimeout(() => {
      void getMonthly({ token, signal }, previous, category)
        .then(before => {
          if (!signal.aborted) setResult({ data, comparison: compareMonths(data, before) })
        })
        .catch((error: unknown) => {
          if (signal.aborted) return
          setResult({ data, comparison: null })
          if (error instanceof ApiError && error.status === 401) expire(token)
        })
    }, pauseMs)
    return () => {
      clearTimeout(pause)
      controller.abort()
    }
  }, [enabled, comparable, settled, data, previous, category, token, lifetime, expire])

  if (!comparable) return null
  return settled ? result.comparison : undefined
}
