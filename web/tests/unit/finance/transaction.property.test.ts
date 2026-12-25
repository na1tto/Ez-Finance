// @vitest-environment node
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { categoriesFor } from '../../../src/finance/model/categories'
import { amountText } from '../../../src/finance/model/money'
import { draftFromItem, normalizeTransaction, type Kind } from '../../../src/finance/model/transaction'

const maximumDate = '2026-12-10'
const kind = fc.constantFrom<Kind>('expense', 'income')
const validCents = fc.integer({ min: 1, max: 99999999 })
// Dias civis de 0001-01-01 até o limite, sempre existentes no calendário.
const civilDay = fc
  .date({ min: new Date('0001-01-01T00:00:00Z'), max: new Date(`${maximumDate}T00:00:00Z`), noInvalidDate: true })
  .map(date => date.toISOString().slice(0, 10))
const description = fc.string({ minLength: 1, maxLength: 80 }).filter(text => text.trim() !== '')
const draftFor = (k: Kind) =>
  fc.record({
    kind: fc.constant(k),
    description,
    amount: validCents.map(amountText),
    date: civilDay,
    category: fc.constantFrom(...Object.keys(categoriesFor(k))),
  })
const validDraft = kind.chain(draftFor)

describe('normalizeTransaction (propriedades)', () => {
  it('aceita todo rascunho válido e reabre o mesmo rascunho com a descrição aparada', () => {
    fc.assert(
      fc.property(validDraft, draft => {
        const result = normalizeTransaction(draft, maximumDate)
        if ('field' in result) throw new Error(`${result.field}: ${result.message}`)
        expect(result.description).toBe(draft.description.trim())
        expect(draftFromItem({ ...result, id: 'fixture' })).toEqual({ ...draft, description: draft.description.trim() })
      }),
    )
  })

  it('limita o valor a R$ 0,01 até R$ 999.999,99', () => {
    const outside = fc.oneof(fc.constant(0), fc.integer({ min: 100000000, max: Number.MAX_SAFE_INTEGER }))
    fc.assert(
      fc.property(validDraft, outside, (draft, cents) => {
        const result = normalizeTransaction({ ...draft, amount: amountText(cents) }, maximumDate)
        expect('field' in result && result.field).toBe('amount')
      }),
    )
    const edges = [1, 99999999].map(cents =>
      normalizeTransaction(
        { kind: 'expense', description: 'x', amount: amountText(cents), date: maximumDate, category: 'expense-food' },
        maximumDate,
      ),
    )
    expect(edges.map(result => ('amountCents' in result ? result.amountCents : result.field))).toEqual([1, 99999999])
  })

  it('rejeita datas depois do limite', () => {
    const future = fc
      .date({ min: new Date('2026-12-11T00:00:00Z'), max: new Date('9999-12-31T00:00:00Z'), noInvalidDate: true })
      .map(date => date.toISOString().slice(0, 10))
    fc.assert(
      fc.property(validDraft, future, (draft, date) => {
        const result = normalizeTransaction({ ...draft, date }, maximumDate)
        expect('field' in result && result.field).toBe('date')
      }),
    )
  })

  it('rejeita categoria do outro tipo', () => {
    fc.assert(
      fc.property(kind, kind.chain(draftFor), (other, draft) => {
        fc.pre(other !== draft.kind)
        const result = normalizeTransaction({ ...draft, kind: other }, maximumDate)
        expect('field' in result && result.field).toBe('category')
      }),
    )
  })

  it('rejeita descrição só com espaços', () => {
    fc.assert(
      fc.property(validDraft, fc.stringMatching(/^\s*$/), (draft, blank) => {
        const result = normalizeTransaction({ ...draft, description: blank }, maximumDate)
        expect('field' in result && result.field).toBe('description')
      }),
    )
  })
})

describe('limite da descrição', () => {
  const draft = (description: string) => ({
    kind: 'expense' as const,
    description,
    amount: '1,00',
    date: '2026-12-01',
    category: 'expense-other',
  })
  const tooLong = { field: 'description', message: 'Use uma descrição de até 500 caracteres.' }

  // O emoji ocupa duas unidades UTF-16 e um ponto de código.
  it.each(['a', '😀'])('aceita 500 pontos de código de %s, depois do trim', char => {
    expect(normalizeTransaction(draft(`  ${char.repeat(500)}  `), '2026-12-31')).toMatchObject({
      description: char.repeat(500),
    })
  })

  it.each(['a', '😀'])('recusa 501 pontos de código de %s', char => {
    expect(normalizeTransaction(draft(char.repeat(501)), '2026-12-31')).toEqual(tooLong)
  })
})
