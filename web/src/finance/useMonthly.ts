import { useEffect, useMemo, useState } from 'react'
import { ApiError, getMonthly } from './api'
import type { Category } from './model/categories'
import { monthLabel, today } from './model/dates'
import { cropMonth } from './model/summary'
import type { Monthly, TransactionFields } from './model/transaction'

type WriteNotice = { message: string }
// Cada leitura é um objeto novo: é a identidade dele que diz se o resultado na mão é o pedido.
type Reading = { month: string; revision: number; afterWrite?: WriteNotice }
type Scope = { reading: Reading; category: Category | ''; outsideWrite?: string }
type Result = { reading: Reading; data?: Monthly }
type Confirmed = Required<Result>

// Lê sempre o mês inteiro. A categoria é um recorte feito na tela: trocá-la não relê nada.
export function useMonthly(token: string, lifetime: AbortSignal, expire: (token: string) => void) {
  const [scope, setScope] = useState<Scope>(() => ({
    reading: { month: today().slice(0, 7), revision: 0 },
    category: '',
  }))
  const { reading, category, outsideWrite } = scope
  const [result, setResult] = useState<Result>()
  const [confirmed, setConfirmed] = useState<Confirmed>()
  const query = useMemo(() => ({ ...reading, category, outsideWrite }), [reading, category, outsideWrite])

  const reload = () => setScope(s => ({ ...s, reading: { ...s.reading, revision: s.reading.revision + 1 } }))
  const refreshAfterWrite = (afterWrite: WriteNotice, fields?: TransactionFields) =>
    setScope(s => {
      const month = fields?.occurredOn.slice(0, 7)
      const outside = month && (month !== s.reading.month || (s.category && s.category !== fields?.categoryId))
      return {
        ...s,
        reading: { ...s.reading, revision: s.reading.revision + 1, afterWrite },
        outsideWrite: outside
          ? `Lançamento salvo em ${monthLabel(month)}. Ele não faz parte do recorte selecionado.`
          : s.outsideWrite,
      }
    })
  const selectScope = (next: { month: string; category: Category | '' }) =>
    setScope(s => {
      const sameMonth = s.reading.month === next.month
      if (sameMonth && s.category === next.category) return s
      return {
        reading: sameMonth ? s.reading : { month: next.month, revision: s.reading.revision, afterWrite: undefined },
        category: next.category,
      }
    })
  const selectMonth = (month: string) => selectScope({ month, category })
  const selectCategory = (next: Category | '') => selectScope({ month: reading.month, category: next })

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([lifetime, controller.signal])
    void getMonthly({ token, signal }, reading.month, '')
      .then(data => {
        if (signal.aborted) return
        setConfirmed({ reading, data })
        setResult({ reading, data })
      })
      .catch((error: unknown) => {
        if (signal.aborted) return
        setResult({ reading })
        if (error instanceof ApiError && error.status === 401) expire(token)
      })
    return () => controller.abort()
  }, [reading, token, lifetime, expire])

  const current = result?.reading === reading
  const loading = !current
  const failed = current && !result.data
  const shown = loading ? undefined : confirmed
  // `whole` é o mês como a API mandou; `data`, só a categoria escolhida.
  const display = useMemo(
    () =>
      shown && {
        query: { month: shown.reading.month, category },
        whole: shown.data,
        data: cropMonth(shown.data, category),
      },
    [shown, category],
  )
  return {
    query,
    selectMonth,
    selectCategory,
    selectScope,
    reload,
    refreshAfterWrite,
    loading,
    failed,
    display,
  }
}
