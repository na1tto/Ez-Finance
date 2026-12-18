// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decodeOfx, parseOfx } from '../../../src/finance/model/ofx'
import { encode1252, ofxFile } from '../support/ofx'

const transactions = [
  { fitId: 'A1', dtPosted: '20261202120000[-3:BRT]', amount: '-48.90', memo: 'Padaria Central', name: 'PADARIA' },
  { fitId: 'A2', dtPosted: '20261203', amount: '1500.00', memo: 'Salario', name: 'EMPRESA' },
]
const expected = {
  bankId: '0033',
  accountId: '01002345-6',
  transactions: [
    { fitId: 'A1', postedOn: '2026-12-02', amount: '-48.90', memo: 'Padaria Central', name: 'PADARIA' },
    { fitId: 'A2', postedOn: '2026-12-03', amount: '1500.00', memo: 'Salario', name: 'EMPRESA' },
  ],
}

describe('parseOfx', () => {
  it('lê SGML do Santander/Nubank', () => {
    expect(parseOfx(ofxFile({ format: 'sgml', transactions }))).toEqual(expected)
  })

  it('lê XML (OFX 2.x)', () => {
    expect(parseOfx(ofxFile({ format: 'xml', transactions }))).toEqual(
      parseOfx(ofxFile({ format: 'sgml', transactions })),
    )
  })

  it('ignora BOM, CRLF e indentação', () => {
    const clean = ofxFile({ format: 'sgml', transactions })
    const messy =
      '\uFEFF' +
      clean
        .split('\n')
        .map(line => `   ${line}`)
        .join('\r\n')
    expect(parseOfx(messy)).toEqual(parseOfx(clean))
  })

  it('decodifica entidades XML', () => {
    const text = ofxFile({ format: 'xml', transactions: [{ memo: 'A &amp; B &lt;1&gt;' }] })
    expect(parseOfx(text)?.transactions[0]?.memo).toBe('A & B <1>')
  })

  it('campos ausentes viram vazio', () => {
    const text = ofxFile({ format: 'sgml', transactions: [{ fitId: '', memo: '' }] })
    expect(parseOfx(text)?.transactions[0]).toMatchObject({ fitId: '', memo: '' })
  })

  it('devolve postedOn vazio sem 8 dígitos', () => {
    const text = ofxFile({ format: 'sgml', transactions: [{ dtPosted: '2026' }] })
    expect(parseOfx(text)?.transactions[0]?.postedOn).toBe('')
  })

  it('rejeita o que não é OFX', () => {
    expect(parseOfx('data;valor\n01/12;10')).toBeNull()
  })
})

describe('decodeOfx', () => {
  it('decodifica windows-1252', () => {
    const bytes = encode1252(
      ofxFile({ format: 'sgml', charset: '1252', transactions: [{ memo: 'Padaria Conceição' }] }),
    )
    expect(decodeOfx(bytes)).toContain('Padaria Conceição')
  })

  it('lê UTF-8 com BOM', () => {
    const text = ofxFile({ format: 'sgml', charset: 'UTF-8', transactions: [{ memo: 'Conceição' }] })
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)])
    expect(parseOfx(decodeOfx(bytes))?.transactions[0]?.memo).toBe('Conceição')
  })

  it('usa windows-1252 pela declaração XML', () => {
    const bytes = encode1252(ofxFile({ format: 'xml', charset: '1252', transactions: [{ memo: 'Açaí' }] }))
    expect(decodeOfx(bytes)).toContain('Açaí')
  })
})
