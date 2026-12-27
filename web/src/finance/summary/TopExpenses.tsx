import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Category } from '../model/categories'
import { monthLabel, monthName } from '../model/dates'
import { rankCategories } from '../model/summary'
import type { Monthly } from '../model/transaction'
import { heroAction, panel, secondary, subtitle } from '../../ui/classes'
import { goTo } from '../../ui/motion'
import { Icon } from '../../ui/Icon'
import { AllExpenses } from './AllExpenses'
import { CategoryBar } from './CategoryBar'

const shown = 5

// Na Carteira, dentro do bloco lilás; em Análises, num cartão branco, com o botão embaixo da lista.
const places = {
  hero: {
    title: 'Maiores gastos',
    section: 'self-center rounded-lg bg-(--surface-hero-raised) px-4 pt-2 pb-3',
    empty: 'pb-2 text-(--text-hero-muted)',
    more: `-me-2 inline-flex items-center gap-1 whitespace-nowrap pe-3! ${heroAction}`,
  },
  card: {
    title: 'Para onde foi',
    section: `p-4 lg:px-6 ${panel}`,
    empty: 'text-(--text-muted)',
    more: `mt-2 inline-flex w-full items-center justify-center gap-1 bg-(--surface-tint)! hover:bg-(--surface-hover)! ${secondary}`,
  },
}

/** Largura, em %, que cada categoria tinha da última vez que apareceu. */
export type Shares = Map<Category, number>

export function TopExpenses({
  data,
  category,
  select,
  shares,
  on,
  destination,
}: {
  data: Monthly
  category: Category | ''
  select: (category: Category | '') => void
  shares: RefObject<Shares>
  on: keyof typeof places
  /** O que muda com a categoria, em outro ponto da tela: escolher uma leva até lá. */
  destination: string
}) {
  const [open, setOpen] = useState(false)
  const leaving = useRef(false)
  const ranked = rankCategories(data.items.filter(item => item.kind === 'expense'))
  const top = ranked[0]?.[1] ?? 1
  const place = places[on]
  const share = (cents: number) => (cents / top) * 100

  // A próxima leitura faz as barras crescerem daqui.
  useEffect(() => {
    shares.current = new Map(ranked.map(([id, cents]) => [id, (cents / top) * 100]))
  })

  // O painel devolve o foco ao botão ao fechar; quem escolheu uma categoria segue para o filtro da tela.
  useEffect(() => {
    if (open || !leaving.current) return
    leaving.current = false
    document.getElementById('wallet-category')?.focus({ preventScroll: true })
    show(destination)
  }, [open, destination])

  function choose(next: Category | '') {
    select(next)
    if (next) show(destination)
  }

  function chooseInPanel(next: Category | '') {
    select(next)
    leaving.current = true
    setOpen(false)
  }

  const more =
    ranked.length > shown ? (
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={place.more}>
        Ver todas as {ranked.length}
        <Icon name="chevron" className="size-4" />
      </button>
    ) : null

  return (
    <section className={`min-w-0 ${place.section}`} aria-labelledby="top-expenses-title">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id="top-expenses-title" className={subtitle}>
          {place.title}
        </h2>
        {on === 'hero' ? more : null}
      </div>
      {ranked.length ? (
        <ul role="list">
          {ranked.slice(0, shown).map(([id, cents]) => (
            <CategoryBar
              key={id}
              hero={on === 'hero'}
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
        <p className={`type-body ${place.empty}`}>Nenhum gasto em {monthName(data.month)}.</p>
      )}
      {on === 'card' ? more : null}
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

function show(selector: string) {
  const node = document.querySelector<HTMLElement>(selector)
  if (node) goTo(node)
}
