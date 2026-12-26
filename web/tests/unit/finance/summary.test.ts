import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { categories, type Category } from '../../../src/finance/model/categories'
import { compareMonths, cropMonth, rankCategories } from '../../../src/finance/model/summary'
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
    expect(plain(compareMonths(current, previous, '2026-12-21'))).toBe('R$ 700,00 acima de novembro até aqui')
  })

  it('compara um mês encerrado com o anterior inteiro', () => {
    expect(plain(compareMonths(current, previous, '2027-01-02'))).toBe('R$ 10.699,99 acima de novembro')
    expect(plain(compareMonths(monthly([]), monthly([income], '2026-11'), '2027-01-02'))).toBe(
      'R$ 5.000,00 abaixo de novembro',
    )
  })

  it('valor igual não vira variação', () => {
    const before = monthly([on(income, '2026-11-01', 400000)], '2026-11')
    expect(compareMonths(current, before, '2026-12-01')).toBe('Igual a novembro até aqui')
  })

  it('sem lançamentos no período anterior, diz isso em vez de comparar com zero', () => {
    const later = monthly([on(expense, '2026-11-22')], '2026-11')
    expect(compareMonths(current, later, '2026-12-21')).toBe('Sem lançamentos em novembro até aqui')
  })
})

describe('cropMonth', () => {
  const ids = Object.keys(categories) as Category[]
  const entry = fc.record({
    categoryId: fc.constantFrom(...ids),
    amountCents: fc.integer({ min: 1, max: 99_999_999 }),
  })

  // A API filtra por categoria e soma por tipo (api/internal/db/monthly.go); BigInt é a conta exata, sem ponto flutuante.
  it('dá os mesmos itens e totais, em centavos inteiros, que a API daria para a categoria', () => {
    fc.assert(
      fc.property(fc.array(entry, { maxLength: 300 }), fc.constantFrom(...ids), (entries, category) => {
        const items = entries.map((fields, index): Item => {
          const base = fields.categoryId.startsWith('income-') ? income : expense
          return { ...base, ...fields, id: String(index) }
        })
        const cropped = cropMonth(monthly(items), category)
        const kept = items.filter(item => item.categoryId === category)
        const exact = (kind: Item['kind']) =>
          kept.reduce((total, item) => total + (item.kind === kind ? BigInt(item.amountCents) : 0n), 0n)
        expect(cropped.items).toEqual(kept)
        expect(Object.values(cropped.totals).every(Number.isSafeInteger)).toBe(true)
        expect(BigInt(cropped.totals.incomeCents)).toBe(exact('income'))
        expect(BigInt(cropped.totals.expenseCents)).toBe(exact('expense'))
        expect(BigInt(cropped.totals.balanceCents)).toBe(exact('income') - exact('expense'))
      }),
    )
  })

  it('sem categoria devolve o próprio mês da API', () => {
    const month = monthly()
    expect(cropMonth(month, '')).toBe(month)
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
