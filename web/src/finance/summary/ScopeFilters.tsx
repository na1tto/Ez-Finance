import { useRef, type Ref } from 'react'
import { expenseCategories, incomeCategories, type Category } from '../model/categories'
import { monthLabel, moveMonth, shortMonthLabel, today } from '../model/dates'
import { field, secondary, summaryAction } from '../../ui/classes'

const monthButton = `${secondary} min-w-11 px-0! type-section!`

// Mês e categoria ficam na linha do título, no mesmo lugar em toda tela que consulta um recorte.
export function ScopeFilters({
  query,
  selectMonth,
  selectCategory,
  categoryRef,
  monthOnly = false,
}: {
  query: { month: string; category: Category | '' }
  selectMonth: (month: string) => void
  selectCategory: (category: Category | '') => void
  categoryRef: Ref<HTMLSelectElement>
  /** Esconde a categoria nas áreas que sempre mostram o mês inteiro. */
  monthOnly?: boolean
}) {
  const current = today().slice(0, 7)
  const next = useRef<HTMLButtonElement>(null)
  // O botão some ao voltar ao mês atual: o foco passa antes para o vizinho.
  function backToCurrent() {
    next.current?.focus()
    selectMonth(current)
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Mês da consulta" className="flex items-center gap-1">
        <button
          type="button"
          className={monthButton}
          aria-label="Mês anterior"
          disabled={query.month === '0001-01'}
          onClick={() => selectMonth(moveMonth(query.month, -1))}
        >
          ‹
        </button>
        <span className="min-w-16 text-center type-ui font-bold sm:min-w-32" aria-live="polite">
          <span className="sm:hidden">{shortMonthLabel(query.month)}</span>
          <span className="max-sm:hidden">{monthLabel(query.month)}</span>
        </span>
        <button
          ref={next}
          type="button"
          className={monthButton}
          aria-label="Próximo mês"
          disabled={query.month === '9999-12'}
          onClick={() => selectMonth(moveMonth(query.month, 1))}
        >
          ›
        </button>
        {query.month !== current ? (
          <button type="button" className={`${summaryAction} px-1!`} onClick={backToCurrent}>
            Mês atual
          </button>
        ) : null}
      </div>
      {monthOnly ? null : (
        <div className="min-w-0 flex-1 basis-36 sm:max-w-52">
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
      )}
    </div>
  )
}
