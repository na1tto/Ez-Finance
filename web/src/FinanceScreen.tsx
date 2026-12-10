import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { TransactionEditor } from './editor/TransactionEditor'
import { useTransactionEditor } from './editor/useTransactionEditor'
import { CardsWorkspace } from './finance/cards/CardsWorkspace'
import { FinanceShell, type FinanceView } from './finance/shell/FinanceShell'
import { MonthlySummary } from './finance/summary/MonthlySummary'
import { SettingsPanel } from './finance/settings/SettingsPanel'
import { useMonthly } from './finance/useMonthly'
import { balanceSign, money, type Category } from './finance'
import { replaceArea, viewFromUrl } from './routes'
import { Toast, type ToastMessage } from './ui/Toast'

type Props = { email?: string; token: string; lifetime: AbortSignal; expire: (token: string) => void; signOut: () => void }
const toastDuration = 2000
function playOnce(node: HTMLElement, className: string, animationName: string) {
  if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return
  const stop = () => {
    node.classList.remove(className)
    node.removeEventListener('animationend', finish)
    node.removeEventListener('animationcancel', finish)
  }
  function finish(event: AnimationEvent) {
    if (event.target === node && event.animationName === animationName) stop()
  }
  node.addEventListener('animationend', finish)
  node.addEventListener('animationcancel', finish)
  node.classList.add(className)
  return stop
}

