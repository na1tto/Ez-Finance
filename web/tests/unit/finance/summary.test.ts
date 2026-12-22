import { describe, expect, it } from 'vitest'
import { compareMonths, rankCategories } from '../../../src/finance/model/summary'
import type { Item } from '../../../src/finance/model/transaction'
import { expense, income, monthly } from '../support/fixtures'

const plain = (text: string) => text.replace(/\s/g, ' ')
const on = (item: Item, occurredOn: string, amountCents = item.amountCents): Item => ({
  ...item,
  occurredOn,
  amountCents,
})

describe('compareMonths', () => {
  const current = monthly([on(income, '2026-12-05', 600000), on(expense, '2026-12-08', 200000)])
  const previous = monthly(
    [on(income, '2026-11-05', 560000), on(expense, '2026-11-21', 230000), on(expense, '2026-11-22', 999999)],
    '2026-11',
  )

  it('compara o mês em curso só com os mesmos dias do anterior', () => {
    const { balance, income, expense } = compareMonths(current, previous, '2026-12-21')
    expect(plain(balance)).toBe('R$ 700,00 a mais que de 1 a 21 de novembro')
    expect(plain(income)).toBe('R$ 400,00 a mais que de 1 a 21 de novembro')
    expect(plain(expense)).toBe('R$ 300,00 a menos que de 1 a 21 de novembro')
  })

  it('compara um mês encerrado com o anterior inteiro', () => {
    expect(plain(compareMonths(current, previous, '2027-01-02').expense)).toBe('R$ 10.299,99 a menos que em novembro')
  })

  it('no primeiro dia nomeia só esse dia; valor igual não vira variação', () => {
    const before = monthly([on(income, '2026-11-01', 600000)], '2026-11')
    expect(compareMonths(current, before, '2026-12-01').income).toBe('O mesmo que em 1º de novembro')
  })

  it('sem lançamentos no período anterior, diz isso em vez de comparar com zero', () => {
    const later = monthly([on(expense, '2026-11-22')], '2026-11')
    expect(compareMonths(current, later, '2026-12-21').balance).toBe('Sem lançamentos de 1 a 21 de novembro')
  })
})

it('rankCategories soma por categoria e desempata em ordem alfabética', () => {
  const other = (categoryId: Item['categoryId'], amountCents: number): Item => ({ ...expense, categoryId, amountCents })
  expect(
    rankCategories([
      other('expense-transport', 500),
      other('expense-food', 200),
      other('expense-leisure', 900),
      other('expense-food', 300),
    ]),
  ).toEqual([
    ['expense-leisure', 900],
    ['expense-food', 500],
    ['expense-transport', 500],
  ])
})
