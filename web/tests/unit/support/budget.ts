import type { Budget } from '../../../src/finance/model/budget'
import type { ExpenseCategory } from '../../../src/finance/model/categories'
import type { Item } from '../../../src/finance/model/transaction'
import { expense } from './fixtures'

/** Faltam 10 dias para o fim do mês, contando hoje. */
export const budgetNow = '2026-12-22T15:00:00Z'

export const limits: Budget['limits'] = [
  { categoryId: 'expense-education', limitCents: 15000 },
  { categoryId: 'expense-food', limitCents: 80000 },
  { categoryId: 'expense-health', limitCents: 25000 },
  { categoryId: 'expense-leisure', limitCents: 20000 },
  { categoryId: 'expense-transport', limitCents: 30000 },
]

/** Um lançamento por categoria, no dia 1º do mês. */
export function spending(month: string, spent: Partial<Record<ExpenseCategory, number>>): Item[] {
  return Object.entries(spent).map(([categoryId, amountCents], index) => ({
    ...expense,
    id: `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`,
    description: `Gasto ${String(index + 1)}`,
    categoryId: categoryId as ExpenseCategory,
    amountCents,
    occurredOn: `${month}-01`,
  }))
}

export const usualSpending = {
  'expense-education': 15000,
  'expense-food': 71240,
  'expense-health': 8990,
  'expense-leisure': 24000,
  'expense-transport': 18600,
  'expense-other': 134500,
}
