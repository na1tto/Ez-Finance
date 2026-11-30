export const expenseCategories = {
  'expense-food': 'Alimentação', 'expense-transport': 'Transporte', 'expense-leisure': 'Lazer',
  'expense-health': 'Saúde', 'expense-education': 'Educação', 'expense-other': 'Outros',
}
export const incomeCategories = {
  'income-salary': 'Salário', 'income-extra': 'Trabalho extra', 'income-yield': 'Rendimentos', 'income-other': 'Outras receitas',
}
export const categories = { ...expenseCategories, ...incomeCategories }
type ExpenseCategory = keyof typeof expenseCategories
export type Category = keyof typeof categories
export type Draft = { description: string; amount: string; date: string; category: string }
export type ExpenseInput = { id: string; description: string; amountCents: number; occurredOn: string; categoryId: ExpenseCategory }
export type Kind = 'income' | 'expense'
export type TransactionDraft = Draft & { kind: Kind }
export type TransactionFields = Omit<ExpenseInput, 'id' | 'categoryId'> & { kind: Kind; categoryId: Category }
export type Item = TransactionFields & { id: string }
export type Monthly = { month: string; items: Item[]; totals: { incomeCents: number; expenseCents: number; balanceCents: number } }

const civilClock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
export const today = () => civilClock.format(new Date())
export const emptyDraft = (): Draft => ({ description: '', amount: '', date: today(), category: '' })

export function normalizeExpense(draft: Draft, maximumDate: string): Omit<ExpenseInput, 'id'> | { field: keyof Draft; message: string } {
  const result = normalizeTransaction({ ...draft, kind: 'expense' }, maximumDate)
  if ('field' in result) return result
  return { description: result.description, amountCents: result.amountCents,
    occurredOn: result.occurredOn, categoryId: result.categoryId as ExpenseCategory }
}

export const categoriesFor = (kind: Kind) => kind === 'expense' ? expenseCategories : incomeCategories
export const emptyTransaction = (): TransactionDraft => ({ ...emptyDraft(), kind: 'expense' })

export function draftFromItem(item: Item): TransactionDraft {
  const fraction = item.amountCents % 100
  return { kind: item.kind, description: item.description, date: item.occurredOn, category: item.categoryId,
    amount: `${(item.amountCents - fraction) / 100},${String(fraction).padStart(2, '0')}` }
}

export function normalizeTransaction(draft: TransactionDraft, maximumDate: string): TransactionFields | { field: keyof Draft; message: string } {
  const description = draft.description.trim()
  if (!description) return { field: 'description', message: 'Informe uma descrição.' }
  const amount = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(draft.amount.trim())
  const amountCents = amount ? Number(amount[1]) * 100 + Number((amount[2] ?? '').padEnd(2, '0')) : 0
  if (amountCents < 1 || amountCents > 99999999) return { field: 'amount', message: 'Informe de R$ 0,01 a R$ 999.999,99, sem separador de milhar e com até duas casas.' }
  const date = draft.date
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) || date > maximumDate ||
      new Date(`${date}T00:00:00Z`).toJSON()?.slice(0, 10) !== date) {
    return { field: 'date', message: 'Informe uma data válida, até hoje.' }
  }
  if (!Object.hasOwn(categoriesFor(draft.kind), draft.category)) {
    return { field: 'category', message: draft.kind === 'expense' ? 'Escolha uma categoria de despesa.' : 'Escolha uma categoria de receita.' }
  }
  return { kind: draft.kind, description, amountCents, occurredOn: date, categoryId: draft.category as Category }
}

const integer = new Intl.NumberFormat('pt-BR')
export function money(cents: number) {
  const absolute = Math.abs(cents)
  const fraction = absolute % 100
  return `${cents < 0 ? '-' : ''}R$\u00a0${integer.format((absolute - fraction) / 100)},${String(fraction).padStart(2, '0')}`
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
})
const dayFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })
export const monthLabel = (month: string) => monthFormatter.format(new Date(`${month}-01T00:00:00Z`))
export const dayLabel = (day: string) => dayFormatter.format(new Date(`${day}T00:00:00Z`))

export function moveMonth(month: string, offset: -1 | 1) {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + offset
  if (index < 12 || index >= 120000) return month
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`
}
