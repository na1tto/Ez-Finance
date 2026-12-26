import type { Kind } from './transaction.ts'

export const expenseCategories = {
  'expense-food': 'Alimentação',
  'expense-transport': 'Transporte',
  'expense-leisure': 'Lazer',
  'expense-health': 'Saúde',
  'expense-education': 'Educação',
  'expense-other': 'Outros',
}
export const incomeCategories = {
  'income-salary': 'Salário',
  'income-extra': 'Trabalho extra',
  'income-yield': 'Rendimentos',
  'income-other': 'Outras receitas',
}
export const categories = { ...expenseCategories, ...incomeCategories }
export type ExpenseCategory = keyof typeof expenseCategories
export type Category = keyof typeof categories
export const categoriesFor = (kind: Kind) => (kind === 'expense' ? expenseCategories : incomeCategories)
