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

function setup(handler: Parameters<typeof serveFetch>[0] = echo, initial = { month, enabled: true }) {
  const server = serveFetch(handler)
  const expire = vi.fn()
  const lifetime = new AbortController()
  const hook = renderHook(
    (props: typeof initial) => useBudget({ ...props, token: 'token-a', lifetime: lifetime.signal, expire }),
    { initialProps: initial },
  )
  return {
    ...server,
    expire,
    lifetime,
    rerender: hook.rerender,
    unmount: hook.unmount,
    budget: () => hook.result.current,
  }
}

// Segura as duas respostas até `release(rota)`, para o teste escolher a ordem de chegada.
function held() {
  const waiting: { path: string; resolve: (reply: Response) => void }[] = []
  const context = setup(({ path }) => new Promise(resolve => waiting.push({ path, resolve })))
  const release = (route: string, reply?: Response) =>
    act(async () => {
      const index = waiting.findIndex(({ path }) => path.startsWith(route))
      const [read] = index < 0 ? [] : waiting.splice(index, 1)
      if (!read) throw new Error(`Leitura não iniciada: ${route}`)
      read.resolve(reply ?? answer(read.path))
      await new Promise(resolve => setTimeout(resolve))
    })
  return { ...context, release }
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

  it.each([
    ['/v1/monthly', '/v1/budgets'],
    ['/v1/budgets', '/v1/monthly'],
  ])('401 em %s expira a sessão mesmo se a falha de %s chegou antes', async (unauthorized, broken) => {
    const { budget, expire, release } = held()
    await release(broken, json(503, {}))
    expect(budget().failed).toBe(true)
    expect(expire).not.toHaveBeenCalled()
    await release(unauthorized, json(401, {}))
    expect(expire).toHaveBeenCalledExactlyOnceWith('token-a')
  })

  it('a troca de mês aborta a leitura anterior e ignora a resposta atrasada', async () => {
    const { budget, rerender, calls, release } = held()
    rerender({ month: '2026-11', enabled: true })
    expect(calls.map(call => call.init.signal?.aborted)).toEqual([true, true])
    await release('/v1/monthly')
    await release('/v1/budgets')
    expect(budget()).toMatchObject({ loading: true, view: undefined })
    await waitFor(() => expect(calls).toHaveLength(4))
    await release('/v1/monthly')
    await release('/v1/budgets')
    expect(budget()).toMatchObject({ month: '2026-11', loading: false, failed: false })
  })

  it('fechar a área com a leitura em andamento a aborta e ignora a resposta atrasada', async () => {
    const { budget, rerender, calls, release, expire } = held()
    rerender({ month, enabled: false })
    expect(calls.map(call => call.init.signal?.aborted)).toEqual([true, true])
    await release('/v1/monthly')
    await release('/v1/budgets', json(401, {}))
    expect(budget()).toMatchObject({ loading: false, failed: false, view: undefined })
    expect(expire).not.toHaveBeenCalled()
  })

  it('desmontar com a leitura em andamento a aborta e ignora a resposta atrasada', async () => {
    const { unmount, calls, release, expire } = held()
    unmount()
    expect(calls.map(call => call.init.signal?.aborted)).toEqual([true, true])
    await release('/v1/monthly')
    await release('/v1/budgets', json(401, {}))
    expect(expire).not.toHaveBeenCalled()
  })

  describe('pausa ao folhear os meses', () => {
    beforeEach(
      () => void vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date(budgetNow) }),
    )
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    const months = (calls: Call[]) => calls.map(call => asked(call.path))

    it('só o mês em que a pessoa parou é lido, 400 ms depois, com o aviso de carregamento', async () => {
      const { budget, rerender, calls } = setup()
      expect(calls).toHaveLength(2)
      await wait(0)
      expect(budget().month).toBe(month)
      rerender({ month: '2026-11', enabled: true })
      expect(budget()).toMatchObject({ loading: true, view: undefined })
      await wait(399)
      rerender({ month: '2026-10', enabled: true })
      await wait(399)
      expect(budget()).toMatchObject({ loading: true, view: undefined })
      expect(calls).toHaveLength(2)
      await wait(1)
      expect(months(calls)).toEqual([month, month, '2026-10', '2026-10'])
      expect(budget()).toMatchObject({ month: '2026-10', loading: false })
    })

    it('recarregar durante a pausa lê na hora, uma vez', async () => {
      const { budget, rerender, calls } = setup()
      await wait(0)
      rerender({ month: '2026-11', enabled: true })
      act(() => budget().reload())
      expect(months(calls)).toEqual([month, month, '2026-11', '2026-11'])
      await wait(400)
      expect(calls).toHaveLength(4)
    })

    it('reabrir a área em outro mês lê na hora', async () => {
      const { rerender, calls } = setup()
      await wait(0)
      rerender({ month, enabled: false })
      rerender({ month: '2026-11', enabled: false })
      rerender({ month: '2026-11', enabled: true })
      expect(months(calls)).toEqual([month, month, '2026-11', '2026-11'])
    })

    it('fechar a área durante a pausa cancela a leitura', async () => {
      const { rerender, calls } = setup()
      await wait(0)
      rerender({ month: '2026-11', enabled: true })
      rerender({ month: '2026-11', enabled: false })
      await wait(400)
      expect(calls).toHaveLength(2)
    })
  })

  it('para de atualizar quando a sessão acaba', async () => {
    const { budget, lifetime, calls } = setup()
    lifetime.abort()
    await waitFor(() => expect(calls).toHaveLength(2))
    await act(async () => Promise.resolve())
    expect(budget()).toMatchObject({ loading: true, view: undefined })
  })
})

describe('useBudget depois de salvar', () => {
  it('guarda o que foi salvo até uma leitura chegar, e só para o mês da gravação', async () => {
    const state = { fail: false }
    const { budget, rerender } = setup(call => (state.fail ? json(503, {}) : echo(call)))
    await waitFor(() => expect(budget().loading).toBe(false))
    state.fail = true
    act(() => budget().reload('Limite salvo.'))
    await waitFor(() => expect(budget().stale).toBe(true))
    expect(budget().wrote).toBe('Limite salvo.')
    act(() => budget().reload())
    await waitFor(() => expect(budget().stale).toBe(true))
    expect(budget().wrote).toBe('Limite salvo.')
    rerender({ month: '2026-11', enabled: true })
    expect(budget().wrote).toBeUndefined()
    rerender({ month, enabled: true })
    state.fail = false
    act(() => budget().reload())
    await waitFor(() => expect(budget().loading).toBe(false))
    expect(budget().wrote).toBeUndefined()
  })
})
