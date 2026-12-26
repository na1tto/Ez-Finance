import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Category } from '../model/categories'
import { monthLabel, monthName } from '../model/dates'
import { rankCategories } from '../model/summary'
import type { Monthly } from '../model/transaction'
import { heroAction, subtitle } from '../../ui/classes'
import { goTo } from '../../ui/motion'
import { Icon } from '../../ui/Icon'
import { AllExpenses } from './AllExpenses'
import { CategoryBar } from './CategoryBar'

const shown = 5

/** Largura, em %, que cada categoria tinha da última vez que apareceu. */
export type Shares = Map<Category, number>

export function TopExpenses({
  data,
  category,
  select,
  shares,
}: {
  data: Monthly
  category: Category | ''
  select: (category: Category | '') => void
  shares: RefObject<Shares>
}) {
  const [open, setOpen] = useState(false)
  const leaving = useRef(false)
  const ranked = rankCategories(data.items.filter(item => item.kind === 'expense'))
  const top = ranked[0]?.[1] ?? 1
  const share = (cents: number) => (cents / top) * 100

  // A próxima leitura faz as barras crescerem daqui.
  useEffect(() => {
    shares.current = new Map(ranked.map(([id, cents]) => [id, (cents / top) * 100]))
  })

  // O painel devolve o foco ao botão ao fechar; quem escolheu uma categoria segue para o filtro da lista.
  useEffect(() => {
    if (open || !leaving.current) return
    leaving.current = false
    document.getElementById('wallet-category')?.focus({ preventScroll: true })
    showLedger()
  }, [open])

  function choose(next: Category | '') {
    select(next)
    if (next) showLedger()
  }

  function chooseInPanel(next: Category | '') {
    select(next)
    leaving.current = true
    setOpen(false)
  }

  return (
    <section
      className="min-w-0 self-center rounded-lg bg-(--surface-hero-raised) px-4 pt-2 pb-3"
      aria-labelledby="top-expenses-title"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id="top-expenses-title" className={subtitle}>
          Maiores gastos
        </h2>
        {ranked.length > shown ? (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
            className={`-me-2 inline-flex items-center gap-1 whitespace-nowrap pe-3! ${heroAction}`}
          >
            Ver todas as {ranked.length}
            <Icon name="chevron" className="size-4" />
          </button>
        ) : null}
      </div>
      {ranked.length ? (
        <ul role="list">
          {ranked.slice(0, shown).map(([id, cents]) => (
            <CategoryBar
              key={id}
              hero
              category={id}
              cents={cents}
              share={share(cents)}
              from={shares.current.get(id) ?? 0}
              selected={category === id}
              select={choose}
            />
          ))}
        </ul>
      ) : (
        <p className="pb-2 type-body text-(--text-hero-muted)">Nenhum gasto em {monthName(data.month)}.</p>
      )}
      <AllExpenses
        open={open}
        dismiss={() => setOpen(false)}
        month={monthLabel(data.month)}
        ranked={ranked}
        category={category}
        select={chooseInPanel}
      />
    </section>
  )
}

function showLedger() {
  const ledger = document.querySelector<HTMLElement>('.ledger')
  if (ledger) goTo(ledger)
}
