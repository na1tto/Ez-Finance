import { useLayoutEffect, useRef, type RefObject } from 'react'
import { balanceSign, moneyParts } from './model/money'
import type { Monthly } from './model/transaction'
import type { FinanceView } from './shell/FinanceShell'
import type { useMonthly } from './useMonthly'

type Display = ReturnType<typeof useMonthly>['display']

// Escreve o valor nas três partes desenhadas por `Amount`.
export function writeAmount(visual: HTMLElement, cents: number) {
  const parts = moneyParts(cents)
  parts.forEach((part, index) => {
    const node = visual.children[index]
    if (node) node.textContent = part
  })
}

// Conta o saldo do valor anterior ao novo (ou de zero, ao entrar na tela). Na Carteira o saldo é sempre o do mês
// inteiro e conta também de um mês a outro; em Análises, só dentro do mesmo recorte.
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
  const previousBalance = useRef<{ data: Monthly; scope: string; cents: number } | null>(null)
  const countedResult = useRef<Monthly>(undefined)
  const interruptedCount = useRef(false)
  const wallet = view === 'wallet'
  const data = wallet ? display?.whole : display?.data
  const scope = wallet ? view : `${display?.query.month ?? ''}:${display?.query.category ?? ''}`

  useLayoutEffect(() => {
    if (failed || (!wallet && view !== 'analytics')) {
      balanceView.current = view
      previousBalance.current = null
      interruptedCount.current = false
      return
    }
    const entering = balanceView.current !== view
    if (!data || (!entering && previousBalance.current?.data === data)) return
    balanceView.current = view
    const prior = previousBalance.current
    const cents = data.totals.balanceCents
    previousBalance.current = { data, scope, cents }
    const interrupted = interruptedCount.current
    interruptedCount.current = false
    const visual = visualRef.current
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const from = entering ? 0 : prior?.scope === scope ? prior.cents : undefined
    if (!visual || motion.matches || (!entering && interrupted) || from === undefined || from === cents) return

    countedResult.current = data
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
      writeAmount(visual, cents)
      delete visual.dataset.counting
      if (surface) delete surface.dataset.balanceTone
    }
    const draw = (time: number) => {
      const t = Math.max(0, Math.min(1, (time - start) / duration))
      if (t === 1) return finish()
      const target = from + Math.round(delta * (1 - (1 - t) ** 3))
      displayed = Math.abs(delta) <= 10 && Math.abs(target - displayed) > 1 ? displayed + Math.sign(delta) : target
      writeAmount(visual, displayed)
      if (surface?.dataset.balanceTone && balanceSign(displayed) === confirmedSign) {
        if (initialSign !== 'zero' && confirmedSign !== 'zero') surface.dataset.balanceCrossing = initialSign
        delete surface.dataset.balanceTone
      }
      frame = requestAnimationFrame(draw)
    }
    visual.dataset.counting = 'true'
    writeAmount(visual, from)
    motion.addEventListener('change', finish)
    frame = requestAnimationFrame(draw)
    return () => {
      interruptedCount.current = running
      if (surface) delete surface.dataset.balanceCrossing
      finish()
    }
  }, [data, scope, failed, view, wallet, visualRef])

  return countedResult
}
