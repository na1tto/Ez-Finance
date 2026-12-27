import { useEffect, useRef, useState } from 'react'
import { readLimit } from '../model/budget'
import type { ExpenseCategory } from '../model/categories'
import { amountText } from '../model/money'
import { goTo } from '../../ui/motion'
import { useReloadFocus } from '../useRetryFocus'
import { writeLimit, type LimitState } from './limitWrite'
import type { useBudget } from './useBudget'

/** Limite em edição; `limitCents` é o que se sabe estar salvo agora. O gasto e os dias são os da tela ao abrir. */
export type LimitTarget = LimitState & { trigger: HTMLButtonElement; spentCents: number; daysLeft: number }
type LimitError = { inField: boolean; message: string }

const focusFirst = (...ids: string[]) =>
  ids
    .map(id => document.getElementById(id))
    .find(node => node !== null)
    ?.focus()

export function useLimitEditor({
  budget,
  view,
  token,
  lifetime,
  expire,
  onSaved,
}: {
  budget: ReturnType<typeof useBudget>
  view: string
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
  onSaved: (message: string) => void
}) {
  const [target, setTarget] = useState<LimitTarget | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState<'' | 'Salvando…' | 'Removendo…'>('')
  const [error, setError] = useState<LimitError | null>(null)
  const flight = useRef<AbortController | null>(null)
  const outdated = useRef(false)
  const returnTo = useRef<HTMLButtonElement | null>(null)
  const reload = useReloadFocus({ reading: budget, view })

  // A gravação não sobrevive à tela: sem ela, não há onde mostrar nem anunciar o resultado.
  useEffect(() => () => flight.current?.abort(), [])

  useEffect(() => {
    if (target || !returnTo.current) return
    const trigger = returnTo.current
    returnTo.current = null
    if (trigger.isConnected) trigger.focus()
    else focusFirst('monthly-title')
  }, [target])

  function open(categoryId: ExpenseCategory, trigger: HTMLButtonElement) {
    if (!budget.view || !budget.month || lifetime.aborted) return
    const { limited, unlimited, daysLeft = 0 } = budget.view
    const line = limited.find(row => row.categoryId === categoryId)
    const limitCents = line?.limitCents ?? null
    const { spentCents = 0 } = line ?? unlimited.find(row => row.categoryId === categoryId) ?? {}
    outdated.current = false
    setAmount(limitCents === null ? '' : amountText(limitCents))
    setError(null)
    setTarget({ month: budget.month, categoryId, limitCents, trigger, spentCents, daysLeft })
  }

  // Fecha e relê. O foco e o destaque vão à categoria, no cartão ou na linha em que ela estiver na tela relida: sem
  // confirmação, o que se sabia do limite antes pode não valer mais. `saved` diz o que foi gravado.
  function closeAndReload({ trigger, categoryId }: LimitTarget, saved?: string) {
    setTarget(null)
    const restore = (failed: boolean) => {
      const control =
        document.getElementById(`limit-${categoryId}`) ?? document.getElementById(`define-limit-${categoryId}`)
      const line = control?.closest('li')
      if (failed) focusFirst('budget-retry')
      else if (!control || !line) focusFirst('budget-summary', 'monthly-title')
      else {
        control.focus({ preventScroll: true })
        goTo(line)
      }
    }
    reload(trigger, restore, () => budget.reload(saved))
  }

  async function send(limitCents: number | null) {
    if (!target || flight.current || lifetime.aborted) return
    const own = new AbortController()
    flight.current = own
    setBusy(limitCents === null ? 'Removendo…' : 'Salvando…')
    setError(null)
    const { month, categoryId } = target
    const outcome = await writeLimit(
      { token, signal: AbortSignal.any([lifetime, own.signal]) },
      { month, categoryId, limitCents },
      outdated.current,
      () => expire(token),
    )
    flight.current = null
    if (!outcome) return
    setBusy('')
    if (outcome.saved) {
      const message = limitCents === null ? 'Limite removido.' : 'Limite salvo.'
      closeAndReload(target, message)
      onSaved(message)
      return
    }
    if (outcome.outdated) outdated.current = true
    if (outcome.stored !== undefined) setTarget({ ...target, limitCents: outcome.stored })
    setError({ inField: false, message: outcome.message })
  }

  return {
    target,
    amount,
    busy,
    error,
    open,
    change: (value: string) => {
      setAmount(value)
      setError(null)
    },
    save: () => {
      const limit = readLimit(amount)
      if (typeof limit === 'string') setError({ inField: true, message: limit })
      else void send(limit)
    },
    remove: () => void send(null),
    cancel: () => {
      if (!target || flight.current) return
      if (outdated.current) {
        closeAndReload(target)
        return
      }
      returnTo.current = target.trigger
      setTarget(null)
    },
  }
}
