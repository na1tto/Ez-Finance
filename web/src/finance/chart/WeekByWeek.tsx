import { Fragment, useEffect, type RefObject } from 'react'
import { categories, incomeCategories, type Category } from '../model/categories'
import { monthName } from '../model/dates'
import { money } from '../model/money'
import { busiestWeek, weeksOf } from '../model/summary'
import type { Kind, Monthly } from '../model/transaction'
import { GrowingBar } from '../summary/GrowingBar'
import { panel, subtitle } from '../../ui/classes'

const flows: Record<Kind, { name: string; ink: string }> = {
  income: { name: 'Entrou', ink: 'bg-(--flow-income)' },
  expense: { name: 'Saiu', ink: 'bg-(--flow-expense)' },
}

// Quanto entrou e saiu em cada faixa de 7 dias, em barras na mesma escala. O valor em texto fica ao lado da barra.
export function WeekByWeek({
  data,
  category,
  shares,
}: {
  /** O mês inteiro; a categoria é recortada aqui. */
  data: Monthly
  category: Category | ''
  /** Largura, em %, que cada barra tinha da última vez que apareceu. */
  shares: RefObject<Map<string, number>>
}) {
  const weeks = weeksOf(data, category)
  const main: Kind = category in incomeCategories ? 'income' : 'expense'
  const kinds: Kind[] = category ? [main] : ['income', 'expense']
  const top = Math.max(1, ...weeks.flatMap(week => kinds.map(kind => week[kind])))
  const busiest = busiestWeek(weeks, main)

  useEffect(() => {
    for (const week of weeks)
      for (const kind of kinds) shares.current.set(`${kind}-${week.first}`, (week[kind] / top) * 100)
  })

  return (
    <section className={`min-w-0 p-4 lg:px-6 ${panel}`} aria-labelledby="weeks-title">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 id="weeks-title" className={subtitle}>
          Semana a semana
        </h2>
        {category ? (
          <p className="type-ui text-(--text-muted) [overflow-wrap:anywhere]">{categories[category]}</p>
        ) : (
          <p aria-hidden="true" className="flex gap-4 type-ui text-(--text-muted)">
            {kinds.map(kind => (
              <span key={kind} className="flex items-center gap-2">
                <span className={`size-3 shrink-0 rounded-full ${flows[kind].ink}`} />
                {flows[kind].name}
              </span>
            ))}
          </p>
        )}
      </div>
      <p className="type-body text-(--text-muted)">
        {busiest
          ? `${busiest.percent}% do que ${main === 'income' ? 'entrou' : 'saiu'} foi ${
              busiest.week.first === busiest.week.last
                ? `no dia ${busiest.week.first}`
                : `entre os dias ${busiest.week.first} e ${busiest.week.last}`
            }.`
          : category
            ? 'Nenhum lançamento para este filtro.'
            : `Nenhum gasto em ${monthName(data.month)}.`}
      </p>
      <ul
        role="list"
        aria-label="Movimentação por faixa de dias"
        className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 tabular-nums"
      >
        {weeks.map(week => (
          <li key={week.first} className="col-span-full grid grid-cols-subgrid items-center py-2 type-ui">
            <span className={`font-semibold whitespace-nowrap ${category ? '' : 'row-span-2'}`}>
              <span className="sr-only">Dias </span>
              {week.first === week.last ? week.first : `${week.first} a ${week.last}`}
            </span>
            {kinds.map(kind => {
              const id = `${kind}-${week.first}`
              const share = (week[kind] / top) * 100
              return (
                <Fragment key={kind}>
                  <span aria-hidden="true" className="col-start-2 h-3 overflow-hidden rounded-full bg-(--surface-tint)">
                    {/* A largura nova é outra barra: a animação de crescer toca de novo, a partir da antiga. */}
                    <GrowingBar key={share} share={share} from={shares.current.get(id)} ink={flows[kind].ink} />
                  </span>
                  <span data-flow={kind} className="text-right whitespace-nowrap">
                    <span className="sr-only">{flows[kind].name} </span>
                    {money(week[kind])}
                  </span>
                </Fragment>
              )
            })}
          </li>
        ))}
      </ul>
    </section>
  )
}
