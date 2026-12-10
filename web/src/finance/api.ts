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
  return { status: response.status, data: await response.json() }
}

export async function getMonthly(access: Access, month: string, category: Category | ''): Promise<Monthly> {
  const query = new URLSearchParams({ month })
  if (category) query.set('categoryId', category)
  const { data, status } = await request(`/v1/monthly?${query}`, access)
  if (
    status !== 200 ||
    data?.month !== month ||
    !Array.isArray(data.items) ||
    !data.totals ||
    ![data.totals.incomeCents, data.totals.expenseCents, data.totals.balanceCents].every(Number.isSafeInteger)
  ) {
    throw new Error('Resposta mensal inesperada')
  }
  return data
}

export async function createTransaction(access: Access, item: Item): Promise<Item> {
  const { kind, ...expense } = item
  const { data, status } = await request(kind === 'expense' ? '/v1/expenses' : '/v1/incomes', access, {
    method: 'POST',
    body: kind === 'expense' ? expense : item,
  })
  if (
    (status !== 200 && status !== 201) ||
    !data ||
    !Object.entries(item).every(([key, value]) => data[key] === value)
  ) {
    throw new Error('Gravação não confirmada')
  }
  return data
}

const transactionPath = (id: string) => `/v1/transactions/${encodeURIComponent(id)}`

export async function getTransaction(access: Access, id: string): Promise<Item> {
  const { data, status } = await request(transactionPath(id), access)
  if (
    status !== 200 ||
    data?.id !== id ||
    (data.kind !== 'expense' && data.kind !== 'income') ||
    typeof data.description !== 'string' ||
    typeof data.occurredOn !== 'string' ||
    typeof data.categoryId !== 'string' ||
    !Number.isSafeInteger(data.amountCents) ||
    'field' in normalizeTransaction(draftFromItem(data), today())
  ) {
    throw new Error('Lançamento inesperado')
  }
  return data
}

function requireReceipt({ status, data }: { status: number; data: unknown }, { id, operationId, method }: Operation) {
  if (
    status !== 200 ||
    !data ||
    typeof data !== 'object' ||
    Object.keys(data).length !== 3 ||
    !(
      'id' in data &&
      data.id === id &&
      'operationId' in data &&
      data.operationId === operationId &&
      'method' in data &&
      data.method === method
    )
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
