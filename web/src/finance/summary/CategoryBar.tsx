import { useState, type CSSProperties } from 'react'
import { categories, type Category } from '../model/categories'
import { money } from '../model/money'
import { CategoryIcon, categoryInk } from '../../ui/CategoryIcon'

// Uma categoria em barra, proporcional à maior. A cor é a da categoria; o nome e o valor dizem o resto.
export function CategoryBar({
  category,
  cents,
  share,
  from = 0,
  delay = 0,
  hero = false,
  selected,
  select,
}: {
  category: Category
  cents: number
  /** Largura da barra, em % da maior. */
  share: number
  /** Largura de onde a barra cresce. */
  from?: number
  delay?: number
  /** Sobre o bloco lilás: linha mais baixa, com ícone e trilho brancos. */
  hero?: boolean
  selected: boolean
  select: (category: Category | '') => void
}) {
  // Fica a largura de quando a barra apareceu: mudar no meio faria a animação saltar.
  const [start] = useState(from)
  return (
    <li>
      <button
        type="button"
        data-category={category}
        aria-pressed={selected}
        onClick={() => select(selected ? '' : category)}
        className={`group control-motion -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-sm px-2 text-left hover:bg-current/10 aria-pressed:bg-current/10 ${hero ? 'py-1' : 'py-2'} ${categoryInk(category)}`}
      >
        <CategoryIcon category={category} compact={hero} raised={hero} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap justify-between gap-x-3 type-ui font-semibold text-(--text-strong) group-aria-pressed:font-bold">
            <span className="min-w-0 [overflow-wrap:anywhere]">{categories[category]}</span>{' '}
            <span className="ms-auto whitespace-nowrap tabular-nums">{money(cents)}</span>
          </span>
          <span
            aria-hidden="true"
            className={`mt-1 block h-2 overflow-hidden rounded-full ${hero ? 'bg-(--surface-raised)' : 'bg-current/15'}`}
          >
            <span
              style={{ width: `${share}%`, '--bar-from': `${start}%`, animationDelay: `${delay}ms` } as CSSProperties}
              className="category-bar block h-full min-w-1 rounded-full bg-current"
            />
          </span>
        </span>
      </button>
    </li>
  )
}
