import { describe, expect, it } from 'vitest'
import {
  ApiError,
  createTransaction,
  getBudget,
  getMonthly,
  getTransaction,
  mutateTransaction,
  removeBudgetLimit,
  setBudgetLimit,
  verifyOperation,
  type Operation,
} from '../../../src/finance/api'
import { access, expense, income, monthly } from '../support/fixtures'
import { json, limited, stubFetch } from '../support/http'

const operation: Operation = { id: expense.id, operationId: '0f1e2d3c-4b5a-4968-8776-655443322110', method: 'PUT' }
const receipt = (op: Operation) => ({ id: op.id, operationId: op.operationId, method: op.method })

describe('getMonthly', () => {
  it('pede o mês e a categoria com Bearer, sem cache e sem seguir redirecionamento', async () => {
    const { calls } = stubFetch(json(200, monthly()))
    await expect(getMonthly(access(), '2026-12', 'expense-food')).resolves.toEqual(monthly())
    expect(calls[0]).toMatchObject({
      method: 'GET',
      path: '/v1/monthly?month=2026-12&categoryId=expense-food',
      headers: { authorization: 'Bearer token-a' },
      init: { cache: 'no-store', redirect: 'error' },
    })
    expect(calls[0]?.headers).not.toHaveProperty('x-operation-id')
  })

  it('omite a categoria quando o filtro é "todas"', async () => {
    const { calls } = stubFetch(json(200, monthly()))
    await getMonthly(access(), '2026-12', '')
    expect(calls[0]?.path).toBe('/v1/monthly?month=2026-12')
  })

  it.each([
    ['outro mês', monthly([], '2026-11')],
    ['total fracionário', { ...monthly(), totals: { ...monthly().totals, balanceCents: 1.5 } }],
    ['total inseguro', { ...monthly(), totals: { ...monthly().totals, incomeCents: 2 ** 53 } }],
    ['categoria de receita numa despesa', monthly([{ ...expense, categoryId: 'income-salary' }])],
    ['valor acima do contrato', monthly([{ ...expense, amountCents: 100000000 }])],
    ['id que não é UUID', monthly([{ ...expense, id: 'abc' }])],
    ['campo extra no mês', { ...monthly(), extra: true }],
    ['campo extra nos totais', { ...monthly(), totals: { ...monthly().totals, extraCents: 0 } }],
    ['campo extra no lançamento', { ...monthly(), items: [{ ...expense, note: 'x' }] }],
    ['corpo vazio', null],
  ])('rejeita resposta com %s', async (_case, body) => {
    stubFetch(json(200, body))
    await expect(getMonthly(access(), '2026-12', '')).rejects.toThrow('Resposta mensal inesperada')
  })

  it('anexa o motivo em cause, sem mudar a mensagem', async () => {
    stubFetch(json(200, { ...monthly(), extra: true }))
    await expect(getMonthly(access(), '2026-12', '')).rejects.toMatchObject({
      message: 'Resposta mensal inesperada',
      cause: { nested: { extra: [expect.any(String)] } },
    })
    stubFetch(json(200, monthly([], '2026-11')))
    await expect(getMonthly(access(), '2026-12', '')).rejects.toMatchObject({
      cause: { status: 200, month: '2026-12', received: '2026-11' },
    })
  })

  it('transforma status de erro em ApiError com o status', async () => {
    stubFetch(json(401, { code: 'unauthorized' }))
    const failure = getMonthly(access(), '2026-12', '')
    await expect(failure).rejects.toBeInstanceOf(ApiError)
    await expect(failure).rejects.toMatchObject({ status: 401 })
  })
})

