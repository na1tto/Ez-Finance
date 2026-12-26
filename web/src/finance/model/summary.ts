import { categories, type Category } from './categories.ts'
import { monthName, today } from './dates.ts'
import { money } from './money.ts'
import type { Item, Monthly } from './transaction.ts'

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
