import { useLayoutEffect, useRef, type RefObject } from 'react'
import { balanceSign, money } from './model/money'
import type { FinanceView } from './shell/FinanceShell'
import type { useMonthly } from './useMonthly'

type Display = ReturnType<typeof useMonthly>['display']

// Counts the balance from its previous value (or zero when entering a view), following docs/contexto/DESIGN.md's motion matrix.
export function useBalanceCount({
  display,
  failed,
  view,
  visualRef,
}: {
  display: Display
  failed: boolean
  view: FinanceView
  visualRef: RefObject<HTMLSpanElement | null>
}) {
  const balanceView = useRef<FinanceView | null>(null)
  const previousBalance = useRef<{ result: NonNullable<Display>; scope: string; cents: number } | null>(null)
  const countedResult = useRef<Display>(undefined)
  const interruptedCount = useRef(false)

  useLayoutEffect(() => {
    const result = display
    if (failed || (view !== 'wallet' && view !== 'analytics')) {
      balanceView.current = view
      previousBalance.current = null
      interruptedCount.current = false
      return
    }
    const entering = balanceView.current !== view
    if (!result?.data || (!entering && previousBalance.current?.result === result)) return
    balanceView.current = view
    const prior = previousBalance.current
    const scope = `${result.query.month}:${result.query.category}`
    const cents = result.data.totals.balanceCents
    previousBalance.current = { result, scope, cents }
    const interrupted = interruptedCount.current
    interruptedCount.current = false
    const visual = visualRef.current
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const from = entering ? 0 : prior?.scope === scope ? prior.cents : undefined
    if (!visual || motion.matches || (!entering && interrupted) || from === undefined || from === cents) return

    countedResult.current = result
    const start = performance.now()
    const delta = cents - from
    const duration = Math.abs(delta) > 10 ? 550 : 300
    const surface = visual.closest<HTMLElement>('.balance-surface')
    const initialSign = balanceSign(from)
    const confirmedSign = balanceSign(cents)
    if (surface && initialSign !== confirmedSign) {
      surface.dataset.balanceTone = initialSign
      // A confirmed read can remount the card. Resolve its starting colors before the first frame.
      void getComputedStyle(surface).getPropertyValue('background-image')
    }
    let displayed = from
    let frame = 0
    let running = true
    const finish = () => {
      running = false
      cancelAnimationFrame(frame)
      motion.removeEventListener('change', finish)
      visual.textContent = money(cents)
      delete visual.dataset.counting
      if (surface) delete surface.dataset.balanceTone
    }
    const draw = (time: number) => {
      const t = Math.max(0, Math.min(1, (time - start) / duration))
      if (t === 1) return finish()
      const target = from + Math.round(delta * (1 - (1 - t) ** 3))
      displayed = Math.abs(delta) <= 10 && Math.abs(target - displayed) > 1 ? displayed + Math.sign(delta) : target
      visual.textContent = money(displayed)
      if (surface?.dataset.balanceTone && balanceSign(displayed) === confirmedSign) {
        if (initialSign !== 'zero' && confirmedSign !== 'zero') surface.dataset.balanceCrossing = initialSign
        delete surface.dataset.balanceTone
      }
      frame = requestAnimationFrame(draw)
    }
    visual.dataset.counting = 'true'
    visual.textContent = money(from)
    motion.addEventListener('change', finish)
    frame = requestAnimationFrame(draw)
    return () => {
      interruptedCount.current = running
      if (surface) delete surface.dataset.balanceCrossing
      finish()
    }
  }, [display, failed, view, visualRef])

  return countedResult
}
