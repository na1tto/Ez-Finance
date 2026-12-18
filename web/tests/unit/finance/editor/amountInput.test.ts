// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { formatAmountInput, type AmountInput } from '../../../../src/finance/editor/amountInput'

const type = (raw: string, patch: Partial<AmountInput> = {}) =>
  formatAmountInput({ raw, caret: raw.length, inputType: 'insertText', data: raw.slice(-1), previous: '', ...patch })

describe('formatAmountInput', () => {
  it('trata dígitos digitados como centavos', () => {
    expect(type('1234')).toEqual({ value: '12,34', position: 5 })
    expect(type('5')).toEqual({ value: '0,05', position: 4 })
    expect(type('123456789')).toEqual({ value: '1.234.567,89', position: 12 })
  })

  it('interpreta valor colado com separador decimal como reais', () => {
    expect(type('35,9', { inputType: 'insertFromPaste', data: '35,9' }).value).toBe('35,90')
    expect(type('1.234,5', { inputType: 'insertFromDrop', data: null }).value).toBe('1.234,50')
  })

  it('limpa o campo ao apagar o último centavo', () => {
    expect(type('0,0', { inputType: 'deleteContentBackward', data: null, previous: '0,00' })).toEqual({
      value: '',
      position: 0,
    })
  })

  it('mantém texto que não é valor e devolve position null quando nada muda', () => {
    expect(type('abc')).toEqual({ value: 'abc', position: null })
    expect(type('12,34', { inputType: undefined, data: undefined })).toEqual({ value: '12,34', position: null })
  })

  it('não passa de 15 dígitos significativos', () => {
    expect(type('1234567890123456').value).toBe('1234567890123456')
  })

  it('restaura o cursor pelo número de dígitos à direita, não pelos separadores', () => {
    // "1234|5" → digitando no meio: o cursor fica antes do último dígito.
    expect(type('12345', { caret: 4 })).toEqual({ value: '123,45', position: 5 })
    // Backspace na vírgula de "1,|23": o valor se refaz e o cursor recua para antes do separador.
    expect(type('123', { caret: 1, inputType: 'deleteContentBackward', data: null, previous: '1,23' })).toEqual({
      value: '1,23',
      position: 1,
    })
    // Sem apagar, o mesmo cursor fica depois do separador.
    expect(type('123', { caret: 1, inputType: 'insertText', data: '3', previous: '1,2' })).toEqual({
      value: '1,23',
      position: 2,
    })
  })
})
