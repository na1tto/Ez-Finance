import { categories, type Category } from './categories.ts'
import { daysInMonth, monthName, today } from './dates.ts'
import { money } from './money.ts'
import type { Item, Kind, Monthly } from './transaction.ts'

// Total por categoria, do maior para o menor; empate em ordem alfabética.
export function rankCategories(items: Item[]): [Category, number][] {
  const totals = new Map<Category, number>()
  for (const item of items) totals.set(item.categoryId, (totals.get(item.categoryId) ?? 0) + item.amountCents)
  return [...totals].sort(
    ([a, amountA], [b, amountB]) => amountB - amountA || categories[a].localeCompare(categories[b], 'pt-BR'),
  )
}

/** Só os lançamentos de uma categoria, com os totais refeitos em centavos inteiros; sem categoria, o próprio mês. */
export function cropMonth(month: Monthly, category: Category | ''): Monthly {
  if (!category) return month
  const items = month.items.filter(item => item.categoryId === category)
  return { ...month, items, totals: totalsOf(items) }
}

function totalsOf(items: Item[]): Monthly['totals'] {
  const sum = (kind: Item['kind']) =>
    items.reduce((total, item) => (item.kind === kind ? total + item.amountCents : total), 0)
  const incomeCents = sum('income')
  const expenseCents = sum('expense')
  return { incomeCents, expenseCents, balanceCents: incomeCents - expenseCents }
}

/** O lançamento de maior valor; no empate, o primeiro da lista. */
export function largestItem(items: Item[]): Item | undefined {
  return items.reduce<Item | undefined>(
    (top, item) => (top && top.amountCents >= item.amountCents ? top : item),
    undefined,
  )
}

export type Week = { first: number; last: number } & Record<Kind, number>

/**
 * Entradas e saídas em faixas de 7 dias, só com os lançamentos de `category`. O mês em curso vai até hoje, ou até o
 * último lançamento do mês, se houver um com data adiante: nada do total fica de fora das faixas.
 */
export function weeksOf(month: Monthly, category: Category | '', now = today()): Week[] {
  const dayOf = (item: Item) => Number(item.occurredOn.slice(8))
  const end =
    month.month === now.slice(0, 7)
      ? Math.max(Number(now.slice(8)), ...month.items.map(dayOf))
      : daysInMonth(month.month)
  const weeks = Array.from({ length: Math.ceil(end / 7) }, (_, index) => ({
    first: index * 7 + 1,
    last: Math.min(end, index * 7 + 7),
    income: 0,
    expense: 0,
  }))
  for (const item of cropMonth(month, category).items) {
    const week = weeks[Math.floor((dayOf(item) - 1) / 7)]
    if (week) week[item.kind] += item.amountCents
  }
  return weeks
}

/** A faixa com mais dinheiro e a parte dela no total, em %. Só chega a 100 quando é tudo. */
export function busiestWeek(weeks: Week[], kind: Kind): { week: Week; percent: number } | undefined {
  const total = weeks.reduce((sum, week) => sum + week[kind], 0)
  const [week] = [...weeks].sort((a, b) => b[kind] - a[kind])
  if (!week || total === 0) return undefined
  return { week, percent: week[kind] === total ? 100 : Math.min(99, Math.round((week[kind] / total) * 100)) }
}

// Compara o saldo com o do mês anterior em uma frase pronta. O mês em curso só se compara com os mesmos dias
// do anterior: um mês pela metade contra um inteiro pareceria sempre uma melhora.
export function compareMonths(current: Monthly, previous: Monthly, now = today()): string {
  const day = Number(now.slice(8))
  const running = current.month === now.slice(0, 7)
  const items = running ? previous.items.filter(item => Number(item.occurredOn.slice(8)) <= day) : previous.items
  const period = `${monthName(previous.month)}${running ? ' até aqui' : ''}`
  if (!items.length) return `Sem lançamentos em ${period}`
  const change = current.totals.balanceCents - totalsOf(items).balanceCents
  if (change === 0) return `Igual a ${period}`
  return `${money(Math.abs(change))} ${change > 0 ? 'acima' : 'abaixo'} de ${period}`
}
