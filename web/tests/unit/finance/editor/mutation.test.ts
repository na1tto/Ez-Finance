// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../../src/finance/api'
import {
  busyLabel,
  describeFailure,
  failureStatus,
  newOperation,
  submitMutation,
  type Mutation,
} from '../../../../src/finance/editor/mutation'
import { access, expense, income } from '../../support/fixtures'
import { json, limited, lost, stubFetch } from '../../support/http'

const { id: _id, ...fields } = expense
const create: Mutation = { action: 'create', item: expense }
const update = () => ({ action: 'update', operation: newOperation(expense.id, 'PUT'), body: fields }) satisfies Mutation
const remove = () => ({ action: 'delete', operation: newOperation(expense.id, 'DELETE') }) satisfies Mutation
const receiptOf = (mutation: Mutation) =>
  mutation.action === 'create'
    ? expense
    : { id: mutation.operation.id, operationId: mutation.operation.operationId, method: mutation.operation.method }

describe('newOperation', () => {
  it('gera uma chave de idempotência nova por intenção, ligada ao lançamento e ao método', () => {
    const first = newOperation(expense.id, 'PUT')
    const second = newOperation(expense.id, 'PUT')
    expect(first).toMatchObject({ id: expense.id, method: 'PUT' })
    expect(first.operationId).toMatch(/^[0-9a-f-]{36}$/)
    expect(second.operationId).not.toBe(first.operationId)
  })
})

describe('submitMutation', () => {
  it('cria e destaca a linha nova', async () => {
    stubFetch(json(201, expense))
    await expect(submitMutation(access(), create, false, () => undefined)).resolves.toEqual({
      message: 'Despesa salva.',
      fields: expense,
      highlightId: expense.id,
    })
  })

  it('anuncia receita quando o servidor confirma uma receita', async () => {
    stubFetch(json(201, income))
    const saved = await submitMutation(access(), { action: 'create', item: income }, false, () => undefined)
    expect(saved.message).toBe('Receita salva.')
  })

  it('repete a mesma criação (mesmo UUID e corpo) depois de perder a resposta', async () => {
    const { calls } = stubFetch(lost(), json(200, expense))
    await expect(submitMutation(access(), create, false, () => undefined)).rejects.toThrow('Failed to fetch')
    await submitMutation(access(), create, false, () => undefined)
    expect(calls).toHaveLength(2)
    expect(calls[1]?.body).toEqual(calls[0]?.body)
    expect(calls[1]?.path).toBe(calls[0]?.path)
  })

  it('atualiza com X-Operation-Id e lê a origem só depois da resposta', async () => {
    const mutation = update()
    const { calls } = stubFetch(json(200, receiptOf(mutation)))
    const origin = vi.fn(() => expense.id)
    const pending = submitMutation(access(), mutation, false, origin)
    expect(origin).not.toHaveBeenCalled()
    await expect(pending).resolves.toEqual({
      message: 'Lançamento atualizado.',
      fields,
      highlightId: expense.id,
      returnId: expense.id,
    })
    expect(calls[0]).toMatchObject({ method: 'PUT', headers: { 'x-operation-id': mutation.operation.operationId } })
  })

  it('verifica uma operação incerta só com GET e a mesma chave, sem reenviar a escrita', async () => {
    const mutation = remove()
    const { calls } = stubFetch(lost(), json(200, receiptOf(mutation)))
    await expect(submitMutation(access(), mutation, false, () => expense.id)).rejects.toThrow()
    await expect(submitMutation(access(), mutation, true, () => expense.id)).resolves.toEqual({
      message: 'Lançamento excluído.',
      returnId: expense.id,
    })
    expect(calls.map(call => call.method)).toEqual(['DELETE', 'GET'])
    expect(calls[1]?.headers['x-operation-id']).toBe(mutation.operation.operationId)
  })

  it('404 na verificação não confirma a exclusão', async () => {
    const mutation = remove()
    stubFetch(json(404, { code: 'not_found' }))
    await expect(submitMutation(access(), mutation, true, () => expense.id)).rejects.toMatchObject({ status: 404 })
  })
})

