import { useCallback, useRef, useState } from 'react'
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
import { Analytics } from './summary/Analytics'
import { CategoryMenu } from './summary/CategoryMenu'
import { Entries } from './summary/Entries'
import { Wallet } from './summary/Wallet'
import { SettingsPanel } from './settings/SettingsPanel'
import { useComparison } from './useComparison'
import { useMonthly } from './useMonthly'
import type { Category, ExpenseCategory } from './model/categories'
import { useBalanceCount } from './useBalanceCount'
import { useDestination } from './useDestination'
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
    // Em Lançamentos, só o mês vazio fala do anterior.
    enabled:
      view === 'wallet' ||
      view === 'analytics' ||
      (view === 'transactions' && monthly.display?.whole.items.length === 0),
    token,
    lifetime,
    expire,
  })
  const budget = useBudget({ month: monthly.query.month, enabled: view === 'planning', token, lifetime, expire })
  const limitEditor = useLimitEditor({ budget, view, token, lifetime, expire, onSaved: notify })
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
      if (view === 'planning') budget.reload(message)
    },
  })
  const [analyticsOrigin, setAnalyticsOrigin] = useState<{ month: string; category: Category | '' } | null>(null)
  const setDestination = useDestination(monthly.loading)

  const balanceVisual = useRef<HTMLSpanElement>(null)

  const countedResult = useBalanceCount({
    display: monthly.display,
    failed: monthly.failed,
    view,
    visualRef: balanceVisual,
  })
  const report = useReportMotion({ monthly, view, showEditor, saved: controller.saved, countedResult })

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

  // O mês e a categoria são os mesmos nas duas telas; a volta desfaz o que mudar em Lançamentos.
  function openEntries() {
    setAnalyticsOrigin({ month: monthly.query.month, category: monthly.query.category })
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
        monthly.selectScope(analyticsOrigin)
        setDestination('analytics-entries')
        setAnalyticsOrigin(null)
        showView('analytics')
      },
    })
  }

  const exit = () => controller.choose({ action: 'exit' })
  const picker = <MonthPicker month={monthly.query.month} selectMonth={monthly.selectMonth} />
  const month =
    view === 'settings' ? undefined : view === 'analytics' ? (
      // No celular, cada pílula é uma peça do cabeçalho: a de categoria fica na linha do título.
      <div className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-2">
        <CategoryMenu category={monthly.query.category} select={monthly.selectCategory} on="header" />
        {picker}
      </div>
    ) : (
      picker
    )

  const entries = {
    monthly,
    open: (id: string) => controller.choose({ action: 'open', id }),
    locked: Boolean(controller.busy),
    comparison,
    saved: controller.saved,
    register,
    importStatement,
    report,
  }

  return (
    <FinanceShell
      view={view}
      select={select}
      onRegister={register}
      back={
        view === 'transactions' && analyticsOrigin ? (
          <AnalyticsReturn
            busy={Boolean(controller.busy)}
            pending={Boolean(controller.pendingAction)}
            back={returnToAnalytics}
          />
        ) : null
      }
      month={month}
    >
      {view === 'planning' ? (
        <>
          <PlanningWorkspace budget={budget} openCategory={openPlannedCategory} openLimit={limitEditor.open} />
          {limitEditor.target ? <LimitDialog editor={limitEditor} target={limitEditor.target} /> : null}
        </>
      ) : view === 'settings' ? (
        <SettingsPanel email={email} busy={Boolean(controller.busy)} signOut={exit} />
      ) : view === 'wallet' ? (
        <Wallet {...entries} balanceVisual={balanceVisual} />
      ) : view === 'transactions' ? (
        <Entries {...entries} />
      ) : (
        <Analytics {...entries} openEntries={openEntries} />
      )}
      <TransactionEditor controller={controller} importer={importer} />
      <Toast toast={toast} duration={toastDuration} onExpire={expireToast} />
    </FinanceShell>
  )
}
