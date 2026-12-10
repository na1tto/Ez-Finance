// Schemas das respostas da API, espelhando contracts/openapi.yaml (components.schemas).
// Toda resposta passa por aqui antes de virar tipo: nada de `any` vindo da rede.
import * as v from 'valibot'
import { expenseCategories, incomeCategories } from './model/categories'

const pick = <T extends Record<string, string>>(catalog: T) =>
  Object.keys(catalog) as [keyof T & string, ...(keyof T & string)[]]

// TransactionFields / Expense / Income: id UUID, descrição com algum caractere visível,
// valor de R$ 0,01 a R$ 999.999,99 e dia civil YYYY-MM-DD.
const fields = {
  id: v.pipe(v.string(), v.uuid()),
  description: v.pipe(v.string(), v.regex(/\S/)),
  amountCents: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(99999999)),
  occurredOn: v.pipe(v.string(), v.regex(/^(?!0000)\d{4}-\d{2}-\d{2}$/)),
}

export const ItemSchema = v.variant('kind', [
  v.object({ ...fields, kind: v.literal('expense'), categoryId: v.picklist(pick(expenseCategories)) }),
  v.object({ ...fields, kind: v.literal('income'), categoryId: v.picklist(pick(incomeCategories)) }),
])

const cents = v.pipe(v.number(), v.safeInteger())
const total = v.pipe(cents, v.minValue(0))

// Month: o mês pedido, os lançamentos e os três totais em centavos inteiros.
export const MonthlySchema = v.object({
  month: v.pipe(v.string(), v.regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/)),
  items: v.array(ItemSchema),
  totals: v.object({ incomeCents: total, expenseCents: total, balanceCents: cents }),
})

// OperationReceipt: exatamente operationId, id e method (additionalProperties: false).
export const ReceiptSchema = v.strictObject({
  operationId: v.string(),
  id: v.string(),
  method: v.picklist(['PUT', 'DELETE']),
})
