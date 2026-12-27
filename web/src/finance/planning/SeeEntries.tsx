import { roundButton } from '../../ui/classes'
import { Icon } from '../../ui/Icon'
import { categories, type ExpenseCategory } from '../model/categories'

// Abre a lista de lançamentos da categoria, no mês que está na tela.
export function SeeEntries({
  category,
  open,
}: {
  category: ExpenseCategory
  open: (categoryId: ExpenseCategory) => void
}) {
  return (
    <button
      type="button"
      aria-label={`Ver lançamentos de ${categories[category]}`}
      onClick={() => open(category)}
      className={`${roundButton} text-(--icon-accent) enabled:hover:bg-(--surface-control)`}
    >
      <Icon name="transactions" />
    </button>
  )
}
