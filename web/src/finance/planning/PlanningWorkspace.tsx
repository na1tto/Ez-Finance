import { useRef } from 'react'
import { feedback, notice, panel, secondary, subtitle } from '../../ui/classes'
import type { ExpenseCategory } from '../model/categories'
import { monthLabel } from '../model/dates'
import { useRetryFocus } from '../useRetryFocus'
import { BudgetRow } from './BudgetRow'
import { BudgetTotal } from './BudgetTotal'
import { UnlimitedCategories } from './UnlimitedCategories'
import type { useBudget } from './useBudget'

export function PlanningWorkspace({
  budget,
  openCategory,
  openLimit,
}: {
  budget: ReturnType<typeof useBudget>
  openCategory: (categoryId: ExpenseCategory) => void
  /** Abre o limite da categoria. Sem ele, a tela é só leitura. */
  openLimit?: (categoryId: ExpenseCategory, trigger: HTMLButtonElement) => void
}) {
  const { view, month, loading, failed, stale } = budget
  const retryButton = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const retry = useRetryFocus({ reading: budget, view: 'planning', retryButton, scope: title })
  // Dado anterior não serve de base para ação, e só o mês atual aceita mudança de limite.
  const see = stale ? undefined : openCategory
  const edit = stale || view?.phase !== 'current' ? undefined : openLimit
  const unlimited = view && view.phase !== 'future' && view.unlimited.length > 0 && (
    <UnlimitedCategories
      title={view.total ? 'Sem limite' : 'Categorias por gasto'}
      rows={view.unlimited}
      openLimit={edit}
      openCategory={see}
    />
  )
  return (
    <section aria-labelledby="monthly-title" className="min-w-0">
      <div role="status">{loading ? <p className={`state-box mb-3 ${notice}`}>Carregando orçamento…</p> : null}</div>
      {loading ? (
        <div aria-hidden="true" className={`grid gap-3 p-6 ${panel}`}>
          <span className="h-8 w-32 rounded-lg bg-(--surface-tint)" />
          <span className="h-3 w-24 rounded-full bg-(--surface-tint)" />
        </div>
      ) : null}
      {failed ? (
        <div className={`state-box mb-3 ${feedback}`}>
          <p role="alert">Não foi possível carregar o orçamento.</p>
          <button
            ref={retryButton}
            id="budget-retry"
            type="button"
            className={`mt-2 text-inherit! ${secondary}`}
            onClick={event => retry(event.currentTarget)}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
      {stale && month ? (
        <p className="state-box mb-3 w-fit max-w-full border-s-3 border-(--border-danger) bg-(--surface-danger) px-3 py-2 type-ui text-(--text-danger)">
          Exibindo dados anteriores: <strong>{monthLabel(month)}</strong>.
        </p>
      ) : null}
      {view ? (
        <div className={`grid gap-4 ${stale ? '' : 'confirmed-report'}`}>
          {view.total ? (
            <>
              <BudgetTotal view={view} total={view.total} titleRef={title} />
              <div className={`grid items-start gap-4 ${unlimited ? 'xl:grid-cols-[minmax(0,1fr)_18.75rem]' : ''}`}>
                <section className={`min-w-0 px-2 py-4 ${panel}`} aria-labelledby="limited-title">
                  <h2 id="limited-title" tabIndex={-1} className={`mx-2 w-fit ${subtitle}`}>
                    Com limite
                  </h2>
                  <ul className="mt-2 divide-y divide-(--border-subtle)" role="list">
                    {view.limited.map(line => (
                      <BudgetRow
                        key={line.categoryId}
                        line={line}
                        phase={view.phase}
                        openLimit={edit}
                        openCategory={see}
                      />
                    ))}
                  </ul>
                </section>
                {unlimited}
              </div>
            </>
          ) : (
            <>
              <div className="rounded-lg bg-(--surface-tint) p-4 sm:p-6">
                <h2 ref={title} id="budget-title" tabIndex={-1} className={`w-fit ${subtitle}`}>
                  {view.phase === 'current'
                    ? 'Defina um limite para saber quanto ainda pode gastar.'
                    : 'Nenhum limite neste mês'}
                </h2>
              </div>
              {unlimited}
            </>
          )}
        </div>
      ) : null}
    </section>
  )
}
