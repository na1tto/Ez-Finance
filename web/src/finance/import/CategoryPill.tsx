import { field } from '../../ui/classes'
import { CategoryIcon, categoryTone } from '../../ui/CategoryIcon'
import { Icon } from '../../ui/Icon'
import { categories, categoriesFor, type Category } from '../model/categories'
import type { PreviewRow } from './importRun'
import { overlay } from './overlay'

// Categoria da linha: um select nativo com cara de pílula, que cresce com o nome escolhido.
export function CategoryPill({
  row,
  disabled,
  change,
}: {
  row: PreviewRow
  disabled: boolean
  change: (category: Category) => void
}) {
  const options = Object.entries(categoriesFor(row.kind))
  return (
    <span
      className={`relative inline-flex min-h-11 max-w-2/3 shrink-0 items-center gap-2 rounded-full p-1 pe-3 type-ui font-semibold outline-offset-3 outline-(--focus) has-focus-visible:outline-3 ${categoryTone(row.categoryId)}`}
    >
      <span aria-hidden="true" className="overflow-hidden rounded-full">
        <CategoryIcon category={row.categoryId} compact raised />
      </span>
      <span aria-hidden="true" className="min-w-0 text-(--text-strong) [overflow-wrap:anywhere]">
        {categories[row.categoryId]}
      </span>
      <Icon name="chevronDown" className="size-4 text-(--text-strong)" />
      <select
        className={`${field} ${overlay}`}
        aria-label={`Categoria de ${row.description}`}
        value={row.categoryId}
        disabled={disabled}
        onChange={event => {
          const chosen = options.find(([id]) => id === event.target.value)
          if (chosen) change(chosen[0] as Category)
        }}
      >
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </span>
  )
}
