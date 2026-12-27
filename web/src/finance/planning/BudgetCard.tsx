import type { RefObject } from 'react'
import { CategoryIcon, categoryInk } from '../../ui/CategoryIcon'
import { panel } from '../../ui/classes'
import type { BudgetLine, BudgetView } from '../model/budget'
import { categories, type ExpenseCategory } from '../model/categories'
import { money } from '../model/money'
import { Amount } from '../summary/Amount'
import { ProgressRing } from './ProgressRing'
import { SeeEntries } from './SeeEntries'
import { usedShare, type ShownBudget } from './shownBudget'

const situations = { within: '', near: 'Perto do limite', reached: 'Limite atingido', over: '' }
const leads = { closed: 'Sobraram', current: 'Restam', future: 'Limite de' }

const layout = 'flex h-full w-full min-w-0 items-center gap-3 rounded-lg p-4 text-left tabular-nums sm:gap-4'

// Uma categoria com limite. No mês atual o cartão inteiro abre o limite dela.
export function BudgetCard({
  line: { categoryId, limitCents, spentCents, remainingCents, status, perDayCents },
  phase,
  before,
  openLimit,
  openCategory,
}: {
  line: BudgetLine
  phase: BudgetView['phase']
  before: RefObject<ShownBudget>
  openLimit?: (categoryId: ExpenseCategory, trigger: HTMLButtonElement) => void
  openCategory?: (categoryId: ExpenseCategory) => void
}) {
  const name = categories[categoryId]
  const future = phase === 'future'
  const over = !future && status === 'over'
  const situation = future ? '' : situations[status]
  const lead = over ? 'Passou' : leads[phase]
  const cents = future ? limitCents : Math.abs(remainingCents)
  const spent = `${money(spentCents)} de ${money(limitCents)}`
  // Deixa livre o canto de "Ver lançamentos", que fica por cima do cartão.
  const clear = openCategory ? 'pe-8' : ''
  const perDayId = `budget-per-day-${categoryId}`
  const content = (
    <>
      <ProgressRing
        share={future ? 0 : usedShare({ spentCents, limitCents })}
        from={before.current.shares.get(categoryId) ?? 0}
        weight={11}
        className={`size-14 sm:size-16.5 ${over ? 'text-(--text-danger)' : categoryInk(categoryId)}`}
      >
        <CategoryIcon category={categoryId} bare />
      </ProgressRing>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className={`flex flex-wrap items-baseline gap-x-3 ${clear}`}>
          <span className="type-body font-semibold">{name}</span>
          {situation ? <strong className="type-micro">{situation}</strong> : null}
        </span>
        <span className={`flex flex-wrap items-baseline gap-x-3 ${clear}`}>
          <span className={over ? 'text-(--text-danger)' : ''}>
            <span className={`type-ui ${over ? '' : 'text-(--text-muted)'}`}>{lead}</span>{' '}
            <strong className="type-section font-bold">
              <Amount cents={cents} />
            </strong>
          </span>
          {perDayCents ? (
            <span id={perDayId} className="type-ui text-(--text-muted)">
              {money(perDayCents)} por dia
            </span>
          ) : null}
        </span>
        {future ? null : <span className="block type-ui text-(--text-muted)">{spent}</span>}
      </span>
    </>
  )
  const reading = [name, situation.toLowerCase(), `${lead.toLowerCase()} ${money(cents)}`, `gasto de ${spent}`]
  return (
    <li id={`budget-line-${categoryId}`} className={`relative min-w-0 ${panel}`}>
      {openLimit ? (
        <button
          type="button"
          id={`limit-${categoryId}`}
          aria-haspopup="dialog"
          aria-label={reading.filter(Boolean).join(', ')}
          aria-describedby={perDayCents ? perDayId : undefined}
          onClick={event => openLimit(categoryId, event.currentTarget)}
          className={`control-motion enabled:hover:bg-(--surface-tint) enabled:active:bg-(--surface-tint) ${layout}`}
        >
          {content}
        </button>
      ) : (
        <div className={layout}>{content}</div>
      )}
      {openCategory ? (
        <span className="absolute end-1 top-1">
          <SeeEntries category={categoryId} open={openCategory} />
        </span>
      ) : null}
    </li>
  )
}
