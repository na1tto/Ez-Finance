import type { Ref } from 'react'
import { expenseCategories, incomeCategories, type Category } from '../model/categories'
import { monthLabel, moveMonth, today } from '../model/dates'
import { field, label, panel, secondary, summaryAction } from '../../ui/classes'

const monthButton = `${secondary} min-w-11 text-xl leading-none`

export function ScopeFilters({
  query,
  wallet,
  selectMonth,
  selectCategory,
  openCards,
  categoryRef,
}: {
  query: { month: string; category: Category | '' }
  wallet: boolean
  selectMonth: (month: string) => void
  selectCategory: (category: Category | '') => void
  openCards: () => void
  categoryRef: Ref<HTMLSelectElement>
}) {
  return (
    <div
      className={`bg-(--wash)! ${
        wallet
          ? `mb-4 grid items-end gap-x-6 gap-y-2 px-3 pb-3 sm:grid-cols-[minmax(0,19rem)_minmax(0,15rem)] sm:px-4 ${panel}`
          : `mb-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-4 p-4 ${panel}`
      }`}
    >
      <div role="group" aria-labelledby="summary-month-label">
        <div className={wallet ? 'flex items-center justify-between gap-2' : 'contents'}>
          <p id="summary-month-label" className={label}>
            Mês da consulta
          </p>
          {wallet ? (
            <button type="button" className={summaryAction} onClick={() => selectMonth(today().slice(0, 7))}>
              Mês atual
            </button>
          ) : null}
        </div>
        <div
          className={`grid max-w-xs grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 ${wallet ? '' : 'mt-1.5'}`}
        >
          <button
            type="button"
            className={monthButton}
            aria-label="Mês anterior"
            disabled={query.month === '0001-01'}
            onClick={() => selectMonth(moveMonth(query.month, -1))}
          >
            ‹
          </button>
          <span className="text-center text-sm font-bold [overflow-wrap:anywhere]" aria-live="polite">
            {monthLabel(query.month)}
          </span>
          <button
            type="button"
            className={monthButton}
            aria-label="Próximo mês"
            disabled={query.month === '9999-12'}
            onClick={() => selectMonth(moveMonth(query.month, 1))}
          >
            ›
          </button>
        </div>
        {!wallet ? (
          <button type="button" className={summaryAction} onClick={() => selectMonth(today().slice(0, 7))}>
            Mês atual
          </button>
        ) : null}
      </div>
      <div>
        <div className={wallet ? 'flex flex-wrap items-center justify-between gap-x-2' : 'contents'}>
          <label className={label} htmlFor="summary-category">
            Categoria do resumo
          </label>
          {wallet ? (
            <button type="button" className={summaryAction} onClick={openCards}>
              Ver cartões
            </button>
          ) : null}
        </div>
        <select
          ref={categoryRef}
          className={field}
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
    </div>
  )
}
