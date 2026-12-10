import * as v from 'valibot'
import { ItemSchema, MonthlySchema, ReceiptSchema } from './apiSchemas'
import type { Category } from './model/categories'
import { today } from './model/dates'
import {
  normalizeTransaction,
  draftFromItem,
  type Item,
  type Monthly,
  type TransactionFields,
} from './model/transaction'

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`)
  }
}

type Access = { token: string; signal: AbortSignal }

export type Operation = { id: string; operationId: string; method: 'PUT' | 'DELETE' }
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
  if (!response.ok) throw new ApiError(response.status)
  return { status: response.status, data: (await response.json()) as unknown }
}

export async function getMonthly(access: Access, month: string, category: Category | ''): Promise<Monthly> {
  const query = new URLSearchParams({ month })
  if (category) query.set('categoryId', category)
  const { data, status } = await request(`/v1/monthly?${query}`, access)
  const parsed = v.safeParse(MonthlySchema, data)
  if (status !== 200 || !parsed.success || parsed.output.month !== month) {
    throw new Error('Resposta mensal inesperada')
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
  if (
    (status !== 200 && status !== 201) ||
    !parsed.success ||
    !(Object.keys(item) as (keyof Item)[]).every(key => parsed.output[key] === item[key])
  ) {
    throw new Error('Gravação não confirmada')
  }
  return parsed.output
}

const transactionPath = (id: string) => `/v1/transactions/${encodeURIComponent(id)}`

export async function getTransaction(access: Access, id: string): Promise<Item> {
  const { data, status } = await request(transactionPath(id), access)
  const parsed = v.safeParse(ItemSchema, data)
  if (
    status !== 200 ||
    !parsed.success ||
    parsed.output.id !== id ||
    'field' in normalizeTransaction(draftFromItem(parsed.output), today())
  ) {
    throw new Error('Lançamento inesperado')
  }
  return parsed.output
}

function requireReceipt({ status, data }: { status: number; data: unknown }, { id, operationId, method }: Operation) {
  const parsed = v.safeParse(ReceiptSchema, data)
  if (
    status !== 200 ||
    !parsed.success ||
    parsed.output.id !== id ||
    parsed.output.operationId !== operationId ||
    parsed.output.method !== method
  ) {
    throw new Error('Operação não confirmada')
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
