import { useEffect, useRef, useState, type Ref } from 'react'
import { categories, type Category } from '../model/categories'
import { monthLabel } from '../model/dates'
import { MonthlyChart } from '../chart/MonthlyChart'
import type { useMonthly } from '../useMonthly'
import { feedback, notice, panel, secondary, summaryAction } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { BalanceCard } from './BalanceCard'
import { CategoryReading } from './CategoryReading'
import { Ledger } from './Ledger'
import { Metric } from './Metric'
import { ScopeFilters } from './ScopeFilters'

export function MonthlySummary({
  monthly,
  open,
  locked,
  view,
  openCards,
  openCategory,
  register,
  report,
  balanceVisual,
}: {
  monthly: ReturnType<typeof useMonthly>
  open: (id: string) => void
  locked: boolean
  view: 'wallet' | 'analytics' | 'transactions'
  openCards: () => void
  openCategory: (category: Category) => void
  register: (trigger: HTMLButtonElement) => void
  report: Ref<HTMLDivElement>
  balanceVisual: Ref<HTMLSpanElement>
}) {
  const { query, display } = monthly
  const data = display?.data
  const wallet = view === 'wallet'
  const category = useRef<HTMLSelectElement>(null)
  const scope = useRef<HTMLDivElement>(null)
  const [balanceHelpOpen, setBalanceHelpOpen] = useState(false)
  const retryButton = useRef<HTMLButtonElement>(null)
  const retryFocus = useRef<{ query: typeof query; listener: AbortController } | null>(null)

  useEffect(
    () => () => {
      retryFocus.current?.listener.abort()
      retryFocus.current = null
    },
    [view],
  )

  useEffect(() => {
    const attempt = retryFocus.current
    if (!attempt) return
    const matches =
      query.month === attempt.query.month &&
      query.category === attempt.query.category &&
      query.revision === attempt.query.revision
    if (matches && monthly.loading && !attempt.listener.signal.aborted) return
    retryFocus.current = null
    const restore = matches && !attempt.listener.signal.aborted
    attempt.listener.abort()
    if (restore) (monthly.failed ? retryButton.current : scope.current)?.focus()
  }, [query, monthly.loading, monthly.failed])

  function retry(trigger: HTMLButtonElement) {
    retryFocus.current?.listener.abort()
    const listener = new AbortController()
    retryFocus.current = { query: { ...query, revision: query.revision + 1 }, listener }
    // A removed button leaves focus on body; moving to another control cancels the handoff.
    document.addEventListener(
      'focusin',
      event => {
        if (event.target !== trigger && event.target !== document.body) listener.abort()
      },
      { signal: listener.signal },
    )
    monthly.reload()
  }
  return (
    <section aria-labelledby="monthly-title" className="min-w-0">
      <ScopeFilters
        query={query}
        wallet={wallet}
        selectMonth={monthly.selectMonth}
        selectCategory={monthly.selectCategory}
        openCards={openCards}
        categoryRef={category}
      />
      {query.outsideWrite && (
        <p
          id="outside-write-notice"
          className="mb-3 rounded-lg border-s-3 border-(--link) bg-(--info-paper) p-3 text-sm text-(--link) [overflow-wrap:anywhere]"
        >
          {query.outsideWrite}
        </p>
      )}
      <div role="status">
        {monthly.loading ? <p className={`state-box mb-3 ${notice}`}>Carregando resumo…</p> : null}
      </div>
      {monthly.loading ? (
        <div aria-hidden="true" className={`grid gap-3 p-5 ${panel}`}>
          <span className="h-3 w-24 rounded-full bg-(--wash)" />
          <span className="h-8 w-32 rounded-lg bg-(--wash)" />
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
      {data && display ? (
        <div ref={report} className="report">
          <div
            ref={scope}
            id="confirmed-scope"
            tabIndex={-1}
            className={`state-box mb-3 flex w-fit max-w-full flex-wrap items-center gap-x-3 border-s-3 px-3 py-1.5 text-sm [overflow-wrap:anywhere] ${
              monthly.failed
                ? 'border-(--error-text) bg-(--error-paper) text-(--error-text)'
                : 'border-(--action) bg-(--hover)'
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
            {!monthly.failed && display.query.category && (
              <button
                type="button"
                className={summaryAction}
                onClick={() => {
                  category.current?.focus()
                  monthly.selectCategory('')
                }}
              >
                Limpar categoria
              </button>
            )}
          </div>
          {view !== 'transactions' ? (
            <div className={wallet ? 'grid min-w-0 gap-4 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]' : 'contents'}>
              <div className={wallet ? `min-w-0 p-3 sm:p-4 ${panel}` : 'min-w-0'}>
                <dl
                  className={
                    wallet
                      ? 'totals grid min-w-0 grid-cols-2 content-start gap-x-3 gap-y-1 tabular-nums sm:gap-x-4'
                      : 'totals grid gap-3 tabular-nums sm:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_repeat(2,minmax(0,1fr))]'
                  }
                >
                  <BalanceCard cents={data.totals.balanceCents} wallet={wallet} visual={balanceVisual} />
                  <Metric name="Receitas" cents={data.totals.incomeCents} wallet={wallet} />
                  <Metric name="Despesas" cents={data.totals.expenseCents} wallet={wallet} />
                </dl>
                <details
                  open={balanceHelpOpen}
                  onToggle={event => setBalanceHelpOpen(event.currentTarget.open)}
                  className="balance-help mt-2 border-t border-(--line) text-sm"
                >
                  <summary
                    className="control-motion flex min-h-11 cursor-pointer items-center justify-between gap-2 py-3 font-bold text-(--action-hover) [&::-webkit-details-marker]:hidden"
                    onClick={event => {
                      const details = event.currentTarget.closest('details')
                      if (details)
                        details.classList.toggle(
                          'user-open',
                          !details.open && matchMedia('(prefers-reduced-motion: no-preference)').matches,
                        )
                    }}
                  >
                    Como o saldo é calculado?
                    <Icon name="chevronDown" className="balance-chevron size-4" />
                  </summary>
                  <p
                    className="pb-3 text-(--body-ink)"
                    onAnimationEnd={event => {
                      if (event.animationName === 'editorial-explanation')
                        event.currentTarget.parentElement?.classList.remove('user-open')
                    }}
                  >
                    O saldo é o total de receitas menos o total de despesas do mês e da categoria exibidos. Ao filtrar,
                    só entram os lançamentos desse recorte.
                  </p>
                </details>
              </div>
              <div
                className={
                  wallet ? 'contents' : 'mt-5 grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'
                }
              >
                <MonthlyChart data={data} wallet={wallet} />
                {!wallet && (
                  <CategoryReading
                    items={data.items}
                    category={display.query.category}
                    openCategory={monthly.failed ? undefined : openCategory}
                  />
                )}
              </div>
            </div>
          ) : null}
          {view !== 'analytics' ? (
            <Ledger
              items={data.items}
              category={display.query.category}
              wallet={wallet}
              failed={monthly.failed}
              open={open}
              locked={locked}
              register={register}
            />
          ) : null}
          {wallet ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-sm">
              <p className="text-(--muted)">Cartões · Em breve</p>
              <button type="button" className={summaryAction} onClick={openCards}>
                Ver cartões
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
