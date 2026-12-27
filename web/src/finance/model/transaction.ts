import { categoriesFor, type Category } from './categories.ts'
import { today } from './dates.ts'
import { amountText, parseAmountInRange } from './money.ts'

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

export type Invalid = { field: keyof Draft; message: string }

/** Todos os campos inválidos, na ordem da tela. As mensagens cabem ao lado do rótulo em 320 px. */
export function invalidFields(draft: TransactionDraft, maximumDate: string) {
  const found: Invalid[] = []
  const amount = draft.amount.trim()
  if (parseAmountInRange(amount) === null)
    found.push({ field: 'amount', message: amount ? 'De 0,01 a 999.999,99.' : 'Informe um valor.' })
  const description = draft.description.trim()
  if (!description) found.push({ field: 'description', message: 'Informe uma descrição.' })
  else if (isDescriptionTooLong(description)) found.push({ field: 'description', message: `Use ${descriptionLimit}.` })
  if (!Object.hasOwn(categoriesFor(draft.kind), draft.category))
    found.push({ field: 'category', message: 'Escolha uma categoria.' })
  if (!isRecordedDate(draft.date, maximumDate))
    found.push({ field: 'date', message: 'Informe uma data válida, até hoje.' })
  return found
}

/** O lançamento pronto para gravar, ou o primeiro campo inválido. */
export function normalizeTransaction(draft: TransactionDraft, maximumDate: string): TransactionFields | Invalid {
  const [invalid] = invalidFields(draft, maximumDate)
  if (invalid) return invalid
  return {
    kind: draft.kind,
    description: draft.description.trim(),
    amountCents: parseAmountInRange(draft.amount) as number,
    occurredOn: draft.date,
    categoryId: draft.category as Category,
  }
}
