import { amountText, parseAmount } from '../model/money'

export type AmountInput = {
  /** Valor do campo depois da digitação. */
  raw: string
  /** Posição do cursor em `raw`. */
  caret: number
  /** `InputEvent.inputType`; ausente quando o evento não é de digitação. */
  inputType?: string
  /** `InputEvent.data`: o texto inserido, quando houver. */
  data?: string | null
  /** Valor anterior do rascunho. */
  previous: string
}

// Formata o valor digitado em reais pt-BR e devolve onde o cursor deve ficar (null quando nada muda).
export function formatAmountInput({ raw, caret, inputType, data, previous }: AmountInput) {
  // Apply the same whitespace rule as save before choosing centavos or decimal reais.
  const text = raw.trim()
  const digits = text.replace(/\D/g, '')
  const decimalText =
    /[.,]/.test(text) &&
    (inputType === 'insertFromPaste' ||
      inputType === 'insertFromDrop' ||
      /[.,]/.test(data ?? '') ||
      (previous !== '' && parseAmount(previous) === null))
  let value = raw
  if (decimalText) {
    const cents = parseAmount(text)
    if (cents !== null && Number.isSafeInteger(cents)) value = amountText(cents)
  } else if (/^[\d.,]*$/.test(text)) {
    const significant = digits.replace(/^0+/, '')
    if (!digits || (!significant && previous === '0,00' && inputType?.startsWith('delete'))) value = ''
    else if (significant.length <= 15) value = amountText(Number(significant))
  }
  if (value === raw) return { value, position: null }
  // Restore the caret by digit, not by the separators added by formatting.
  let remaining = raw.slice(caret).replace(/\D/g, '').length
  let position = value.length
  if (remaining > 0) {
    while (position > 0 && remaining > 0) {
      if (/\d/.test(value[--position] ?? '')) remaining--
    }
    if (
      /[.,]/.test(value[position - 1] ?? '') &&
      (inputType === 'deleteContentBackward' || /[.,]/.test(raw[caret] ?? ''))
    )
      position--
  }
  return { value, position }
}
