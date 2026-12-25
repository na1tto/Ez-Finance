import type { Category } from './categories.ts'
import type { OfxStatement, OfxTransaction } from './ofx.ts'
import { descriptionLimit, isDescriptionTooLong, type Kind } from './transaction.ts'
import { importNamespace, uuidV5 } from './uuid.ts'

export type Blocked = 'future' | 'amount' | 'date' | 'description'

export const blockedLabel: Record<Blocked, string> = {
  future: 'Data futura',
  amount: 'Valor inválido',
  date: 'Data inválida',
  description: `Descrição longa demais (${descriptionLimit})`,
}

export type ImportRow = {
  id: string
  kind: Kind
  description: string
  amountCents: number
  occurredOn: string
  blocked?: Blocked
}

const maximumCents = 99_999_999
const emptyDescription = 'Transação sem descrição'
const amountPattern = /^([+-])?(\d+)(?:[.,](\d{1,2}))?$/

// Decimal exato, sem ponto flutuante. Separador de milhar é ambíguo e, por isso, rejeitado.
export function parseOfxAmount(raw: string): number | null {
  const match = amountPattern.exec(raw.trim())
  if (!match) return null
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return match[1] === '-' && cents !== 0 ? -cents : cents
}

export const defaultCategory = (kind: Kind): Category => (kind === 'income' ? 'income-other' : 'expense-other')

function isCalendarDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function blockReason(occurredOn: string, signedCents: number | null, maximumDate: string): Blocked | undefined {
  if (!isCalendarDate(occurredOn)) return 'date'
  if (signedCents === null || signedCents === 0 || Math.abs(signedCents) > maximumCents) return 'amount'
  return occurredOn > maximumDate ? 'future' : undefined
}

const describe = (t: OfxTransaction) => t.memo.trim() || t.name.trim() || emptyDescription

export async function buildImportRows(
  statement: OfxStatement,
  userId: string,
  maximumDate: string,
): Promise<ImportRow[]> {
  const prefix = `ofx:${userId}:${statement.bankId}:${statement.accountId}`
  const seen = new Map<string, number>()
  const rows = await Promise.all(
    statement.transactions.map(async (transaction): Promise<ImportRow> => {
      const signedCents = parseOfxAmount(transaction.amount)
      const description = describe(transaction)
      const occurredOn = transaction.postedOn
      let name = `${prefix}:${transaction.fitId}`
      if (!transaction.fitId) {
        const base = `${prefix}:sem-fitid:${occurredOn}:${signedCents ?? transaction.amount}:${description}`
        const ordinal = seen.get(base) ?? 0
        seen.set(base, ordinal + 1)
        name = `${base}:${ordinal}`
      }
      const blocked =
        blockReason(occurredOn, signedCents, maximumDate) ??
        (isDescriptionTooLong(description) ? ('description' as const) : undefined)
      return {
        id: await uuidV5(importNamespace, name),
        kind: signedCents !== null && signedCents > 0 ? 'income' : 'expense',
        description,
        amountCents: blocked === 'amount' ? 0 : Math.abs(signedCents ?? 0),
        occurredOn,
        ...(blocked ? { blocked } : {}),
      }
    }),
  )
  return rows.sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
}

export function monthsCovered(rows: ImportRow[]): string[] {
  const months = new Set(rows.filter(row => !row.blocked).map(row => row.occurredOn.slice(0, 7)))
  return [...months].sort()
}