describe('createTransaction', () => {
  it('envia a despesa sem o kind para /v1/expenses e confirma o eco do servidor', async () => {
    const { calls } = stubFetch(json(201, expense))
    await expect(createTransaction(access(), expense)).resolves.toEqual(expense)
    const { kind: _kind, ...body } = expense
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/v1/expenses', body })
    expect(calls[0]?.headers['content-type']).toBe('application/json')
  })

  it('envia a receita completa para /v1/incomes e aceita o replay 200', async () => {
    const { calls } = stubFetch(json(200, income))
    await expect(createTransaction(access(), income)).resolves.toEqual(income)
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/v1/incomes', body: income })
  })

  it.each([
    ['valor diferente do enviado', { ...expense, amountCents: 1 }],
    ['outro id', { ...expense, id: income.id }],
    ['sem kind', { ...expense, kind: undefined }],
    ['campo extra', { ...expense, ownerId: 'u' }],
  ])('não confirma a gravação com %s', async (_case, body) => {
    stubFetch(json(201, body))
    await expect(createTransaction(access(), expense)).rejects.toThrow('Gravação não confirmada')
  })

  it('aponta em cause os campos que o servidor devolveu diferentes', async () => {
    stubFetch(json(201, { ...expense, amountCents: 1 }))
    await expect(createTransaction(access(), expense)).rejects.toMatchObject({
      cause: { status: 201, differing: ['amountCents'] },
    })
  })
})

describe('getTransaction', () => {
  it('lê o lançamento pelo id codificado', async () => {
    const { calls } = stubFetch(json(200, income))
    await expect(getTransaction(access(), income.id)).resolves.toEqual(income)
    expect(calls[0]?.path).toBe(`/v1/transactions/${income.id}`)
  })

  it('aceita um lançamento antigo com descrição acima do teto da gravação', async () => {
    const old = { ...income, description: 'a'.repeat(501) }
    stubFetch(json(200, old))
    await expect(getTransaction(access(), income.id)).resolves.toEqual(old)
  })

  it.each([
    ['outro id', { ...income, id: expense.id }],
    ['dia fora do calendário', { ...income, occurredOn: '2023-02-29' }],
    ['valor acima do contrato', { ...income, amountCents: 100000000 }],
    ['categoria de despesa', { ...income, categoryId: 'expense-food' }],
    ['data futura', { ...income, occurredOn: '9999-12-31' }],
    ['descrição em branco', { ...income, description: '   ' }],
  ])('rejeita lançamento com %s', async (_case, body) => {
    stubFetch(json(200, body))
    await expect(getTransaction(access(), income.id)).rejects.toThrow('Lançamento inesperado')
  })

  it('diz em cause qual campo do lançamento não passa na regra local', async () => {
    stubFetch(json(200, { ...income, occurredOn: '9999-12-31' }))
    await expect(getTransaction(access(), income.id)).rejects.toMatchObject({
      cause: { status: 200, idMatches: true, invalid: 'date' },
    })
  })
})

describe('comprovantes de operação (X-Operation-Id)', () => {
  it('PUT envia o corpo com a chave de idempotência e exige o comprovante exato', async () => {
    const { calls } = stubFetch(json(200, receipt(operation)))
    const { id: _id, ...body } = expense
    await mutateTransaction(access(), operation, body)
    expect(calls[0]).toMatchObject({
      method: 'PUT',
      path: `/v1/transactions/${expense.id}`,
      headers: { 'x-operation-id': operation.operationId, 'content-type': 'application/json' },
      body,
    })
  })

  it('DELETE vai sem corpo e sem Content-Type', async () => {
    const remove: Operation = { ...operation, method: 'DELETE' }
    const { calls } = stubFetch(json(200, receipt(remove)))
    await mutateTransaction(access(), remove)
    expect(calls[0]).toMatchObject({ method: 'DELETE', body: undefined })
    expect(calls[0]?.headers).not.toHaveProperty('content-type')
  })

  it('verificar é um GET com a mesma chave, sem repetir a escrita', async () => {
    const { calls } = stubFetch(json(200, receipt(operation)))
    await verifyOperation(access(), operation)
    expect(calls[0]).toMatchObject({ method: 'GET', headers: { 'x-operation-id': operation.operationId } })
  })

  it.each([
    ['outra operação', { ...receipt(operation), operationId: '11111111-1111-4111-8111-111111111111' }],
    ['outro método', { ...receipt(operation), method: 'DELETE' }],
    ['outro lançamento', { ...receipt(operation), id: income.id }],
    ['campo extra', { ...receipt(operation), status: 'ok' }],
    ['operationId que não é UUID', { ...receipt(operation), operationId: 'op-1' }],
    ['id que não é UUID', { ...receipt(operation), id: 'abc' }],
    ['corpo de lançamento', expense],
  ])('não confirma com %s', async (_case, body) => {
    stubFetch(json(200, body))
    await expect(verifyOperation(access(), operation)).rejects.toThrow('Operação não confirmada')
  })

  it('anexa o motivo em cause: issues do schema ou os campos divergentes', async () => {
    stubFetch(json(200, { ...receipt(operation), operationId: 'abc' }))
    await expect(verifyOperation(access(), operation)).rejects.toMatchObject({
      message: 'Operação não confirmada',
      cause: { nested: { operationId: [expect.any(String)] } },
    })
    stubFetch(json(200, { ...receipt(operation), method: 'DELETE' }))
    await expect(verifyOperation(access(), operation)).rejects.toMatchObject({
      message: 'Operação não confirmada',
      cause: { status: 200, differing: ['method'] },
    })
  })

  it('404 vira ApiError, sem confirmar nada', async () => {
    stubFetch(json(404, { code: 'not_found' }))
    await expect(verifyOperation(access(), operation)).rejects.toMatchObject({ status: 404 })
  })
})

