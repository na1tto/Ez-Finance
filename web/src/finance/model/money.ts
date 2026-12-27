export function parseAmount(value: string) {
  const grouped = /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(value.trim())
  const parts = grouped ?? /^(\d+)(?:[,.](\d{1,2}))?$/.exec(value.trim())
  if (!parts) return null
  const [, whole = '', fraction = ''] = parts
  return Number(whole.replaceAll('.', '')) * 100 + Number(fraction.padEnd(2, '0'))
}

// Curta: divide a linha com o rótulo do valor, mesmo em 320 px.
export const amountRange = 'Até 999.999,99.'
/** Centavos do texto, se couberem na faixa que um lançamento ou um limite aceita. */
export function parseAmountInRange(value: string) {
  const cents = parseAmount(value)
  return cents === null || cents < 1 || cents > 99999999 ? null : cents
}

const integer = new Intl.NumberFormat('pt-BR')
export function amountText(cents: number) {
  const fraction = cents % 100
  return `${integer.format((cents - fraction) / 100)},${String(fraction).padStart(2, '0')}`
}

export function balanceSign(cents: number) {
  return cents > 0 ? 'positive' : cents < 0 ? 'negative' : 'zero'
}

export function money(cents: number) {
  return `${cents < 0 ? '-' : ''}R$\u00a0${amountText(Math.abs(cents))}`
}

/** O mesmo texto de `money`, em três partes: moeda, inteiro e centavos. */
export function moneyParts(cents: number): [string, string, string] {
  const text = money(cents)
  const start = text.indexOf('\u00a0') + 1
  const decimal = text.lastIndexOf(',')
  return [text.slice(0, start), text.slice(start, decimal), text.slice(decimal)]
}
