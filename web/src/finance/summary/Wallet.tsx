import { useRef, type Ref } from 'react'
import { summaryAction } from '../../ui/classes'
import { CategoryMenu } from './CategoryMenu'
import { Ledger } from './Ledger'
import { clearCategory, MonthReport, type MonthScreen } from './MonthReport'
import type { Shares } from './TopExpenses'
import { WalletHero } from './WalletHero'

export function Wallet({
  open,
  locked,
  balanceVisual,
  ...month
}: MonthScreen & {
  balanceVisual: Ref<HTMLSpanElement>
}) {
  const { monthly, comparison } = month
  // Vive aqui, e não no bloco lilás, para as barras crescerem do valor de antes da leitura.
  const shares = useRef<Shares>(new Map())
  return (
    <MonthReport {...month} view="wallet">
      {({ display, scope, notice }) => (
        <div className="grid gap-4">
          <WalletHero
            scope={scope}
            visual={balanceVisual}
            data={display.whole}
            comparison={comparison}
            category={display.query.category}
            select={monthly.selectCategory}
            shares={shares}
          />
          <Ledger
            title="Lançamentos"
            actions={
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {display.query.category ? (
                  <button type="button" className={summaryAction} onClick={() => clearCategory(monthly)}>
                    Limpar
                  </button>
                ) : null}
                <CategoryMenu category={display.query.category} select={monthly.selectCategory} />
              </div>
            }
            notice={notice}
            items={display.data.items}
            stale={monthly.failed}
            open={open}
            locked={locked}
          />
        </div>
      )}
    </MonthReport>
  )
}
