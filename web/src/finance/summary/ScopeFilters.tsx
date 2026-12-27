import { type Ref } from 'react'
import { expenseCategories, incomeCategories, type Category } from '../model/categories'
import { field } from '../../ui/classes'

// Categoria de Análises, numa linha abaixo do título.
export function ScopeFilters({
  query,
  selectCategory,
  categoryRef,
}: {
  query: { month: string; category: Category | '' }
  selectCategory: (category: Category | '') => void
  categoryRef: Ref<HTMLSelectElement>
}) {
  return (
    <div className="min-w-0 sm:max-w-52">
      <label className="sr-only" htmlFor="summary-category">
        Categoria do resumo
      </label>
      <select
        ref={categoryRef}
        className={`${field} mt-0! px-2!`}
        id="summary-category"
        value={query.category}
        onChange={event => selectCategory(event.target.value as Category | '')}
      >
        <option value="">Todas as categorias</option>
        <optgroup label="Despesas">
          {Object.entries(expenseCategories).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </optgroup>
        <optgroup label="Receitas">
          {Object.entries(incomeCategories).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  )
}
