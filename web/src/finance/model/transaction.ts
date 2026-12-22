import { categoriesFor, type Category } from './categories.ts'
import { today } from './dates.ts'
import { amountText, parseAmount } from './money.ts'

export type Draft = { description: string; amount: string; date: string; category: string }
export type Kind = 'income' | 'expense'
export type TransactionDraft = Draft & { kind: Kind }
export type TransactionFields = {
  kind: Kind
  description: string
  amountCents: number
  occurredOn: string
  categoryId: Category
}
export type Item = TransactionFields & { id: string }
export type Monthly = {
  month: string
  items: Item[]
  totals: { incomeCents: number; expenseCents: number; balanceCents: number }
}

const maximumDescription = 500
export const descriptionLimit = `até ${maximumDescription} caracteres`
// Conta pontos de código Unicode, não unidades UTF-16 (por isso sem `.length` nem `maxLength` no input).
export const isDescriptionTooLong = (description: string) => Array.from(description).length > maximumDescription

// A data existe no calendário (rejeita 2023-02-29). Date inválida não tem ISO, daí o getTime().
function sameCalendarDay(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

/** Dia que existe no calendário, até `maximumDate`. Vale na leitura e na gravação. */
export const isRecordedDate = (date: string, maximumDate: string) =>
  /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) && date <= maximumDate && sameCalendarDay(date)

export const emptyTransaction = (): TransactionDraft => ({
  description: '',
  amount: '',
  date: today(),
  category: '',
  kind: 'expense',
})

export function draftFromItem(item: Item): TransactionDraft {
  return {
    kind: item.kind,
    description: item.description,
    date: item.occurredOn,
    category: item.categoryId,
    amount: amountText(item.amountCents),
  }
}

export function normalizeTransaction(
  draft: TransactionDraft,
  maximumDate: string,
): TransactionFields | { field: keyof Draft; message: string } {
  const description = draft.description.trim()
  if (!description) return { field: 'description', message: 'Informe uma descrição.' }
  if (isDescriptionTooLong(description))
    return { field: 'description', message: `Use uma descrição de ${descriptionLimit}.` }
  const amountCents = parseAmount(draft.amount)
  if (amountCents === null || amountCents < 1 || amountCents > 99999999)
    return { field: 'amount', message: 'Informe um valor de R$ 0,01 a R$ 999.999,99.' }
  const date = draft.date
  if (!isRecordedDate(date, maximumDate)) {
    return { field: 'date', message: 'Informe uma data válida, até hoje.' }
  }
  if (!Object.hasOwn(categoriesFor(draft.kind), draft.category)) {
    return {
      field: 'category',
      message: draft.kind === 'expense' ? 'Escolha uma categoria de despesa.' : 'Escolha uma categoria de receita.',
    }
  }
  return { kind: draft.kind, description, amountCents, occurredOn: date, categoryId: draft.category as Category }
}
