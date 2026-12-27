import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { today } from '../../../src/finance/model/dates'
import { useMonthly } from '../../../src/finance/useMonthly'
import { expense, income, monthly } from '../support/fixtures'
import { json, serveFetch, type Call } from '../support/http'

const month = today().slice(0, 7)
const echo = (call: Call) => {
  const query = new URLSearchParams(call.path.split('?')[1])
  return json(200, monthly([expense, income], query.get('month') ?? ''))
}

function setup(handler: (call: Call) => Response | Error = echo) {
  const server = serveFetch(handler)
  const expire = vi.fn()
  const lifetime = new AbortController()
  const hook = renderHook(() => useMonthly('token-a', lifetime.signal, expire))
  return { ...server, expire, lifetime, monthly: () => hook.result.current }
}

describe('useMonthly', () => {
  it('começa carregando o mês civil atual e expõe o resultado confirmado', async () => {
    const { monthly: state, calls } = setup()
    expect(state()).toMatchObject({ loading: true, failed: false, display: undefined })
    expect(state().query).toMatchObject({ month, category: '' })
    await waitFor(() => expect(state().loading).toBe(false))
    expect(state().display?.data.items).toHaveLength(2)
    expect(calls[0]?.path).toBe(`/v1/monthly?month=${month}`)
  })

  it('na falha sem leitura anterior não exibe dados; recarregar tenta de novo', async () => {
    let fail = true
    const { monthly: state, calls } = setup(call => (fail ? json(503, {}) : echo(call)))
    await waitFor(() => expect(state().failed).toBe(true))
    expect(state().display).toBeUndefined()
    fail = false
    act(() => state().reload())
    await waitFor(() => expect(state().loading).toBe(false))
    expect(state().failed).toBe(false)
    expect(state().display?.data).toBeDefined()
    expect(calls).toHaveLength(2)
  })

  it('na falha depois de uma leitura, mantém o último recorte confirmado', async () => {
    let fail = false
    const { monthly: state } = setup(call => (fail ? new TypeError('offline') : echo(call)))
    await waitFor(() => expect(state().loading).toBe(false))
    const confirmed = state().display
    fail = true
    act(() => state().selectMonth('2020-01'))
    await waitFor(() => expect(state().failed).toBe(true))
    expect(state().display).toEqual(confirmed)
    expect(state().display?.query.month).toBe(month)
  })

  it('401 expira a sessão do token usado', async () => {
    const { monthly: state, expire } = setup(() => json(401, {}))
    await waitFor(() => expect(state().failed).toBe(true))
    expect(expire).toHaveBeenCalledWith('token-a')
  })

  it('recorta por categoria sem reler nem voltar a carregar, e relê só ao trocar de mês', async () => {
    const { monthly: state, calls } = setup()
    await waitFor(() => expect(state().loading).toBe(false))
    act(() => state().selectCategory('expense-food'))
    expect(state().loading).toBe(false)
    expect(state().display?.query.category).toBe('expense-food')
    expect(state().display?.data).toEqual(monthly([expense], month))
    expect(state().display?.whole).toEqual(monthly([expense, income], month))
    act(() => state().selectScope({ month, category: 'expense-food' }))
    act(() => state().selectMonth(month))
    expect(calls).toHaveLength(1)
    act(() => state().selectMonth('2020-01'))
    expect(state().loading).toBe(true)
    await waitFor(() => expect(state().display?.query.month).toBe('2020-01'))
    expect(state().display?.data.items).toEqual([expense])
    expect(calls.map(call => call.path)).toEqual([`/v1/monthly?month=${month}`, '/v1/monthly?month=2020-01'])
  })

  it('depois de gravar, recarrega e avisa quando o lançamento ficou fora do recorte', async () => {
    const { monthly: state, calls } = setup()
    await waitFor(() => expect(state().loading).toBe(false))
    const notice = { message: 'Despesa salva.' }
    act(() => state().refreshAfterWrite(notice, { ...expense, occurredOn: '2020-01-15' }))
    expect(state().query).toMatchObject({ afterWrite: notice, revision: 1 })
    expect(state().query.outsideWrite).toMatch(/^Lançamento salvo em janeiro de 2020\./)
    await waitFor(() => expect(calls).toHaveLength(2))

    act(() => state().refreshAfterWrite(notice, { ...expense, occurredOn: `${month}-01` }))
    expect(state().query.outsideWrite).toMatch(/^Lançamento salvo em janeiro de 2020\./)
    act(() => state().selectMonth('2020-01'))
    expect(state().query).toMatchObject({ afterWrite: undefined, outsideWrite: undefined })
  })

  it('trocar a categoria tira o aviso de fora do recorte e guarda o que foi salvo antes da falha', async () => {
    let fail = false
    const { monthly: state } = setup(call => (fail ? json(503, {}) : echo(call)))
    await waitFor(() => expect(state().loading).toBe(false))
    fail = true
    const notice = { message: 'Despesa salva.' }
    act(() => state().refreshAfterWrite(notice, { ...expense, occurredOn: '2020-01-15' }))
    await waitFor(() => expect(state().failed).toBe(true))
    act(() => state().selectCategory('expense-food'))
    expect(state().query.outsideWrite).toBeUndefined()
    expect(state()).toMatchObject({ failed: true, query: { afterWrite: notice } })
  })

  it('para de atualizar quando a sessão acaba', async () => {
    const { monthly: state, lifetime, calls } = setup()
    lifetime.abort()
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(state().loading).toBe(true)
  })
})
