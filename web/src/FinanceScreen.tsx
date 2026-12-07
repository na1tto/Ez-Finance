import { useEffect, useRef, useState } from 'react'
import { eyebrow, panel, subtitle } from './finance-style'
import { TransactionEditor } from './editor/TransactionEditor'
import { useTransactionEditor } from './editor/useTransactionEditor'
import { CardsWorkspace } from './FinanceOverview'
import { FinanceShell, type FinanceView } from './FinanceShell'
import { MonthlySummary } from './MonthlySummary'
import { useMonthly } from './use-monthly'
import type { Category } from './finance'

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
  const [view, setView] = useState<FinanceView>('wallet')
  const [registrationHighlight, setRegistrationHighlight] = useState<object | null>(null)
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(current => current === toast ? null : current), toastDuration)
    return () => window.clearTimeout(timer)
  }, [toast])
  const saveFocus = useRef<{ notice: { message: string }; view: FinanceView; returnId: string; listener: AbortController } | null>(null)
  const controller = useTransactionEditor({ token, lifetime, expire, signOut, onSaved: ({ message, returnId, fields }) => {
    const notice = { message }
    setToast(previous => ({ id: (previous?.id ?? 0) + 1, message }))
    saveFocus.current?.listener.abort()
    saveFocus.current = null
    const active = document.activeElement
    if (returnId && (active === document.body || active?.closest('section.expense'))) {
      const listener = new AbortController()
      saveFocus.current = { notice, view, returnId, listener }
      // A replaced editor control can leave focus on body; only a new target cancels the return.
      document.addEventListener('focusin', event => {
        if (event.target !== active && event.target !== document.body) listener.abort()
      }, { signal: listener.signal })
    }
    monthly.refreshAfterWrite(notice, fields)
  } })
  const showEditor = view === 'wallet' || view === 'transactions'
  const [analyticsOrigin, setAnalyticsOrigin] = useState<{ month: string; category: Category | ''; source: Category } | null>(null)
  const [destination, setDestination] = useState<'ledger-title' | `category-${Category}` | null>(null)

  const animatedSave = useRef<typeof controller.saved>(null)
  const report = useRef<HTMLDivElement>(null)
  const revealed = useRef<typeof monthly.display>(undefined)

  useEffect(() => {
    const result = monthly.display
    if (!result?.data || monthly.failed || revealed.current === result) return
    revealed.current = result
    const node = report.current
    if (node) return playOnce(node, 'confirmed-report', 'editorial-reveal')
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
    const focus = row || document.getElementById('ledger-title') || controller.focus.formTitle.current
    focus?.focus()
  }, [showEditor, view, monthly.query, monthly.loading, monthly.failed, controller.focus.formTitle])

  useEffect(() => {
    if (!registrationHighlight) return
    const timer = window.setTimeout(() => setRegistrationHighlight(null), 1000)
    return () => window.clearTimeout(timer)
  }, [registrationHighlight])

  function select(next: FinanceView) {
    setRegistrationHighlight(null)
    if (next !== 'transactions') setAnalyticsOrigin(null)
    setDestination(null)
    setView(next)
  }

  function openCategory(category: Category) {
    if (!monthly.display || monthly.failed) return
    const { month, category: original } = monthly.display.query
    setAnalyticsOrigin({ month, category: original, source: category })
    monthly.selectScope({ month, category })
    setView('transactions')
    setDestination('ledger-title')
  }

  function returnToAnalytics() {
    if (!analyticsOrigin) return
    controller.choose({ action: 'leave', navigate: () => {
      monthly.selectScope({ month: analyticsOrigin.month, category: analyticsOrigin.category })
      setDestination(`category-${analyticsOrigin.source}`)
      setAnalyticsOrigin(null)
      setView('analytics')
    } })
  }

  return <FinanceShell view={view} email={email} busy={Boolean(controller.busy)} select={select} signOut={() => controller.choose({ action: 'exit' })} editor={showEditor}
    onRegister={trigger => {
      controller.rememberCreateTrigger(trigger)
      if (view === 'wallet') setRegistrationHighlight({})
    }}>
    {view === 'cards' ? <CardsWorkspace openAnalytics={() => select('analytics')} /> : view === 'settings' ? <section className={`min-w-0 p-5 ${panel}`}>
      <p className={eyebrow}>Preferências</p>
      <h2 className={subtitle}>Minha conta</h2>
      <p className="mt-3 text-sm [overflow-wrap:anywhere]">{email}</p>
      <p className="mt-2 text-sm text-(--muted)">Mais opções de configuração em breve.</p>
      <div className="mt-4 bg-(--canvas) px-3"><a className="inline-flex min-h-11 items-center text-sm font-bold text-(--link)" href="/diagnostico">Diagnóstico local</a></div>
    </section> : <>
      {view === 'transactions' && analyticsOrigin ? <div>
        <button type="button" className="min-h-11 font-bold text-(--action-hover) underline disabled:opacity-60" disabled={Boolean(controller.busy || controller.pendingAction)} onClick={returnToAnalytics}>Voltar a Análises</button>
        {controller.pendingAction ? <p className="text-sm text-(--muted)">Resolva a operação antes de voltar a Análises.</p> : null}
      </div> : null}
      <MonthlySummary monthly={monthly} open={id => controller.choose({ action: 'open', id })} locked={Boolean(controller.busy)} view={view}
        openCards={() => select('cards')} openCategory={openCategory} register={controller.rememberCreateTrigger} report={report} />
    </>}
    <TransactionEditor visible={showEditor} highlighted={Boolean(registrationHighlight)} controller={controller} />
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 sm:start-auto sm:w-88">
      {toast && <div key={toast.id} className="overflow-hidden rounded-lg border border-(--action-hover) bg-(--success-paper) text-(--action-hover) shadow-lg">
        <div aria-hidden="true" className="h-1 bg-current/20">
          <div className="toast-countdown h-full origin-left bg-current" style={{ animationDuration: `${toastDuration}ms` }} />
        </div>
        <p className="px-4 py-3 text-sm font-semibold [overflow-wrap:anywhere]">{toast.message}</p>
      </div>}
    </div>
  </FinanceShell>
}
