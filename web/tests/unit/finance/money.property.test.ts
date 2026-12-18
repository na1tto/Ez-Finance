// @vitest-environment node
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { amountText, balanceSign, money, parseAmount } from '../../../src/finance/model/money'

const anyCents = fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER })

describe('money (propriedades)', () => {
  it('amountText e parseAmount fazem ida e volta em qualquer total seguro', () => {
    fc.assert(fc.property(anyCents, cents => parseAmount(amountText(cents)) === cents))
  })

  it('amountText sempre termina em vírgula e dois dígitos de centavos', () => {
    fc.assert(
      fc.property(anyCents, cents => {
        const text = amountText(cents)
        expect(text).toMatch(/^\d{1,3}(\.\d{3})*,\d{2}$/)
        expect(text.slice(-2)).toBe(String(cents % 100).padStart(2, '0'))
      }),
    )
  })

  it('money prefixa o sinal só em negativos e mantém o valor absoluto', () => {
    fc.assert(
      fc.property(fc.integer({ min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }), cents => {
        const text = money(cents)
        expect(text.startsWith('-')).toBe(cents < 0)
        expect(text.endsWith(`R$\u00a0${amountText(Math.abs(cents))}`)).toBe(true)
      }),
    )
  })

  it('balanceSign segue o sinal dos centavos', () => {
    fc.assert(
      fc.property(fc.integer(), cents => {
        expect(balanceSign(cents)).toBe(cents > 0 ? 'positive' : cents < 0 ? 'negative' : 'zero')
      }),
    )
  })

  it('aceita ponto ou vírgula com 1 ou 2 casas e rejeita o resto', () => {
    expect(parseAmount('12,5')).toBe(1250)
    expect(parseAmount('12.5')).toBe(1250)
    expect(parseAmount(' 1.234,56 ')).toBe(123456)
    expect(parseAmount('0,01')).toBe(1)
    for (const invalid of ['', ',50', '1,234', '1.234.56', '12,', 'R$ 1', '1 000', '-1']) {
      expect(parseAmount(invalid), invalid).toBeNull()
    }
  })
})
