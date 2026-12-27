import { monthName, monthNameCapital } from '../model/dates'
import { money, parseAmountInRange } from '../model/money'

/** O que o valor digitado significa para o mês, só com o gasto que a tela já tem. */
export function limitReading({
  month,
  spentCents,
  daysLeft,
  amount,
}: {
  month: string
  spentCents: number
  daysLeft: number
  /** Texto do campo. */
  amount: string
}) {
  const name = monthName(month)
  const limitCents = parseAmountInRange(amount)
  if (limitCents === null)
    return spentCents ? `Em ${name}, ${money(spentCents)} até aqui.` : `Nenhum gasto em ${name} até aqui.`
  const remaining = limitCents - spentCents
  if (remaining < 0) return `${monthNameCapital(month)} já passou ${money(-remaining)} desse valor.`
  if (remaining === 0) return `${monthNameCapital(month)} já usou esse valor inteiro.`
  // No último dia, "por dia" só repetiria o que resta.
  const perDay = daysLeft > 1 ? Math.floor(remaining / daysLeft) : 0
  return `Restam ${money(remaining)} em ${name}${perDay ? `, ${money(perDay)} por dia` : ''}.`
}
