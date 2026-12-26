import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { useBudget } from '../../../../src/finance/planning/useBudget'
import { budgetNow, limits, spending } from '../../support/budget'
import { monthly } from '../../support/fixtures'
import { json, serveFetch, type Call } from '../../support/http'

const month = '2026-12'
const asked = (path: string) => new URLSearchParams(path.split('?')[1]).get('month') ?? ''
const answer = (path: string) =>
  path.startsWith('/v1/budgets')
    ? json(200, { month: asked(path), limits })
    : json(200, monthly(spending(asked(path), { 'expense-food': 1000 }), asked(path)))
const echo = (call: Call) => answer(call.path)

function setup(handler: (call: Call) => Response | Error = echo, initial = { month, enabled: true }) {
  const server = serveFetch(handler)
  const expire = vi.fn()
  const lifetime = new AbortController()
  const hook = renderHook(
    (props: typeof initial) => useBudget({ ...props, token: 'token-a', lifetime: lifetime.signal, expire }),
    { initialProps: initial },
  )
  return { ...server, expire, lifetime, rerender: hook.rerender, budget: () => hook.result.current }
}

describe('useBudget', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(budgetNow) }))
  afterEach(() => void vi.useRealTimers())

  it('lê lançamentos e limites do mês, sem categoria, e expõe o par', async () => {
    const { budget, calls } = setup()
    expect(budget()).toMatchObject({ loading: true, failed: false, stale: false, view: undefined, month: undefined })
    await waitFor(() => expect(budget().loading).toBe(false))
    expect(calls.map(call => call.path)).toEqual([`/v1/monthly?month=${month}`, `/v1/budgets?month=${month}`])
    expect(budget()).toMatchObject({ failed: false, stale: false, month })
    expect(budget().view).toMatchObject({ phase: 'current', total: { limitCents: 170000, spentCents: 1000 } })
  })

  it('só lê com a área aberta e relê quando ela reabre', async () => {
    const { budget, calls, rerender } = setup(echo, { month, enabled: false })
    expect(budget()).toMatchObject({ loading: false, failed: false, view: undefined })
    expect(calls).toHaveLength(0)
    rerender({ month, enabled: true })
    await waitFor(() => expect(budget().view).toBeDefined())
    rerender({ month, enabled: false })
    rerender({ month, enabled: true })
    expect(budget()).toMatchObject({ loading: true, view: undefined })
    await waitFor(() => expect(budget().view).toBeDefined())
    expect(calls).toHaveLength(4)
  })

  it.each(['/v1/monthly', '/v1/budgets'])(
    'falha só em %s não produz resultado; recarregar relê os dois',
    async path => {
      let fail = true
      const { budget, calls } = setup(call => (fail && call.path.startsWith(path) ? json(503, {}) : echo(call)))
      await waitFor(() => expect(budget().failed).toBe(true))
      expect(budget()).toMatchObject({ loading: false, stale: false, view: undefined, month: undefined })
      fail = false
      act(() => budget().reload())
      expect(budget()).toMatchObject({ loading: true, failed: false })
      await waitFor(() => expect(budget().view).toBeDefined())
      expect(calls).toHaveLength(4)
    },
  )

  it('na falha mantém o último par confirmado, com o mês dele', async () => {
    let fail = false
    const { budget, rerender } = setup(call =>
      fail && call.path.startsWith('/v1/budgets') ? json(503, {}) : echo(call),
    )
    await waitFor(() => expect(budget().view).toBeDefined())
    const confirmed = budget().view
    fail = true
    rerender({ month: '2026-11', enabled: true })
    expect(budget()).toMatchObject({ loading: true, stale: false, view: undefined })
    await waitFor(() => expect(budget().failed).toBe(true))
    expect(budget()).toMatchObject({ stale: true, month })
    expect(budget().view).toBe(confirmed)
  })

  it('401 expira a sessão do token usado', async () => {
    const { budget, expire } = setup(call => (call.path.startsWith('/v1/budgets') ? json(401, {}) : echo(call)))
    await waitFor(() => expect(budget().failed).toBe(true))
    expect(expire).toHaveBeenCalledExactlyOnceWith('token-a')
  })

  it('a troca rápida de mês aborta a leitura anterior e ignora a resposta atrasada', async () => {
    const { budget, rerender, calls } = setup()
    const late: (() => void)[] = []
    vi.mocked(globalThis.fetch).mockImplementation((input, init = {}) => {
      const path = input as string
      calls.push({ method: 'GET', path, headers: {}, body: undefined, init })
      if (asked(path) !== '2026-11') return Promise.resolve(answer(path))
      return new Promise(resolve => late.push(() => resolve(answer(path))))
    })
    rerender({ month: '2026-11', enabled: true })
    await waitFor(() => expect(late).toHaveLength(2))
    rerender({ month: '2026-10', enabled: true })
    await waitFor(() => expect(budget().month).toBe('2026-10'))
    expect(calls.filter(call => asked(call.path) === '2026-11').map(call => call.init.signal?.aborted)).toEqual([
      true,
      true,
    ])
    await act(async () => {
      late.forEach(release => release())
      await Promise.resolve()
    })
    expect(budget()).toMatchObject({ month: '2026-10', failed: false, loading: false })
  })

  it('para de atualizar quando a sessão acaba', async () => {
    const { budget, lifetime, calls } = setup()
    lifetime.abort()
    await waitFor(() => expect(calls).toHaveLength(2))
    await act(async () => Promise.resolve())
    expect(budget()).toMatchObject({ loading: true, view: undefined })
  })
})