describe('ApiError com Retry-After', () => {
  it('guarda os segundos pedidos no 429', async () => {
    stubFetch(limited('3'))
    const failure = getMonthly(access(), '2026-12', '')
    await expect(failure).rejects.toBeInstanceOf(ApiError)
    await expect(failure).rejects.toMatchObject({ status: 429, retryAfterSeconds: 3 })
  })

  it('lê o Retry-After também na gravação', async () => {
    stubFetch(limited('30'))
    await expect(createTransaction(access(), expense)).rejects.toMatchObject({ status: 429, retryAfterSeconds: 30 })
  })

  it.each([
    ['ausente', undefined],
    ['zero', '0'],
    ['negativo', '-1'],
    ['texto', 'abc'],
    ['fração', '1.5'],
    ['data HTTP', 'Wed, 21 Oct 2026 07:28:00 GMT'],
    ['acima do inteiro seguro', '9007199254740993'],
  ])('ignora Retry-After %s', async (_case, header) => {
    stubFetch(limited(header))
    const reason: unknown = await getMonthly(access(), '2026-12', '').catch((error: unknown) => error)
    expect(reason).toBeInstanceOf(ApiError)
    expect(reason).toMatchObject({ status: 429 })
    expect((reason as ApiError).retryAfterSeconds).toBeUndefined()
  })

  it('não exige Retry-After nos demais erros', async () => {
    stubFetch(json(503, {}))
    const reason: unknown = await getMonthly(access(), '2026-12', '').catch((error: unknown) => error)
    expect(reason).toMatchObject({ status: 503, retryAfterSeconds: undefined })
  })
})

const foodLimit = { month: '2026-12', categoryId: 'expense-food' as const, limitCents: 80000 }
const removal = { month: '2026-12', categoryId: 'expense-food' as const }

describe('getBudget', () => {
  const budget = {
    month: '2026-12',
    limits: [
      { categoryId: 'expense-food', limitCents: 1 },
      { categoryId: 'expense-transport', limitCents: 99999999 },
    ],
  }

  it('pede o mês com Bearer e devolve os limites', async () => {
    const { calls } = stubFetch(json(200, budget))
    await expect(getBudget(access(), '2026-12')).resolves.toEqual(budget)
    expect(calls[0]).toMatchObject({
      method: 'GET',
      path: '/v1/budgets?month=2026-12',
      headers: { authorization: 'Bearer token-a' },
    })
  })

  it('aceita um mês sem limites', async () => {
    stubFetch(json(200, { month: '2026-12', limits: [] }))
    await expect(getBudget(access(), '2026-12')).resolves.toEqual({ month: '2026-12', limits: [] })
  })

  const first = budget.limits[0]
  const withLimit = (limit: object) => ({ ...budget, limits: [limit] })

  it.each([
    ['outro mês', { ...budget, month: '2026-11' }],
    ['mês inválido', { ...budget, month: '2026-13' }],
    ['sem limits', { month: '2026-12' }],
    ['campo extra', { ...budget, extra: true }],
    ['campo extra no limite', withLimit({ ...first, note: 'x' })],
    ['categoria de receita', withLimit({ ...first, categoryId: 'income-salary' })],
    ['valor zero', withLimit({ ...first, limitCents: 0 })],
    ['valor acima do contrato', withLimit({ ...first, limitCents: 100000000 })],
    ['valor fracionário', withLimit({ ...first, limitCents: 1.5 })],
    ['valor nulo', withLimit({ ...first, limitCents: null })],
    ['categoria repetida', { ...budget, limits: [first, { ...first, limitCents: 2 }] }],
    ['corpo vazio', null],
  ])('rejeita resposta com %s', async (_case, body) => {
    stubFetch(json(200, body))
    await expect(getBudget(access(), '2026-12')).rejects.toThrow('Resposta de orçamento inesperada')
  })

  it('não aceita outro status de sucesso', async () => {
    stubFetch(json(201, budget))
    await expect(getBudget(access(), '2026-12')).rejects.toMatchObject({ cause: { status: 201 } })
  })

  it('anexa o motivo em cause', async () => {
    stubFetch(json(200, { month: '2026-11', limits: [] }))
    await expect(getBudget(access(), '2026-12')).rejects.toMatchObject({
      cause: { status: 200, month: '2026-12', received: '2026-11' },
    })
  })
})

