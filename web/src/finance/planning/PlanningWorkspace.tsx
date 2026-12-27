import { useEffect, useRef } from 'react'
import { primary } from '../../ui/classes'
import { ReceiptArt } from '../../ui/ReceiptArt'
import type { ExpenseCategory } from '../model/categories'
import { monthName } from '../model/dates'
import { CloudArt } from '../summary/CloudArt'
import { HeroMessage } from '../summary/HeroMessage'
import { StaleNotice } from '../summary/StaleNotice'
import { WalletLoading } from '../summary/WalletLoading'
import { useRetryFocus } from '../useRetryFocus'
import { BudgetCard } from './BudgetCard'
import { BudgetTotal } from './BudgetTotal'
import { nothingShown, shownBudget, type ShownBudget } from './shownBudget'
import { UnlimitedCategories } from './UnlimitedCategories'
import type { useBudget } from './useBudget'

const onlyReads = 'Tentar de novo só atualiza a tela; não é preciso salvar outra vez.'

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
  const { query, view, month, loading, failed, stale, wrote } = budget
  const retryButton = useRef<HTMLButtonElement>(null)
  const scope = useRef<HTMLElement>(null)
  const retry = useRetryFocus({ reading: budget, view: 'planning', retryButton, scope })
  // Vive aqui porque os blocos saem da tela durante a leitura: o valor e os anéis partem do que havia antes dela.
  const before = useRef<ShownBudget>(nothingShown)
  useEffect(() => {
    if (view) before.current = shownBudget(view)
  }, [view])

  // Dado anterior não serve de base para ação, e só o mês atual aceita mudança de limite.
  const see = stale ? undefined : openCategory
  const inviting = !stale && view?.phase === 'current'
  const edit = inviting ? openLimit : undefined
  const asked = monthName(query.month)
  const failure = wrote ? `${wrote} Não deu para atualizar a tela` : `Não deu para carregar ${asked}`
  return (
    <section aria-labelledby="monthly-title" className="min-w-0">
      <p role="status" className="sr-only">
        {loading ? `Carregando ${asked}…` : ''}
      </p>
      {loading ? <WalletLoading month={asked} /> : null}
      {failed && !view ? (
        <HeroMessage
          alert
          title={failure}
          art={<CloudArt className="w-full" />}
          actions={
            <button
              ref={retryButton}
              id="budget-retry"
              type="button"
              className={`px-6! ${primary}`}
              onClick={event => retry(event.currentTarget)}
            >
              Tentar de novo
            </button>
          }
        >
          <p>{wrote ? onlyReads : 'Seus limites continuam salvos. Confira a internet e tente de novo.'}</p>
        </HeroMessage>
      ) : null}
      {stale && month ? (
        <StaleNotice
          title={!wrote && month === query.month ? 'Não deu para atualizar agora' : failure}
          detail={`${wrote ? `${onlyReads} ` : ''}Esta é a última versão de ${monthName(month)} que chegou.`}
          button={retryButton}
          buttonId="budget-retry"
          retry={retry}
        />
      ) : null}
      {view && month ? (
        <div className={`grid gap-4 ${stale ? '' : 'confirmed-report'}`}>
          {view.total ? (
            <>
              <BudgetTotal view={view} total={view.total} month={month} scope={scope} before={before} />
              <section aria-labelledby="limited-title" className="min-w-0">
                <h2 id="limited-title" className="sr-only">
                  Com limite
                </h2>
                <ul className="grid gap-3 lg:grid-cols-2" role="list">
                  {view.limited.map(line => (
                    <BudgetCard
                      key={line.categoryId}
                      line={line}
                      phase={view.phase}
                      before={before}
                      openLimit={edit}
                      openCategory={view.phase === 'future' ? undefined : see}
                    />
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <HeroMessage
              scope={scope}
              id="budget-summary"
              title={inviting ? 'Quanto você quer gastar por mês?' : `Nenhum limite em ${monthName(month)}`}
              art={<ReceiptArt className="w-full" />}
            >
              <p>
                {inviting
                  ? 'Escolha uma categoria e defina um limite. Aqui você vê quanto ainda resta.'
                  : 'Os limites são definidos no mês atual.'}
              </p>
            </HeroMessage>
          )}
          {view.phase !== 'future' && view.unlimited.length > 0 ? (
            <UnlimitedCategories rows={view.unlimited} openLimit={edit} openCategory={see} />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
