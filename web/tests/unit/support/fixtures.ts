import type { Item, Monthly } from '../../../src/finance/model/transaction'

export const expense: Item = {
  id: '5b0d6c1e-0c3e-4f4a-9d4e-2f2b1a3c4d5e',
  kind: 'expense',
  description: 'Almoço',
  amountCents: 3590,
  occurredOn: '2026-12-01',
  categoryId: 'expense-food',
}

export const income: Item = {
  id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  kind: 'income',
  description: 'Salário',
  amountCents: 500000,
  occurredOn: '2026-12-05',
  categoryId: 'income-salary',
}

export function monthly(items: Item[] = [expense, income], month = '2026-12'): Monthly {
  const sum = (kind: Item['kind']) =>
    items.filter(item => item.kind === kind).reduce((total, item) => total + item.amountCents, 0)
  const incomeCents = sum('income')
  const expenseCents = sum('expense')
  return { month, items, totals: { incomeCents, expenseCents, balanceCents: incomeCents - expenseCents } }
}

export const access = () => ({ token: 'token-a', signal: new AbortController().signal })
