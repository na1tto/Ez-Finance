import { useCallback, useEffect, useRef, useState } from 'react'
import { TransactionEditor } from './editor/TransactionEditor'
import { useTransactionEditor } from './editor/useTransactionEditor'
import { useStatementImport } from './import/useStatementImport'
import { LimitDialog } from './planning/LimitDialog'
import { PlanningWorkspace } from './planning/PlanningWorkspace'
import { useBudget } from './planning/useBudget'
import { useLimitEditor } from './planning/useLimitEditor'
import { FinanceShell, type FinanceView } from './shell/FinanceShell'
import { MonthPicker } from './shell/MonthPicker'
import { AnalyticsReturn } from './summary/AnalyticsReturn'
import { ScopeFilters } from './summary/ScopeFilters'
import { MonthlySummary } from './summary/MonthlySummary'
import { Wallet } from './summary/Wallet'
import { SettingsPanel } from './settings/SettingsPanel'
import { useComparison } from './useComparison'
import { useMonthly } from './useMonthly'
import type { Category, ExpenseCategory } from './model/categories'
import { useBalanceCount } from './useBalanceCount'
import { useReportMotion } from './useReportMotion'
import { useSaveFocus } from './useSaveFocus'
import { replaceArea, viewFromUrl } from '../routes'
import { Toast, type ToastMessage } from '../ui/Toast'

type Props = {
  email?: string
  token: string
  userId: string
  lifetime: AbortSignal
  expire: (token: string) => void
  signOut: () => void
}
const toastDuration = 2000

export function FinanceScreen({ email, token, userId, lifetime, expire, signOut }: Props) {
  const monthly = useMonthly(token, lifetime, expire)
  const [view, setView] = useState(viewFromUrl)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const expireToast = useCallback(
    (expired: ToastMessage) => setToast(current => (current === expired ? null : current)),
    [],
  )
  const notify = (message: string) => setToast(previous => ({ id: (previous?.id ?? 0) + 1, message }))

  const importer = useStatementImport({
    token,
    lifetime,
    expire,
    userId,
    onImported: count => {
      // Sem criados (tudo falhou e a pessoa concluiu): nada a anunciar, só reler.
      if (count > 0) notify(count === 1 ? '1 lançamento importado.' : `${count} lançamentos importados.`)
      monthly.reload()
      if (view === 'planning') budget.reload()
    },
    onFinished: () => controller.closeAfterImport(),
  })
  const comparison = useComparison({
    data: monthly.display?.whole,
    enabled: view === 'wallet',
    token,
    lifetime,
    expire,
  })
  const budget = useBudget({ month: monthly.query.month, enabled: view === 'planning', token, lifetime, expire })
  const limitEditor = useLimitEditor({ budget, view, token, lifetime, expire, onSaved: notify })
  const categoryFilter = useRef<HTMLSelectElement>(null)
  const showEditor = view === 'wallet' || view === 'transactions'
  const saveFocus = useSaveFocus({ monthly, view, showEditor })
  const controller = useTransactionEditor({
    token,
    lifetime,
    expire,
    signOut,
    guarded: importer.guarded,
    onClose: importer.discard,
    onSaved: ({ message, returnId, fields }) => {
      const notice = { message }
      notify(message)
      saveFocus.track(notice, returnId)
      monthly.refreshAfterWrite(notice, fields)
      if (view === 'planning') budget.reload()
    },
  })
  const [analyticsOrigin, setAnalyticsOrigin] = useState<{
    month: string
    category: Category | ''
    source: Category
  } | null>(null)
  const [destination, setDestination] = useState<'ledger-title' | `category-${Category}` | null>(null)

  const balanceVisual = useRef<HTMLSpanElement>(null)

  const countedResult = useBalanceCount({
    display: monthly.display,
    failed: monthly.failed,
    view,
    visualRef: balanceVisual,
  })
  const report = useReportMotion({ monthly, view, showEditor, saved: controller.saved, countedResult })

  useEffect(() => {
    if (monthly.loading || !destination) return
    const target = document.getElementById(destination)
    const fallback = document.getElementById(destination === 'ledger-title' ? 'monthly-title' : 'period-reading-title')
    const focus = target ?? fallback ?? document.getElementById('monthly-title')
    focus?.focus()
    setDestination(null)
  }, [monthly.loading, destination])

  function register(trigger: HTMLButtonElement) {
    saveFocus.cancel()
    controller.openCreate(trigger)
  }

  function importStatement(trigger: HTMLButtonElement) {
    register(trigger)
    importer.setMode('import')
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

  function openPlannedCategory(category: ExpenseCategory) {
    if (!budget.month) return
    monthly.selectScope({ month: budget.month, category })
    showView('transactions')
    setDestination('ledger-title')
  }

  function returnToAnalytics() {
    if (!analyticsOrigin) return
    controller.choose({
      action: 'leave',
      navigate: () => {
        monthly.selectScope({ month: analyticsOrigin.month, category: analyticsOrigin.category })
        setDestination(`category-${analyticsOrigin.source}`)
        setAnalyticsOrigin(null)
        showView('analytics')
      },
    })
  }

  const exit = () => controller.choose({ action: 'exit' })
  const month =
    view === 'settings' ? undefined : <MonthPicker month={monthly.query.month} selectMonth={monthly.selectMonth} />

  const summary = {
    monthly,
    open: (id: string) => controller.choose({ action: 'open', id }),
    locked: Boolean(controller.busy),
    register,
    report,
    balanceVisual,
  }

  return (
    <FinanceShell
      view={view}
      select={select}
      onRegister={register}
      month={month}
      toolbar={
        view === 'settings' ? undefined : (
          <ScopeFilters
            query={monthly.query}
            selectCategory={monthly.selectCategory}
            categoryRef={categoryFilter}
            monthOnly={view === 'planning' || view === 'wallet'}
          />
        )
      }
    >
      {view === 'planning' ? (
        <>
          <PlanningWorkspace budget={budget} openCategory={openPlannedCategory} openLimit={limitEditor.open} />
          {limitEditor.target ? <LimitDialog editor={limitEditor} target={limitEditor.target} /> : null}
        </>
      ) : view === 'settings' ? (
        <SettingsPanel email={email} busy={Boolean(controller.busy)} signOut={exit} />
      ) : view === 'wallet' ? (
        <Wallet {...summary} comparison={comparison} saved={controller.saved} importStatement={importStatement} />
      ) : (
        <>
          {view === 'transactions' && analyticsOrigin ? (
            <AnalyticsReturn
              busy={Boolean(controller.busy)}
              pending={Boolean(controller.pendingAction)}
              back={returnToAnalytics}
            />
          ) : null}
          <MonthlySummary {...summary} view={view} categoryFilter={categoryFilter} openCategory={openCategory} />
        </>
      )}
      <TransactionEditor controller={controller} importer={importer} />
      <Toast toast={toast} duration={toastDuration} onExpire={expireToast} />
    </FinanceShell>
  )
}
