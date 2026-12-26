import { summaryAction } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import type { BudgetLine, BudgetView } from '../model/budget'
import { categories, type ExpenseCategory } from '../model/categories'
import { money } from '../model/money'
import { BudgetBar } from './BudgetBar'

const situations = { within: '', near: 'Perto do limite', reached: 'Limite atingido', over: '' }

// No celular a situação aparece depois da barra e do gasto, mas no DOM continua logo após o nome: ali a ordem
// visual difere da ordem de leitura.
const layout =
  'flex w-full min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 px-2 py-3 text-left tabular-nums [overflow-wrap:anywhere]'

export function BudgetRow({
  line: { categoryId, limitCents, spentCents, remainingCents, status, perDayCents },
  phase,
  openLimit,
  openCategory,
}: {
  line: BudgetLine
  phase: BudgetView['phase']
  openLimit?: (categoryId: ExpenseCategory, trigger: HTMLButtonElement) => void
  openCategory?: (categoryId: ExpenseCategory) => void
}) {
  const name = categories[categoryId]
  if (phase === 'future')
    return (
      <li
        id={`budget-line-${categoryId}`}
        className="flex flex-wrap items-baseline justify-between gap-x-3 px-2 py-3 tabular-nums"
      >
        <span className="font-semibold">{name}</span>
        <span>
          <span className="type-ui text-(--text-body)">Limite de</span> <strong>{money(limitCents)}</strong>
        </span>
      </li>
    )
  const situation = situations[status]
  const lead = phase === 'closed' ? 'Sobraram' : 'Restam'
  const spent = `${money(spentCents)} de ${money(limitCents)}`
  const perDayId = `budget-per-day-${categoryId}`
  const content = (
    <>
      <span className="font-semibold">{name}</span>
      {situation ? (
        <strong className="order-3 ms-auto type-micro sm:order-none sm:ms-0 sm:type-ui">{situation}</strong>
      ) : null}
      <span className="ms-auto text-right">
        {status === 'over' ? (
          <>
            <strong>{money(-remainingCents)}</strong> <strong className="type-ui">acima</strong>
          </>
        ) : (
          <>
            <span className="type-ui text-(--text-body)">{lead}</span> <strong>{money(remainingCents)}</strong>
          </>
        )}
      </span>
      <span className="order-1 basis-full py-1">
        <BudgetBar spentCents={spentCents} limitCents={limitCents} />
      </span>
      <span className="order-2 type-micro text-(--text-muted)">{spent}</span>
      {perDayCents ? (
        <span className="order-4 type-micro text-(--text-muted) max-sm:basis-full">
          <span className="max-sm:hidden">· </span>
          <span id={perDayId}>cerca de {money(perDayCents)} por dia</span>
        </span>
      ) : null}
    </>
  )
  const outcome =
    status === 'over' ? `${money(-remainingCents)} acima` : `${lead.toLowerCase()} ${money(remainingCents)}`
  return (
    <li id={`budget-line-${categoryId}`} className="flex items-center gap-1 sm:gap-2">
      {openLimit ? (
        <button
          type="button"
          id={`limit-${categoryId}`}
          aria-haspopup="dialog"
          aria-label={[name, situation.toLowerCase(), outcome, `gasto de ${spent}`].filter(Boolean).join(', ')}
          aria-describedby={perDayCents ? perDayId : undefined}
          onClick={event => openLimit(categoryId, event.currentTarget)}
          className={`control-motion rounded-xs enabled:hover:bg-(--surface-hover) enabled:active:bg-(--surface-hover) ${layout}`}
        >
          {content}
        </button>
      ) : (
        <div className={layout}>{content}</div>
      )}
      {openCategory ? (
        <button
          type="button"
          onClick={() => openCategory(categoryId)}
          className={`grid shrink-0 place-items-center max-sm:w-11 max-sm:px-0! sm:px-2! ${summaryAction}`}
        >
          <Icon name="transactions" className="size-5 sm:hidden" />
          <span className="max-sm:sr-only">
            Ver lançamentos <span className="sr-only">de {name}</span>
          </span>
        </button>
      ) : null}
    </li>
  )
}
