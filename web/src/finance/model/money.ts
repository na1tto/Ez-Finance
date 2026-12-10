export function parseAmount(value: string) {
  const grouped = /^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(value.trim())
  const parts = grouped ?? /^(\d+)(?:[,.](\d{1,2}))?$/.exec(value.trim())
  if (!parts) return null
  const [, whole = '', fraction = ''] = parts
  return Number(whole.replaceAll('.', '')) * 100 + Number(fraction.padEnd(2, '0'))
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
