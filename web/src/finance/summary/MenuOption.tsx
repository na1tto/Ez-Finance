import { categories, type Category } from '../model/categories'
import { CategoryIcon } from '../../ui/CategoryIcon'
import { Icon } from '../../ui/Icon'

export function MenuOption({
  category,
  selected,
  choose,
}: {
  category: Category | ''
  selected: boolean
  choose: (category: Category | '') => void
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      tabIndex={-1}
      data-category={category}
      onClick={() => choose(category)}
      className="flex min-h-12 w-full items-center gap-3 rounded-sm px-2 py-1 text-left type-body hover:bg-(--surface-tint) focus-visible:-outline-offset-3 aria-checked:font-bold"
    >
      {category ? (
        <CategoryIcon category={category} compact />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-(--surface-disabled)">
          <Icon name="list" className="size-4.5" />
        </span>
      )}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {category ? categories[category] : 'Todas as categorias'}
      </span>
      {selected ? <Icon name="check" className="size-4" /> : null}
    </button>
  )
}
