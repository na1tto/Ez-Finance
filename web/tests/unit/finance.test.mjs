import assert from 'node:assert/strict'
import { test } from 'node:test'

const transactionModule = import.meta.resolve('../../src/finance/model/transaction.ts')
const moneyModule = import.meta.resolve('../../src/finance/model/money.ts')

test('normaliza uma despesa em centavos inteiros e preserva o dia civil', async () => {
  const { normalizeTransaction } = await import(transactionModule)
  const draft = { description: '  Almoço  ', amount: '35,90', date: '2024-02-29', category: 'expense-food' }
  const result = normalizeTransaction({ ...draft, kind: 'expense' }, '2024-03-01')
  assert.deepEqual(result, {
    kind: 'expense',
    description: 'Almoço',
    amountCents: 3590,
    occurredOn: '2024-02-29',
    categoryId: 'expense-food',
  })
})

test('rejeita dinheiro inválido, datas impossíveis e categoria de receita', async () => {
  const { normalizeTransaction } = await import(transactionModule)
  const draft = { description: 'Almoço', amount: '35.90', date: '2024-02-29', category: 'expense-food' }
  for (const amount of ['0', '-1', '1.00,00', '1.001', '1000000', '1.000.000,00', 'NaN', '1e2']) {
    assert.equal(normalizeTransaction({ ...draft, amount, kind: 'expense' }, '2024-03-01').field, 'amount')
  }
  for (const date of ['2023-02-29', '0000-01-01', '2024-03-02']) {
    assert.equal(normalizeTransaction({ ...draft, date, kind: 'expense' }, '2024-03-01').field, 'date')
  }
  assert.equal(
    normalizeTransaction({ ...draft, category: 'income-salary', kind: 'expense' }, '2024-03-01').field,
    'category',
  )
})

test('formata o maior total do contrato mantendo os centavos', async () => {
  const { money } = await import(moneyModule)
  assert.equal(money(-9007199254740991).replace(/\s/g, ' '), '-R$ 90.071.992.547.409,91')
})

test('normaliza a máscara pt-BR e reabre o valor no mesmo formato', async () => {
  const { draftFromItem, normalizeTransaction } = await import(transactionModule)
  const draft = {
    kind: 'income',
    description: 'Venda',
    amount: '999.999,99',
    date: '2024-02-29',
    category: 'income-extra',
  }
  const result = normalizeTransaction(draft, '2024-03-01')
  assert.equal(result.amountCents, 99999999)
  assert.deepEqual(draftFromItem({ ...result, id: 'fixture' }), draft)
})
