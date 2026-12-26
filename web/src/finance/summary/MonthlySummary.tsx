import { useRef, useState, type Ref, type RefObject } from 'react'
import { categories, type Category } from '../model/categories'
import { monthLabel } from '../model/dates'
import type { Comparison } from '../model/summary'
import { MonthlyChart } from '../chart/MonthlyChart'
import type { useMonthly } from '../useMonthly'
import { useRetryFocus } from '../useRetryFocus'
import { feedback, notice, panel, secondary, summaryAction } from '../../ui/classes'
import { BalanceCard } from './BalanceCard'
import { BalanceHelp } from './BalanceHelp'
import { CategoryReading } from './CategoryReading'
import { Ledger } from './Ledger'
import { Metric } from './Metric'
import { TopExpenses } from './TopExpenses'

export function MonthlySummary({
  monthly,
  open,
  locked,
  view,
  comparison,
  categoryFilter,
  openCategory,
  register,
  report,
  balanceVisual,
}: {
  monthly: ReturnType<typeof useMonthly>
  open: (id: string) => void
  locked: boolean
  view: 'wallet' | 'analytics' | 'transactions'
  comparison: Comparison | null | undefined
  categoryFilter: RefObject<HTMLSelectElement | null>
  openCategory: (category: Category) => void
  register: (trigger: HTMLButtonElement) => void
  report: Ref<HTMLDivElement>
  balanceVisual: Ref<HTMLSpanElement>
}) {
  const { query, display } = monthly
  const data = display?.data
  const wallet = view === 'wallet'
  const scope = useRef<HTMLDivElement>(null)
  const [balanceHelpOpen, setBalanceHelpOpen] = useState(false)
  const retryButton = useRef<HTMLButtonElement>(null)
  const retry = useRetryFocus({ reading: monthly, view, retryButton, scope })
  const filtered = Boolean(display?.query.category)
  // Trocar o recorte desmonta o relatório: o foco vai antes para o filtro, que permanece.
  function filterBy(category: Category | '') {
    categoryFilter.current?.focus()
    monthly.selectCategory(category)
  }
  const ledger = data && view !== 'analytics' && (
    <Ledger
      items={data.items}
      category={display.query.category}
      wallet={wallet}
      failed={monthly.failed}
      open={open}
      locked={locked}
      register={register}
    />
  )
  return (
    <section aria-labelledby="monthly-title" className="min-w-0">
      {query.outsideWrite && (
        <p
          id="outside-write-notice"
          className="mb-3 rounded-lg bg-(--surface-info) p-3 type-ui text-(--text-link) [overflow-wrap:anywhere]"
        >
          {query.outsideWrite}
        </p>
      )}
      <div role="status">
        {monthly.loading ? <p className={`state-box mb-3 ${notice}`}>Carregando resumo…</p> : null}
      </div>
      {monthly.loading ? (
        <div aria-hidden="true" className={`grid gap-3 p-6 ${panel}`}>
          <span className="h-3 w-24 rounded-full bg-(--surface-tint)" />
          <span className="h-8 w-32 rounded-lg bg-(--surface-tint)" />
        </div>
      ) : null}
      {monthly.failed ? (
        <div className={`state-box mb-3 ${feedback}`}>
          <p role="alert">
            {query.afterWrite
              ? `${query.afterWrite.message} Não foi possível atualizar o resumo.`
              : 'Não foi possível carregar o resumo.'}
          </p>
          {query.afterWrite && (
            <p id="refresh-help" className="mt-1">
              Tentar novamente só atualiza o resumo; não é preciso salvar de novo.
            </p>
          )}
          <button
            ref={retryButton}
            type="button"
            aria-describedby={query.afterWrite ? 'refresh-help' : undefined}
            className={`mt-2 text-inherit! ${secondary}`}
            onClick={event => retry(event.currentTarget)}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
      {display && data ? (
        <div ref={report} className="report">
          <div
            ref={scope}
            id="confirmed-scope"
            tabIndex={-1}
            className={`state-box mb-3 flex w-fit max-w-full flex-wrap items-center gap-x-3 border-s-3 px-3 py-2 type-ui [overflow-wrap:anywhere] ${
              monthly.failed
                ? 'border-(--border-danger) bg-(--surface-danger) text-(--text-danger)'
                : `border-(--border-selected) bg-(--surface-selected) ${filtered ? '' : 'not-focus:sr-only'}`
            }`}
          >
            <p>
              {monthly.failed ? 'Exibindo dados anteriores:' : 'Recorte exibido:'}{' '}
              <strong>
                {monthLabel(data.month)} ·{' '}
                {display.query.category ? categories[display.query.category] : 'Todas as categorias'}
              </strong>
              .
            </p>
            {!monthly.failed && filtered && (
              <button type="button" className={summaryAction} onClick={() => filterBy('')}>
                Limpar categoria
              </button>
            )}
          </div>
          {view !== 'transactions' ? (
            <>
              <dl
                className={
                  wallet
                    ? 'totals grid min-w-0 grid-cols-2 gap-3 tabular-nums sm:gap-4 md:grid-cols-[minmax(0,1.35fr)_repeat(2,minmax(0,1fr))]'
                    : 'totals grid gap-3 tabular-nums sm:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_repeat(2,minmax(0,1fr))]'
                }
              >
                <BalanceCard
                  cents={data.totals.balanceCents}
                  wallet={wallet}
                  visual={balanceVisual}
                  comparison={comparison && comparison.balance}
                />
                <Metric
                  name="Receitas"
                  cents={data.totals.incomeCents}
                  wallet={wallet}
                  comparison={comparison && comparison.income}
                />
                <Metric
                  name="Despesas"
                  cents={data.totals.expenseCents}
                  wallet={wallet}
                  comparison={comparison && comparison.expense}
                />
              </dl>
              <BalanceHelp open={balanceHelpOpen} onOpenChange={setBalanceHelpOpen} />
            </>
          ) : null}
          {wallet ? (
            <div className="mt-2 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_18.75rem]">
              {ledger}
              <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-1">
                <TopExpenses
                  items={data.items}
                  category={display.query.category}
                  disabled={monthly.failed}
                  select={filterBy}
                />
                <MonthlyChart data={data} wallet />
              </div>
            </div>
          ) : (
            ledger
          )}
          {view === 'analytics' ? (
            <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <MonthlyChart data={data} wallet={false} />
              <CategoryReading
                items={data.items}
                category={display.query.category}
                openCategory={monthly.failed ? undefined : openCategory}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
