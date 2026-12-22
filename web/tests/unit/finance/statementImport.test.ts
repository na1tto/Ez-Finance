// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseOfx } from '../../../src/finance/model/ofx'
import {
  blockedLabel,
  buildImportRows,
  defaultCategory,
  monthsCovered,
  parseOfxAmount,
  type ImportRow,
} from '../../../src/finance/model/statementImport'
import { importNamespace, uuidV5 } from '../../../src/finance/model/uuid'
import { ofxFile } from '../support/ofx'

const maximumDate = '2026-12-15'

async function rowsOf(transactions: Parameters<typeof ofxFile>[0]['transactions'], userId = 'user-1') {
  const statement = parseOfx(ofxFile({ format: 'sgml', bankId: '0260', accountId: '123', transactions }))
  if (!statement) throw new Error('OFX de teste inválido')
  return buildImportRows(statement, userId, maximumDate)
}

describe('parseOfxAmount', () => {
  it.each([
    ['-48.90', -4890],
    ['5200', 520000],
    ['10,5', 1050],
    ['0.00', 0],
    ['-0.00', 0],
    ['+7.5', 750],
  ])('lê %s como %i centavos', (raw, cents) => {
    expect(parseOfxAmount(raw)).toBe(cents)
  })

  it.each(['1.000,50', 'abc', '1.234', '', '1.', '--1'])('rejeita %j', raw => {
    expect(parseOfxAmount(raw)).toBeNull()
  })
})

describe('buildImportRows', () => {
  it('mapeia sinal para tipo', async () => {
    const rows = await rowsOf([
      { fitId: 'A', amount: '-48.90', postedOn: '2026-12-01' },
      { fitId: 'B', amount: '5200.00', postedOn: '2026-12-02' },
    ])
    expect(rows.map(r => [r.kind, r.amountCents])).toEqual([
      ['expense', 4890],
      ['income', 520000],
    ])
  })

  it('bloqueia data futura, valor zero/inválido/acima do limite e data inválida', async () => {
    const rows = await rowsOf([
      { fitId: 'A', memo: 'futura', amount: '-1.00', postedOn: '2026-12-16' },
      { fitId: 'B', memo: 'zero', amount: '0.00', postedOn: '2026-12-01' },
      { fitId: 'C', memo: 'alto', amount: '1000000.00', postedOn: '2026-12-01' },
      { fitId: 'D', memo: 'sem data', amount: '-1.00', dtPosted: '' },
      { fitId: 'E', memo: 'texto', amount: 'abc', postedOn: '2026-12-01' },
      { fitId: 'F', memo: 'dia 30 de fevereiro', amount: '-1.00', postedOn: '2026-02-30' },
      { fitId: 'G', memo: 'limite', amount: '999999.99', postedOn: '2026-12-15' },
    ])
    const blocked = Object.fromEntries(rows.map(r => [r.description, r.blocked]))
    expect(blocked).toEqual({
      futura: 'future',
      zero: 'amount',
      alto: 'amount',
      'sem data': 'date',
      texto: 'amount',
      'dia 30 de fevereiro': 'date',
      limite: undefined,
    })
    expect(rows.find(r => r.description === 'zero')?.amountCents).toBe(0)
    expect(rows.find(r => r.description === 'texto')?.amountCents).toBe(0)
  })

  it('descrição usa memo aparado, depois name, depois o texto padrão', async () => {
    const rows = await rowsOf([
      { fitId: 'A', memo: '  Mercado  ', name: 'X', postedOn: '2026-12-01' },
      { fitId: 'B', memo: '   ', name: ' Padaria ', postedOn: '2026-12-02' },
      { fitId: 'C', memo: '', name: '', postedOn: '2026-12-03' },
    ])
    expect(rows.map(r => r.description)).toEqual(['Mercado', 'Padaria', 'Transação sem descrição'])
  })

  it('id estável com FITID', async () => {
    const [row] = await rowsOf([{ fitId: 'F1', postedOn: '2026-12-01' }])
    expect(row?.id).toBe(await uuidV5(importNamespace, 'ofx:user-1:0260:123:F1'))
    const [other] = await rowsOf([{ fitId: 'F1', postedOn: '2026-12-01' }], 'user-2')
    expect(other?.id).not.toBe(row?.id)
  })

  it('id sem FITID usa ordinal', async () => {
    const twins = [
      { fitId: '', amount: '-10.00', memo: 'Café', postedOn: '2026-12-01' },
      { fitId: '', amount: '-10.00', memo: 'Café', postedOn: '2026-12-01' },
    ]
    const first = await rowsOf(twins)
    expect(first[0]?.id).not.toBe(first[1]?.id)
    expect((await rowsOf(twins)).map(r => r.id)).toEqual(first.map(r => r.id))
    expect(first[0]?.id).toBe(await uuidV5(importNamespace, 'ofx:user-1:0260:123:sem-fitid:2026-12-01:-1000:Café:0'))
    expect(first[1]?.id).toBe(await uuidV5(importNamespace, 'ofx:user-1:0260:123:sem-fitid:2026-12-01:-1000:Café:1'))
  })

  it('ordena por data crescente de forma estável', async () => {
    const rows = await rowsOf([
      { fitId: 'A', memo: 'tarde', postedOn: '2026-12-05' },
      { fitId: 'B', memo: 'cedo 1', postedOn: '2026-12-01' },
      { fitId: 'C', memo: 'cedo 2', postedOn: '2026-12-01' },
    ])
    expect(rows.map(r => r.description)).toEqual(['cedo 1', 'cedo 2', 'tarde'])
  })
})

describe('defaultCategory', () => {
  it('usa a categoria "outros" do tipo', () => {
    expect(defaultCategory('expense')).toBe('expense-other')
    expect(defaultCategory('income')).toBe('income-other')
  })
})

describe('blockedLabel', () => {
  it('traz os textos em português', () => {
    expect(blockedLabel).toEqual({
      future: 'Data futura',
      amount: 'Valor inválido',
      date: 'Data inválida',
      description: 'Descrição longa demais (até 500 caracteres)',
    })
  })
})

describe('monthsCovered', () => {
  it('ignora bloqueadas e não repete meses', () => {
    const row = (occurredOn: string, blocked?: ImportRow['blocked']): ImportRow => ({
      id: occurredOn,
      kind: 'expense',
      description: 'x',
      amountCents: 100,
      occurredOn,
      ...(blocked ? { blocked } : {}),
    })
    const rows = [row('2026-12-01'), row('2026-10-20'), row('2026-12-10'), row('2027-01-01', 'future'), row('', 'date')]
    expect(monthsCovered(rows)).toEqual(['2026-10', '2026-12'])
  })
})

describe('descrição longa', () => {
  it('conta pontos de código, não unidades UTF-16', async () => {
    const statement = parseOfx(
      ofxFile({ format: 'sgml', transactions: [{ memo: '😀'.repeat(500) }, { memo: '😀'.repeat(501) }] }),
    )
    if (!statement) throw new Error('OFX esperado')
    const rows = await buildImportRows(statement, 'user-1', maximumDate)
    expect(rows.map(row => row.blocked)).toEqual([undefined, 'description'])
  })
})
