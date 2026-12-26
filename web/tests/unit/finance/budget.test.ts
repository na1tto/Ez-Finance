import { describe, expect, it } from 'vitest'
import { buildBudget, type Budget, type BudgetLimit } from '../../../src/finance/model/budget'
import type { ExpenseCategory } from '../../../src/finance/model/categories'
import type { Item } from '../../../src/finance/model/transaction'
import { expense, income, monthly } from '../support/fixtures'

const spend = (categoryId: ExpenseCategory, amountCents: number): Item => ({ ...expense, categoryId, amountCents })
const limit = (categoryId: ExpenseCategory, limitCents: number): BudgetLimit => ({ categoryId, limitCents })
const budget = (limits: BudgetLimit[], month = '2026-12'): Budget => ({ month, limits })

const now = '2026-12-22'
const view = (items: Item[], limits: BudgetLimit[], month = '2026-12', today = now) =>
  buildBudget(monthly(items, month), budget(limits, month), today)
const line = (spentCents: number, limitCents = 10000, month = '2026-12') =>
  view([spend('expense-food', spentCents)], [limit('expense-food', limitCents)], month).limited[0]
const order = (rows: { categoryId: ExpenseCategory }[]) => rows.map(row => row.categoryId)

describe('situação da categoria', () => {
  it.each([
    [0, 'within'],
    [7999, 'within'],
    [8000, 'near'],
    [9999, 'near'],
    [10000, 'reached'],
    [10001, 'over'],
  ])('com %i de 10000 centavos é %s', (spent, status) => {
    expect(line(spent)).toMatchObject({ spentCents: spent, remainingCents: 10000 - spent, status })
  })

  it('não arredonda o percentual no maior limite', () => {
    expect(line(79999999, 99999999)?.status).toBe('within')
    expect(line(80000000, 99999999)?.status).toBe('near')
    expect(line(99999998, 99999999)?.status).toBe('near')
    expect(line(99999999, 99999999)?.status).toBe('reached')
  })

  it('no mês encerrado, "perto" vira dentro; atingido e acima continuam', () => {
    expect(line(9999, 10000, '2026-11')?.status).toBe('within')
    expect(line(10000, 10000, '2026-11')?.status).toBe('reached')
    expect(line(10001, 10000, '2026-11')?.status).toBe('over')
  })
})

describe('fase do mês e valor por dia', () => {
  it('no mês atual conta hoje e divide o que resta, para baixo', () => {
    const result = view([spend('expense-food', 1001)], [limit('expense-food', 10000)])
    expect(result).toMatchObject({ phase: 'current', daysLeft: 10 })
    expect(result.limited[0]?.perDayCents).toBe(899)
  })

  it.each([
    ['2026-12', '2026-12-01', 31],
    ['2026-12', '2026-12-30', 2],
    ['2026-12', '2026-12-31', 1],
    ['2028-02', '2028-02-28', 2],
    ['2028-02', '2028-02-29', 1],
    ['2027-02', '2027-02-28', 1],
  ])('em %s, no dia %s, restam %i', (month, today, daysLeft) => {
    expect(view([], [], month, today).daysLeft).toBe(daysLeft)
  })

  it.each([
    ['encerrado', '2026-11', 'closed'],
    ['futuro', '2027-01', 'future'],
  ])('mês %s não tem dias restantes nem valor por dia', (_case, month, phase) => {
    const result = view([], [limit('expense-food', 10000)], month)
    expect(result.phase).toBe(phase)
    expect(result).not.toHaveProperty('daysLeft')
    expect(result.limited[0]).not.toHaveProperty('perDayCents')
  })

  it.each([
    ['o resto dá menos de um centavo por dia', 9991],
    ['o limite foi atingido', 10000],
    ['o limite foi passado', 12000],
  ])('omite o valor por dia quando %s', (_case, spent) => {
    expect(line(spent)).not.toHaveProperty('perDayCents')
  })

  it('mantém o valor por dia perto do limite', () => {
    expect(line(9000)?.perDayCents).toBe(100)
  })
})

describe('total', () => {
  it('desconta o excesso de uma categoria e ignora gasto sem limite e receitas', () => {
    const result = view(
      [spend('expense-food', 13000), spend('expense-transport', 5000), spend('expense-leisure', 700), income],
      [limit('expense-food', 10000), limit('expense-transport', 20000)],
    )
    expect(result.total).toEqual({ limitCents: 30000, spentCents: 18000, remainingCents: 12000 })
  })

  it('fica negativo quando o excesso passa a soma dos limites', () => {
    const result = view([spend('expense-food', 25000)], [limit('expense-food', 10000)])
    expect(result.total).toEqual({ limitCents: 10000, spentCents: 25000, remainingCents: -15000 })
  })

  it('não existe sem limites', () => {
    const result = view([spend('expense-food', 100)], [])
    expect(result.total).toBeUndefined()
    expect(result.limited).toEqual([])
  })

  it('soma os maiores valores sem perder centavos', () => {
    const ids: ExpenseCategory[] = [
      'expense-food',
      'expense-transport',
      'expense-leisure',
      'expense-health',
      'expense-education',
      'expense-other',
    ]
    const result = view(
      ids.map(id => spend(id, 99999999)),
      ids.map(id => limit(id, 99999999)),
    )
    expect(result.total).toEqual({ limitCents: 599999994, spentCents: 599999994, remainingCents: 0 })
  })
})

describe('ordem das linhas', () => {
  const limits = [limit('expense-transport', 1000), limit('expense-leisure', 4000), limit('expense-food', 2000)]

  it('põe a maior proporção primeiro e desempata pelo nome', () => {
    const items = [spend('expense-transport', 500), spend('expense-leisure', 3000), spend('expense-food', 1000)]
    expect(order(view(items, limits).limited)).toEqual(['expense-leisure', 'expense-food', 'expense-transport'])
  })

  it('compara proporções que o ponto flutuante igualaria', () => {
    const many = (categoryId: ExpenseCategory, amountCents: number) => [
      ...Array.from({ length: 200 }, () => spend(categoryId, amountCents)),
      spend(categoryId, 1),
    ]
    const result = view(
      [...many('expense-food', 99999999), ...many('expense-transport', 99999998)],
      [limit('expense-food', 99999999), limit('expense-transport', 99999998)],
    )
    expect(order(result.limited)).toEqual(['expense-transport', 'expense-food'])
  })

  it('no mês futuro, o maior limite primeiro', () => {
    const items = [spend('expense-transport', 900)]
    expect(order(view(items, limits, '2027-01').limited)).toEqual([
      'expense-leisure',
      'expense-food',
      'expense-transport',
    ])
  })

  it('lista toda categoria sem limite, do maior gasto ao zero, com empate pelo nome', () => {
    const result = view(
      [spend('expense-transport', 300), spend('expense-health', 200), spend('expense-health', 100), income],
      [limit('expense-food', 1000)],
    )
    expect(result.unlimited).toEqual([
      { categoryId: 'expense-health', spentCents: 300 },
      { categoryId: 'expense-transport', spentCents: 300 },
      { categoryId: 'expense-education', spentCents: 0 },
      { categoryId: 'expense-leisure', spentCents: 0 },
      { categoryId: 'expense-other', spentCents: 0 },
    ])
  })
})

it('recusa lançamentos e limites de meses diferentes', () => {
  expect(() => buildBudget(monthly([], '2026-11'), budget([]), now)).toThrow('meses diferentes')
})