describe('gravação do limite', () => {
  it('PUT manda mês e valor, sem X-Operation-Id', async () => {
    const { calls } = stubFetch(json(200, foodLimit))
    await expect(setBudgetLimit(access(), foodLimit)).resolves.toBeUndefined()
    expect(calls[0]).toMatchObject({
      method: 'PUT',
      path: '/v1/budgets/expense-food',
      headers: { 'content-type': 'application/json' },
      body: { month: '2026-12', limitCents: 80000 },
    })
    expect(calls[0]?.body).not.toHaveProperty('categoryId')
    expect(calls[0]?.headers).not.toHaveProperty('x-operation-id')
  })

  it('DELETE manda o mês na query, sem corpo', async () => {
    const { calls } = stubFetch(json(200, { ...removal, limitCents: null }))
    await expect(removeBudgetLimit(access(), removal)).resolves.toBeUndefined()
    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      path: '/v1/budgets/expense-food?month=2026-12',
      body: undefined,
    })
    expect(calls[0]?.headers).not.toHaveProperty('x-operation-id')
  })

  it.each([
    ['outro mês', { ...foodLimit, month: '2026-11' }],
    ['outra categoria', { ...foodLimit, categoryId: 'expense-health' }],
    ['outro valor', { ...foodLimit, limitCents: 1 }],
    ['valor nulo', { ...foodLimit, limitCents: null }],
    ['campo extra', { ...foodLimit, status: 'ok' }],
    ['corpo vazio', null],
  ])('PUT não confirma com %s', async (_case, body) => {
    stubFetch(json(200, body))
    await expect(setBudgetLimit(access(), foodLimit)).rejects.toThrow('Limite não confirmado')
  })

  it.each([
    ['outro mês', { ...removal, month: '2026-11', limitCents: null }],
    ['outra categoria', { ...removal, categoryId: 'expense-health', limitCents: null }],
    ['um valor', foodLimit],
    ['valor ausente', removal],
  ])('DELETE não confirma com %s', async (_case, body) => {
    stubFetch(json(200, body))
    await expect(removeBudgetLimit(access(), removal)).rejects.toThrow('Limite não confirmado')
  })

  it('não aceita status diferente de 200 e diz em cause o que divergiu', async () => {
    stubFetch(json(201, foodLimit))
    await expect(setBudgetLimit(access(), foodLimit)).rejects.toMatchObject({ cause: { status: 201, differing: [] } })
    stubFetch(json(200, { ...foodLimit, limitCents: 1 }))
    await expect(setBudgetLimit(access(), foodLimit)).rejects.toMatchObject({
      cause: { status: 200, differing: ['limitCents'] },
    })
  })

  it('409 de mês que deixou de ser o atual vira ApiError', async () => {
    stubFetch(json(409, { code: 'conflict' }))
    await expect(setBudgetLimit(access(), foodLimit)).rejects.toMatchObject({ status: 409 })
  })
})
