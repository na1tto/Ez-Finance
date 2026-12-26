import * as v from 'valibot'
import { BudgetLimitReceiptSchema, BudgetSchema, ItemSchema, MonthlySchema, ReceiptSchema } from './apiSchemas'
import type { Budget, BudgetLimit } from './model/budget'
import type { Category, ExpenseCategory } from './model/categories'
import { today } from './model/dates'
import { isRecordedDate, type Item, type Monthly, type TransactionFields } from './model/transaction'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** Espera pedida pelo servidor (Retry-After), só quando é um inteiro de segundos >= 1. */
    readonly retryAfterSeconds?: number,
  ) {
    super(`HTTP ${status}`)
  }
}

// Aceita só o formato que a API emite (segundos decimais); data HTTP, zero ou fração viram undefined.
function retryAfter(value: string | null) {
  if (value === null || !/^\d+$/.test(value)) return undefined
  const seconds = Number(value)
  return Number.isSafeInteger(seconds) && seconds >= 1 ? seconds : undefined
}

type Access = { token: string; signal: AbortSignal }

// O comprovante esperado tem a mesma forma que o schema valida: não há segunda definição para divergir.
export type Operation = v.InferOutput<typeof ReceiptSchema>
type RequestOptions = { method?: 'GET' | 'POST' | Operation['method']; operationId?: string; body?: object }

async function request(
  path: string,
  { token, signal }: Access,
  { method = 'GET', body, operationId }: RequestOptions = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body) headers['Content-Type'] = 'application/json'
  if (operationId) headers['X-Operation-Id'] = operationId
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    redirect: 'error',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok) throw new ApiError(response.status, retryAfter(response.headers.get('Retry-After')))
  return { status: response.status, data: (await response.json()) as unknown }
}

// Respostas fora do contrato mantêm a mensagem para quem usa; o motivo técnico vai em `cause`.
export async function getMonthly(access: Access, month: string, category: Category | ''): Promise<Monthly> {
  const query = new URLSearchParams({ month })
  if (category) query.set('categoryId', category)
  const { data, status } = await request(`/v1/monthly?${query}`, access)
  const parsed = v.safeParse(MonthlySchema, data)
  if (!parsed.success) throw new Error('Resposta mensal inesperada', { cause: v.flatten(parsed.issues) })
  if (status !== 200 || parsed.output.month !== month) {
    throw new Error('Resposta mensal inesperada', { cause: { status, month, received: parsed.output.month } })
  }
  return parsed.output
}

export async function createTransaction(access: Access, item: Item): Promise<Item> {
  const { kind, ...expense } = item
  const { data, status } = await request(kind === 'expense' ? '/v1/expenses' : '/v1/incomes', access, {
    method: 'POST',
    body: kind === 'expense' ? expense : item,
  })
  const parsed = v.safeParse(ItemSchema, data)
  if (!parsed.success) throw new Error('Gravação não confirmada', { cause: v.flatten(parsed.issues) })
  const differing = (Object.keys(item) as (keyof Item)[]).filter(key => parsed.output[key] !== item[key])
  if ((status !== 200 && status !== 201) || differing.length > 0) {
    throw new Error('Gravação não confirmada', { cause: { status, differing } })
  }
  return parsed.output
}

const transactionPath = (id: string) => `/v1/transactions/${encodeURIComponent(id)}`

export async function getTransaction(access: Access, id: string): Promise<Item> {
  const { data, status } = await request(transactionPath(id), access)
  const parsed = v.safeParse(ItemSchema, data)
  if (!parsed.success) throw new Error('Lançamento inesperado', { cause: v.flatten(parsed.issues) })
  // Além do schema, só a data. O teto da descrição vale na gravação: aqui, impediria abrir um lançamento antigo.
  const invalid = isRecordedDate(parsed.output.occurredOn, today()) ? undefined : 'date'
  if (status !== 200 || parsed.output.id !== id || invalid) {
    throw new Error('Lançamento inesperado', { cause: { status, idMatches: parsed.output.id === id, invalid } })
  }
  return parsed.output
}

function requireReceipt({ status, data }: { status: number; data: unknown }, expected: Operation) {
  const parsed = v.safeParse(ReceiptSchema, data)
  if (!parsed.success) throw new Error('Operação não confirmada', { cause: v.flatten(parsed.issues) })
  const differing = (Object.keys(expected) as (keyof Operation)[]).filter(key => parsed.output[key] !== expected[key])
  if (status !== 200 || differing.length > 0) {
    throw new Error('Operação não confirmada', { cause: { status, differing } })
  }
}

export async function mutateTransaction(access: Access, operation: Operation, body?: TransactionFields) {
  requireReceipt(
    await request(transactionPath(operation.id), access, {
      method: operation.method,
      operationId: operation.operationId,
      body,
    }),
    operation,
  )
}

export async function verifyOperation(access: Access, operation: Operation) {
  requireReceipt(
    await request(transactionPath(operation.id), access, { operationId: operation.operationId }),
    operation,
  )
}

export async function getBudget(access: Access, month: string): Promise<Budget> {
  const { data, status } = await request(`/v1/budgets?${new URLSearchParams({ month })}`, access)
  const parsed = v.safeParse(BudgetSchema, data)
  if (!parsed.success) throw new Error('Resposta de orçamento inesperada', { cause: v.flatten(parsed.issues) })
  if (status !== 200 || parsed.output.month !== month) {
    throw new Error('Resposta de orçamento inesperada', { cause: { status, month, received: parsed.output.month } })
  }
  return parsed.output
}

type BudgetTarget = { month: string; categoryId: ExpenseCategory }

const budgetPath = (categoryId: ExpenseCategory) => `/v1/budgets/${encodeURIComponent(categoryId)}`

function requireLimit(
  { status, data }: { status: number; data: unknown },
  expected: v.InferOutput<typeof BudgetLimitReceiptSchema>,
) {
  const parsed = v.safeParse(BudgetLimitReceiptSchema, data)
  if (!parsed.success) throw new Error('Limite não confirmado', { cause: v.flatten(parsed.issues) })
  const differing = (Object.keys(expected) as (keyof typeof expected)[]).filter(
    key => parsed.output[key] !== expected[key],
  )
  if (status !== 200 || differing.length > 0) {
    throw new Error('Limite não confirmado', { cause: { status, differing } })
  }
}

// PUT e DELETE são idempotentes pela própria rota: não levam X-Operation-Id.
export async function setBudgetLimit(access: Access, { month, categoryId, limitCents }: BudgetTarget & BudgetLimit) {
  requireLimit(await request(budgetPath(categoryId), access, { method: 'PUT', body: { month, limitCents } }), {
    month,
    categoryId,
    limitCents,
  })
}

export async function removeBudgetLimit(access: Access, { month, categoryId }: BudgetTarget) {
  requireLimit(
    await request(`${budgetPath(categoryId)}?${new URLSearchParams({ month })}`, access, { method: 'DELETE' }),
    { month, categoryId, limitCents: null },
  )
}