export function FinanceScreen({ email, token, lifetime, expire, signOut }: Props) {
  const monthly = useMonthly(token, lifetime, expire)
  const [view, setView] = useState(viewFromUrl)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const expireToast = useCallback((expired: ToastMessage) => setToast(current => current === expired ? null : current), [])

  const saveFocus = useRef<{ notice: { message: string }; view: FinanceView; returnId: string; listener: AbortController } | null>(null)
  const controller = useTransactionEditor({ token, lifetime, expire, signOut, onSaved: ({ message, returnId, fields }) => {
    const notice = { message }
    setToast(previous => ({ id: (previous?.id ?? 0) + 1, message }))
    saveFocus.current?.listener.abort()
    saveFocus.current = null
    const active = document.activeElement
    if (returnId && (active === document.body || active?.closest('#transaction-dialog'))) {
      const listener = new AbortController()
      saveFocus.current = { notice, view, returnId, listener }
      const opener = document.getElementById(`entry-${returnId}`)?.closest('button')
      // A replaced editor control can leave focus on body; only a new target cancels the return.
      document.addEventListener('focusin', event => {
        if (event.target !== active && event.target !== opener && event.target !== document.body) listener.abort()
      }, { signal: listener.signal })
    }
    monthly.refreshAfterWrite(notice, fields)
  } })
  const showEditor = view === 'wallet' || view === 'transactions'
  const [analyticsOrigin, setAnalyticsOrigin] = useState<{ month: string; category: Category | ''; source: Category } | null>(null)
  const [destination, setDestination] = useState<'ledger-title' | `category-${Category}` | null>(null)

  const animatedSave = useRef<typeof controller.saved>(null)
  const report = useRef<HTMLDivElement>(null)
  const balanceVisual = useRef<HTMLSpanElement>(null)
  const balanceView = useRef<FinanceView | null>(null)
  const previousBalance = useRef<{ result: NonNullable<typeof monthly.display>; scope: string; cents: number } | null>(null)
  const countedResult = useRef<typeof monthly.display>(undefined)
  const interruptedCount = useRef(false)
  const revealed = useRef<typeof monthly.display>(undefined)

  useLayoutEffect(() => {
    const result = monthly.display
    if (monthly.failed || (view !== 'wallet' && view !== 'analytics')) {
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
    const visual = balanceVisual.current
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
      void getComputedStyle(surface).backgroundImage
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
  }, [monthly.display, monthly.failed, view])

  useEffect(() => {
    const result = monthly.display
    if (!result?.data || monthly.failed || revealed.current === result) return
    revealed.current = result
    const node = report.current
    if (node && countedResult.current !== result) return playOnce(node, 'confirmed-report', 'editorial-reveal')
  }, [monthly.display, monthly.failed, view])

  useEffect(() => {
    const saved = controller.saved
    if (monthly.loading || monthly.failed || !saved?.highlightId || animatedSave.current === saved) return
    animatedSave.current = saved
    const row = showEditor && document.getElementById(`entry-${saved.highlightId}`)?.closest('button')
    if (!row || !report.current?.contains(row)) return
    return playOnce(row, 'saved-row', 'editorial-saved')
  }, [view, showEditor, monthly.loading, monthly.failed, monthly.display, controller.saved])

  useEffect(() => {
    if (monthly.loading || !destination) return
    const target = document.getElementById(destination)
    const fallback = document.getElementById(destination === 'ledger-title' ? 'monthly-title' : 'period-reading-title')
    const focus = target ?? fallback ?? document.getElementById('monthly-title')
    focus?.focus()
    setDestination(null)
  }, [monthly.loading, destination])

  useEffect(() => () => saveFocus.current?.listener.abort(), [])

  useEffect(() => {
    const attempt = saveFocus.current
    if (!attempt) return
    const eligible = showEditor && attempt.view === view && monthly.query.afterWrite === attempt.notice && !attempt.listener.signal.aborted
    if (eligible && monthly.loading) return
    saveFocus.current = null
    attempt.listener.abort()
    if (!eligible) return
    const row = !monthly.failed && document.getElementById(`entry-${attempt.returnId}`)?.closest('button')
    const focus = row || document.getElementById('ledger-title') || document.getElementById('monthly-title')
    focus?.focus()
  }, [showEditor, view, monthly.query, monthly.loading, monthly.failed])

  function register(trigger: HTMLButtonElement) {
    saveFocus.current?.listener.abort()
    controller.openCreate(trigger)
  }

  function showView(next: FinanceView) {
    replaceArea(next)
    setView(next)
  }

  function select(next: FinanceView) {
    if (next !== 'transactions') setAnalyticsOrigin(null)
    setDestination(null)
    showView(next)
  }

  function openCategory(category: Category) {
    if (!monthly.display || monthly.failed) return
    const { month, category: original } = monthly.display.query
    setAnalyticsOrigin({ month, category: original, source: category })
    monthly.selectScope({ month, category })
    showView('transactions')
    setDestination('ledger-title')
  }

  function returnToAnalytics() {
    if (!analyticsOrigin) return
    controller.choose({ action: 'leave', navigate: () => {
      monthly.selectScope({ month: analyticsOrigin.month, category: analyticsOrigin.category })
      setDestination(`category-${analyticsOrigin.source}`)
      setAnalyticsOrigin(null)
      showView('analytics')
    } })
  }

  return <FinanceShell view={view} email={email} busy={Boolean(controller.busy)} select={select} signOut={() => controller.choose({ action: 'exit' })} editor={showEditor} onRegister={register}>
    {view === 'cards' ? <CardsWorkspace openAnalytics={() => select('analytics')} /> : view === 'settings' ? <SettingsPanel email={email} /> : <>
      {view === 'transactions' && analyticsOrigin ? <div>
        <button type="button" className="min-h-11 font-bold text-(--action-hover) underline disabled:opacity-60" disabled={Boolean(controller.busy || controller.pendingAction)} onClick={returnToAnalytics}>Voltar a Análises</button>
        {controller.pendingAction ? <p className="text-sm text-(--muted)">Resolva a operação antes de voltar a Análises.</p> : null}
      </div> : null}
      <MonthlySummary monthly={monthly} open={id => controller.choose({ action: 'open', id })} locked={Boolean(controller.busy)} view={view}
        openCards={() => select('cards')} openCategory={openCategory} register={register} report={report} balanceVisual={balanceVisual} />
    </>}
    <TransactionEditor controller={controller} />
    <Toast toast={toast} duration={toastDuration} onExpire={expireToast} />
  </FinanceShell>
}