describe('describeFailure', () => {
  it.each([
    [400, 'A API rejeitou os dados. Confira os campos antes de enviar novamente.'],
    [401, 'A sessão mudou. Tente novamente.'],
    [404, 'Lançamento não encontrado ou indisponível.'],
  ])('descarta a primeira tentativa rejeitada em definitivo (%i)', (status, message) => {
    expect(describeFailure(update(), status, false, false)).toEqual({ pending: false, message })
  })

  it.each([0, 409, 500, 503])('mantém a criação pendente com os mesmos dados (%i)', status => {
    const failure = describeFailure(create, status, false, false)
    expect(failure.pending).toBe(true)
    expect(failure.message).toContain(status === 409 ? 'conflito' : 'mesmos dados para não duplicar a despesa')
  })

  it('fala de receita quando a criação pendente é uma receita', () => {
    expect(describeFailure({ action: 'create', item: income }, 0, false, false).message).toContain('a receita')
  })

  it.each([0, 500])('pede verificação antes de outra alteração quando a escrita fica incerta (%i)', status => {
    expect(describeFailure(remove(), status, false, false)).toEqual({
      pending: true,
      message: 'Não foi possível confirmar a operação. Verifique o resultado antes de tentar outra alteração.',
    })
  })

  it.each([404, 400, 401, 0])('verificação sem comprovante (%i) continua pendente', status => {
    expect(describeFailure(remove(), status, true, true)).toEqual({
      pending: true,
      message: 'A operação continua sem confirmação. A consulta não comprovou a alteração.',
    })
  })

  it('404 na verificação nunca descarta a tentativa, mesmo sem a marca de pendência', () => {
    expect(describeFailure(remove(), 404, true, false).pending).toBe(true)
  })

  it('com uma operação já pendente, nem 404 descarta a tentativa', () => {
    expect(describeFailure(remove(), 404, false, true).pending).toBe(true)
  })

  it.each([
    ['criação', create],
    ['atualização', update()],
    ['exclusão', remove()],
  ])('429 na primeira tentativa de %s descarta sem gravar nada', (_case, mutation) => {
    expect(describeFailure(mutation, 429, false, false)).toEqual({
      pending: false,
      message: 'Muitas requisições em sequência. Aguarde alguns segundos e tente novamente.',
    })
  })

  it.each([
    ['criação', create, false, true],
    ['atualização', update(), true, true],
    ['atualização', update(), false, true],
    ['exclusão', remove(), true, false],
    ['exclusão', remove(), true, true],
  ])('429 com escrita incerta (%s, verify=%s, pendente=%s) mantém a tentativa', (_case, mutation, verify, pending) => {
    const failure = describeFailure(mutation, 429, verify, pending)
    expect(failure.pending).toBe(true)
    expect(failure.message).not.toContain('Muitas requisições')
  })

  it('429 não reenvia a mutação manual sozinho', async () => {
    const { calls } = stubFetch(limited('1'))
    const mutation = update()
    await expect(submitMutation(access(), mutation, false, () => expense.id)).rejects.toMatchObject({ status: 429 })
    expect(calls).toHaveLength(1)
  })
})

describe('failureStatus', () => {
  it('devolve o status HTTP, 0 sem resposta e null com o editor encerrado', () => {
    const signal = new AbortController().signal
    expect(failureStatus(new ApiError(503), signal, vi.fn())).toBe(503)
    expect(failureStatus(new TypeError('offline'), signal, vi.fn())).toBe(0)
    expect(failureStatus(new ApiError(500), AbortSignal.abort(), vi.fn())).toBeNull()
  })

  it('avisa a sessão em 401 e para se o aviso encerrar o editor', () => {
    const lifetime = new AbortController()
    const unauthorized = vi.fn(() => lifetime.abort())
    expect(failureStatus(new ApiError(401), lifetime.signal, unauthorized)).toBeNull()
    expect(unauthorized).toHaveBeenCalledOnce()
    expect(failureStatus(new ApiError(401), new AbortController().signal, vi.fn())).toBe(401)
  })
})

describe('busyLabel', () => {
  it('descreve o que está em andamento', () => {
    expect(busyLabel(create, false)).toBe('Salvando…')
    expect(busyLabel(remove(), false)).toBe('Excluindo…')
    expect(busyLabel(remove(), true)).toBe('Verificando…')
  })
})
