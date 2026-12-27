import type { BudgetView } from '../model/budget'
import type { ExpenseCategory } from '../model/categories'

/** O que a tela mostrou por último: a leitura seguinte anima daqui até o valor novo. */
export type ShownBudget = { totalCents: number; share: number; shares: Map<ExpenseCategory, number> }

export const nothingShown: ShownBudget = { totalCents: 0, share: 0, shares: new Map() }

/** Parte usada do limite, de 0 a 100. Passar do limite não passa do anel cheio. */
export const usedShare = ({ spentCents, limitCents }: { spentCents: number; limitCents: number }) =>
  Math.min(100, (spentCents / limitCents) * 100)

/** Valor do topo: no mês futuro ainda não há gasto, e o que se mostra é o que foi planejado. */
export const topCents = (phase: BudgetView['phase'], total: NonNullable<BudgetView['total']>) =>
  phase === 'future' ? total.limitCents : total.remainingCents

export function shownBudget({ phase, total, limited }: BudgetView): ShownBudget {
  if (!total) return nothingShown
  return {
    totalCents: topCents(phase, total),
    share: usedShare(total),
    shares: new Map(limited.map(line => [line.categoryId, usedShare(line)])),
  }
}
