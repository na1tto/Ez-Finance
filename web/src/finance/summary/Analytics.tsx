import { useRef } from 'react'
import { WeekByWeek } from '../chart/WeekByWeek'
import { AnalyticsHero } from './AnalyticsHero'
import { MonthReport, type MonthScreen } from './MonthReport'
import { TopExpenses, type Shares } from './TopExpenses'
import type { Shown } from './useCount'

// Análises: quanto saiu no mês, para onde foi e em que semanas. A categoria recorta o bloco lilás e as semanas;
// "Para onde foi" continua o do mês inteiro, porque é por ele que se escolhe outra.
export function Analytics({
  openEntries,
  ...month
}: Omit<MonthScreen, 'open' | 'locked'> & {
  openEntries: () => void
}) {
  const { monthly, comparison } = month
  // Vivem aqui para valores e barras partirem do que se via antes da leitura. Ao entrar, o valor principal sai de zero.
  const shown = useRef<Shown>(new Map([['main', 0]]))
  const shares = useRef<Shares>(new Map())
  const weekShares = useRef(new Map<string, number>())
  return (
    <MonthReport {...month} view="analytics">
      {({ display, scope, notice }) => {
        const { category } = display.query
        return (
          <div className="grid gap-4">
            <AnalyticsHero
              scope={scope}
              whole={display.whole}
              data={display.data}
              category={category}
              comparison={comparison}
              shown={shown}
              openEntries={monthly.failed ? undefined : openEntries}
            />
            {notice}
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <TopExpenses
                on="card"
                destination="#confirmed-scope"
                data={display.whole}
                category={category}
                select={monthly.selectCategory}
                shares={shares}
              />
              <WeekByWeek data={display.whole} category={category} shares={weekShares} />
            </div>
          </div>
        )
      }}
    </MonthReport>
  )
}
