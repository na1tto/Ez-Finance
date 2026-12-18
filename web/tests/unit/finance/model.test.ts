// @vitest-environment node
// Migrado de tests/unit/finance.test.mjs (node:test), com as mesmas asserções.
import { describe, expect, it } from 'vitest'
import { money } from '../../../src/finance/model/money'
import { draftFromItem, normalizeTransaction } from '../../../src/finance/model/transaction'

describe('normalizeTransaction', () => {
  it('normaliza uma despesa em centavos inteiros e preserva o dia civil', () => {
    const draft = { description: '  Almoço  ', amount: '35,90', date: '2024-02-29', category: 'expense-food' }
    expect(normalizeTransaction({ ...draft, kind: 'expense' }, '2024-03-01')).toEqual({
      kind: 'expense',
      description: 'Almoço',
      amountCents: 3590,
      occurredOn: '2024-02-29',
      categoryId: 'expense-food',
    })
  })

  it('rejeita dinheiro inválido, datas impossíveis e categoria de receita', () => {
    const draft = { description: 'Almoço', amount: '35.90', date: '2024-02-29', category: 'expense-food' }
    const field = (patch: Partial<typeof draft>) => {
      const result = normalizeTransaction({ ...draft, ...patch, kind: 'expense' }, '2024-03-01')
      return 'field' in result ? result.field : undefined
    }
    for (const amount of ['0', '-1', '1.00,00', '1.001', '1000000', '1.000.000,00', 'NaN', '1e2']) {
      expect(field({ amount }), amount).toBe('amount')
    }
    for (const date of ['2023-02-29', '0000-01-01', '2024-03-02']) {
      expect(field({ date }), date).toBe('date')
    }
    expect(field({ category: 'income-salary' })).toBe('category')
  })

  it('normaliza a máscara pt-BR e reabre o valor no mesmo formato', () => {
    const draft = {
      kind: 'income' as const,
      description: 'Venda',
      amount: '999.999,99',
      date: '2024-02-29',
      category: 'income-extra',
    }
    const result = normalizeTransaction(draft, '2024-03-01')
    if ('field' in result) throw new Error(result.message)
    expect(result.amountCents).toBe(99999999)
    expect(draftFromItem({ ...result, id: 'fixture' })).toEqual(draft)
  })
})

describe('money', () => {
  it('formata o maior total do contrato mantendo os centavos', () => {
    expect(money(-9007199254740991).replace(/\s/g, ' ')).toBe('-R$ 90.071.992.547.409,91')
  })
})
