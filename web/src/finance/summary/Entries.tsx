import { useRef } from 'react'
import { categories } from '../model/categories'
import { monthLabel } from '../model/dates'
import { hero, summaryAction } from '../../ui/classes'
import { CategoryMenu } from './CategoryMenu'
import { CountedTotal } from './CountedTotal'
import { Ledger } from './Ledger'
import { clearCategory, MonthReport, type MonthScreen } from './MonthReport'
import type { Shown } from './useCount'

// Menos folga dos lados: em 320 px a ação cabe na linha do título e filtrar não mexe a lista.
const listAction = `-me-2 px-2! ${summaryAction}`

// Lançamentos: a lista completa do mês. A categoria recorta a lista e os totais do bloco lilás.
export function Entries({ open, locked, ...month }: MonthScreen) {
  const { monthly, importStatement } = month
  // Vive aqui, e não no bloco lilás, para os totais contarem do valor de antes da leitura.
  const shown = useRef<Shown>(new Map())
  return (
    <MonthReport {...month} view="transactions">
      {({ display, scope, notice, openFrom }) => {
        const { category } = display.query
        const { items, totals } = display.data
        const count = items.length === 1 ? '1 lançamento' : `${items.length} lançamentos`
        return (
          <div className="grid gap-4">
            <p role="status" className="sr-only">
              {category ? count : ''}
            </p>
            <section
              ref={scope}
              id="confirmed-scope"
              tabIndex={-1}
              aria-label={`Resumo de ${monthLabel(display.query.month)}${category ? ` · ${categories[category]}` : ''}`}
              className={`entries-hero p-4 tabular-nums lg:px-6 ${hero}`}
            >
              <CategoryMenu category={category} select={monthly.selectCategory} on="hero" />
              <dl className="totals flex min-w-0 flex-wrap gap-x-6 gap-y-2 max-lg:px-1">
                <CountedTotal name="Entraram" cents={totals.incomeCents} shown={shown} />
                <CountedTotal name="Saíram" cents={totals.expenseCents} shown={shown} />
              </dl>
            </section>
            <Ledger
              title={count}
              actions={
                category ? (
                  <button type="button" className={listAction} onClick={() => clearCategory(monthly)}>
                    Limpar
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className={listAction}
                    onClick={openFrom(importStatement)}
                  >
                    Importar extrato
                  </button>
                )
              }
              notice={notice}
              items={items}
              stale={monthly.failed}
              open={open}
              locked={locked}
            />
          </div>
        )
      }}
    </MonthReport>
  )
}
