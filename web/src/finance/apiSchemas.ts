// Schemas das respostas da API, espelhando contracts/openapi.yaml (components.schemas).
// Toda resposta passa por aqui antes de virar tipo: nada de `any` vindo da rede.
import * as v from 'valibot'
import { expenseCategories, incomeCategories } from './model/categories'

const pick = <T extends Record<string, string>>(catalog: T) =>
  Object.keys(catalog) as [keyof T & string, ...(keyof T & string)[]]

// Valor de um lançamento ou de um limite: de R$ 0,01 a R$ 999.999,99, em centavos.
const amount = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(99999999))
const month = v.pipe(v.string(), v.regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/))

// Expense / Income (additionalProperties: false): id UUID, descrição com algum caractere visível,
// valor de R$ 0,01 a R$ 999.999,99 e dia civil YYYY-MM-DD.
const fields = {
  id: v.pipe(v.string(), v.uuid()),
  description: v.pipe(v.string(), v.regex(/\S/)),
  amountCents: amount,
  occurredOn: v.pipe(v.string(), v.regex(/^(?!0000)\d{4}-\d{2}-\d{2}$/)),
}

export const ItemSchema = v.variant('kind', [
  v.strictObject({ ...fields, kind: v.literal('expense'), categoryId: v.picklist(pick(expenseCategories)) }),
  v.strictObject({ ...fields, kind: v.literal('income'), categoryId: v.picklist(pick(incomeCategories)) }),
])

const cents = v.pipe(v.number(), v.safeInteger())
const total = v.pipe(cents, v.minValue(0))

// Month: o mês pedido, os lançamentos e os três totais em centavos inteiros.
// Como no contrato (additionalProperties: false), campo extra em qualquer nível é recusado.
export const MonthlySchema = v.strictObject({
  month,
  items: v.array(ItemSchema),
  totals: v.strictObject({ incomeCents: total, expenseCents: total, balanceCents: cents }),
})

// OperationReceipt: exatamente operationId, id e method (additionalProperties: false).
export const ReceiptSchema = v.strictObject({
  operationId: v.pipe(v.string(), v.uuid()),
  id: v.pipe(v.string(), v.uuid()),
  method: v.picklist(['PUT', 'DELETE']),
})

const expenseCategory = v.picklist(pick(expenseCategories))

// Budget: só as categorias com limite vigente no mês, cada uma no máximo uma vez.
export const BudgetSchema = v.strictObject({
  month,
  limits: v.pipe(
    v.array(v.strictObject({ categoryId: expenseCategory, limitCents: amount })),
    v.check(limits => new Set(limits.map(limit => limit.categoryId)).size === limits.length, 'Categoria repetida'),
  ),
})

// Resposta de PUT e DELETE do limite; `limitCents` nulo é o limite removido.
export const BudgetLimitReceiptSchema = v.strictObject({
  month,
  categoryId: expenseCategory,
  limitCents: v.nullable(amount),
})
