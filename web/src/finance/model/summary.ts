import { categories, type Category } from './categories.ts'
import { monthLabel, today } from './dates.ts'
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

export type Comparison = Record<'balance' | 'income' | 'expense', string>

// Compara com o mês anterior em frases prontas. O mês em curso só se compara com os mesmos dias do
// anterior: um mês pela metade contra um inteiro pareceria sempre uma melhora.
export function compareMonths(current: Monthly, previous: Monthly, now = today()): Comparison {
  const day = Number(now.slice(8))
  const running = current.month === now.slice(0, 7)
  const items = running ? previous.items.filter(item => Number(item.occurredOn.slice(8)) <= day) : previous.items
  const month = monthLabel(previous.month).split(' ')[0] ?? ''
  const period = !running ? `em ${month}` : day === 1 ? `em 1º de ${month}` : `de 1 a ${day} de ${month}`
  if (!items.length) {
    const none = `Sem lançamentos ${period}`
    return { balance: none, income: none, expense: none }
  }
  const sum = (kind: Item['kind']) =>
    items.reduce((total, item) => (item.kind === kind ? total + item.amountCents : total), 0)
  const income = sum('income')
  const expense = sum('expense')
  const phrase = (now: number, before: number) =>
    now === before
      ? `O mesmo que ${period}`
      : `${money(Math.abs(now - before))} a ${now > before ? 'mais' : 'menos'} que ${period}`
  return {
    balance: phrase(current.totals.balanceCents, income - expense),
    income: phrase(current.totals.incomeCents, income),
    expense: phrase(current.totals.expenseCents, expense),
  }
}
