import { expect, it } from 'vitest'
import { limitReading } from '../../../../src/finance/planning/limitReading'

const december = { month: '2026-12', spentCents: 27890, daysLeft: 6 }
const read = (change: Partial<Parameters<typeof limitReading>[0]>) =>
  limitReading({ ...december, amount: '', ...change }).replace(/\s/g, ' ')

it.each([
  ['350,00', {}, 'Restam R$ 71,10 em dezembro, R$ 11,85 por dia.'],
  ['350,00', { daysLeft: 1 }, 'Restam R$ 71,10 em dezembro.'],
  ['278,95', {}, 'Restam R$ 0,05 em dezembro.'],
  ['278,90', {}, 'Dezembro já usou esse valor inteiro.'],
  ['273,90', {}, 'Dezembro já passou R$ 5,00 desse valor.'],
  ['', {}, 'Em dezembro, R$ 278,90 até aqui.'],
  ['0,00', {}, 'Em dezembro, R$ 278,90 até aqui.'],
  ['1.000.000,00', {}, 'Em dezembro, R$ 278,90 até aqui.'],
  ['', { spentCents: 0 }, 'Nenhum gasto em dezembro até aqui.'],
])('valor "%s" com %o: %s', (amount, change, sentence) => {
  expect(read({ amount, ...change })).toBe(sentence)
})
