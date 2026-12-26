import { categories, expenseCategories, type ExpenseCategory } from './categories.ts'
import { today } from './dates.ts'
import { amountRange, parseAmount, parseAmountInRange } from './money.ts'
import { rankCategories } from './summary.ts'
import type { Monthly } from './transaction.ts'

export type BudgetLimit = { categoryId: ExpenseCategory; limitCents: number }
export type Budget = { month: string; limits: BudgetLimit[] }
export type BudgetStatus = 'within' | 'near' | 'reached' | 'over'
export type BudgetLine = BudgetLimit & {
  spentCents: number
  remainingCents: number
  status: BudgetStatus
  perDayCents?: number
}
export type BudgetView = {
  phase: 'closed' | 'current' | 'future'
  daysLeft?: number
  total?: { limitCents: number; spentCents: number; remainingCents: number }
  limited: BudgetLine[]
  unlimited: { categoryId: ExpenseCategory; spentCents: number }[]
}

/** Centavos do limite digitado ou, se ele não vale, a mensagem para o campo. */
export function readLimit(text: string): number | string {
  if (!text.trim() || parseAmount(text) === 0) return 'Informe um valor maior que zero.'
  return parseAmountInRange(text) ?? amountRange
}

// Em centavos inteiros: comparar o percentual arredondado mudaria a situação na fronteira dos 80%.
function statusOf(spentCents: number, limitCents: number): BudgetStatus {
  if (spentCents > limitCents) return 'over'
  if (spentCents === limitCents) return 'reached'
  return spentCents * 100 < limitCents * 80 ? 'within' : 'near'
}

// Maior gasto/limite primeiro, por produto cruzado. BigInt porque o produto passa do inteiro seguro.
function byUse(a: BudgetLine, b: BudgetLine) {
  const difference = BigInt(b.spentCents) * BigInt(a.limitCents) - BigInt(a.spentCents) * BigInt(b.limitCents)
  return difference > 0n ? 1 : difference < 0n ? -1 : 0
}

const byName = (a: { categoryId: ExpenseCategory }, b: { categoryId: ExpenseCategory }) =>
  categories[a.categoryId].localeCompare(categories[b.categoryId], 'pt-BR')

// O gasto nunca é guardado: sai sempre dos lançamentos do mês.
export function buildBudget(monthly: Monthly, budget: Budget, now = today()): BudgetView {
  if (monthly.month !== budget.month) throw new Error('Lançamentos e limites de meses diferentes')
  const currentMonth = now.slice(0, 7)
  const phase = budget.month < currentMonth ? 'closed' : budget.month > currentMonth ? 'future' : 'current'
  // Dia 0 do mês seguinte é o último deste. O dia de hoje ainda conta.
  const lastDay = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)), 0)).getUTCDate()
  const daysLeft = phase === 'current' ? lastDay - Number(now.slice(8)) + 1 : undefined
  const spent = new Map(rankCategories(monthly.items.filter(item => item.kind === 'expense')))

  const line = ({ categoryId, limitCents }: BudgetLimit): BudgetLine => {
    const spentCents = spent.get(categoryId) ?? 0
    const remainingCents = limitCents - spentCents
    const reading = statusOf(spentCents, limitCents)
    // No mês encerrado não há mais o que gastar: "perto" já não avisa nada.
    const status = phase === 'closed' && reading === 'near' ? 'within' : reading
    const base = { categoryId, limitCents, spentCents, remainingCents, status }
    if (daysLeft === undefined || (status !== 'within' && status !== 'near')) return base
    const perDayCents = Math.floor(remainingCents / daysLeft)
    return perDayCents > 0 ? { ...base, perDayCents } : base
  }

  const limited = budget.limits
    .map(line)
    .sort((a, b) => (phase === 'future' ? b.limitCents - a.limitCents : byUse(a, b)) || byName(a, b))
  const unlimited = (Object.keys(expenseCategories) as ExpenseCategory[])
    .filter(categoryId => !budget.limits.some(limit => limit.categoryId === categoryId))
    .map(categoryId => ({ categoryId, spentCents: spent.get(categoryId) ?? 0 }))
    .sort((a, b) => b.spentCents - a.spentCents || byName(a, b))

  const sum = (pick: (row: BudgetLine) => number) => limited.reduce((total, row) => total + pick(row), 0)
  return {
    phase,
    ...(daysLeft !== undefined && { daysLeft }),
    ...(limited.length > 0 && {
      total: {
        limitCents: sum(row => row.limitCents),
        spentCents: sum(row => row.spentCents),
        remainingCents: sum(row => row.remainingCents),
      },
    }),
    limited,
    unlimited,
  }
}
