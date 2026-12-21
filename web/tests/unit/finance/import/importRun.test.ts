import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../../src/finance/api'
import {
  maximumRateLimitWaits,
  rateLimitDelay,
  retryRateLimited,
  runImport,
  sleep,
  type PreviewRow,
  type Wait,
} from '../../../../src/finance/import/importRun'
import { expense } from '../../support/fixtures'

const row = (id: string): PreviewRow => ({
  ...expense,
  id,
  selected: true,
  existing: false,
  repeated: false,
})
const instant = () => vi.fn<Wait>(() => Promise.resolve())
const signal = () => new AbortController().signal

afterEach(() => {
  vi.useRealTimers()
})

describe('sleep', () => {
  it('resolve depois do tempo pedido', async () => {
    vi.useFakeTimers()
    let done = false
    void sleep(1000, signal()).then(() => (done = true))
    await vi.advanceTimersByTimeAsync(999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
  })

  it('aborto durante a espera resolve na hora e limpa o timer', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    let done = false
    void sleep(30_000, controller.signal).then(() => (done = true))
    expect(vi.getTimerCount()).toBe(1)
    controller.abort()
    await Promise.resolve()
    expect(done).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('sinal já abortado não agenda timer', async () => {
    vi.useFakeTimers()
    await sleep(5000, AbortSignal.abort())
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('rateLimitDelay', () => {
  it.each([
    [undefined, 1000],
    [1, 1000],
    [3, 3000],
    [30, 30_000],
    [120, 30_000],
  ])('Retry-After %s vira %i ms', (seconds, milliseconds) => {
    expect(rateLimitDelay(new ApiError(429, seconds))).toBe(milliseconds)
  })
})

describe('retryRateLimited', () => {
  it('espera o Retry-After e repete até dar certo', async () => {
    const wait = instant()
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new ApiError(429, 2))
      .mockRejectedValueOnce(new ApiError(429))
      .mockResolvedValueOnce('ok')
    await expect(retryRateLimited(attempt, signal(), wait)).resolves.toBe('ok')
    expect(attempt).toHaveBeenCalledTimes(3)
    expect(wait.mock.calls.map(([milliseconds]) => milliseconds)).toEqual([2000, 1000])
  })

  it('desiste depois de 5 esperas seguidas', async () => {
    const wait = instant()
    const limited = new ApiError(429, 1)
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(limited)
    await expect(retryRateLimited(attempt, signal(), wait)).rejects.toBe(limited)
    expect(wait).toHaveBeenCalledTimes(maximumRateLimitWaits)
    expect(attempt).toHaveBeenCalledTimes(maximumRateLimitWaits + 1)
  })

  it.each([new ApiError(503), new ApiError(400), new TypeError('offline')])('não repete %s', async reason => {
    const wait = instant()
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(reason)
    await expect(retryRateLimited(attempt, signal(), wait)).rejects.toBe(reason)
    expect(attempt).toHaveBeenCalledOnce()
    expect(wait).not.toHaveBeenCalled()
  })

  it('aborto durante a espera encerra sem nova requisição', async () => {
    const controller = new AbortController()
    const wait = vi.fn<Wait>(() => {
      controller.abort()
      return Promise.resolve()
    })
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(new ApiError(429, 5))
    await expect(retryRateLimited(attempt, controller.signal, wait)).rejects.toMatchObject({ status: 429 })
    expect(attempt).toHaveBeenCalledOnce()
  })

  it('sinal já abortado não espera', async () => {
    const wait = instant()
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(new ApiError(429))
    await expect(retryRateLimited(attempt, AbortSignal.abort(), wait)).rejects.toMatchObject({ status: 429 })
    expect(wait).not.toHaveBeenCalled()
  })

  it('com o sleep real, aborto durante a espera não dispara outra tentativa', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(new ApiError(429, 30))
    const running = retryRateLimited(attempt, controller.signal).catch((reason: unknown) => reason)
    await vi.advanceTimersByTimeAsync(10_000)
    controller.abort()
    await expect(running).resolves.toMatchObject({ status: 429 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(attempt).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('runImport com 429', () => {
  it('reenvia a mesma linha depois da espera e conclui', async () => {
    const wait = instant()
    const mark = vi.fn()
    const send = vi.fn<(item: { id: string }) => Promise<unknown>>()
    send.mockRejectedValueOnce(new ApiError(429, 4)).mockResolvedValue({})
    await expect(runImport([row('a'), row('b')], send, mark, signal(), wait)).resolves.toBe('done')
    expect(send.mock.calls.map(([item]) => item.id)).toEqual(['a', 'a', 'b'])
    expect(wait).toHaveBeenCalledExactlyOnceWith(4000, expect.any(AbortSignal))
    expect(mark.mock.calls).toEqual([
      ['a', 'created'],
      ['b', 'created'],
    ])
  })

  it('esgotadas as esperas, para sem marcar a linha', async () => {
    const wait = instant()
    const mark = vi.fn()
    const send = vi.fn<() => Promise<unknown>>().mockRejectedValue(new ApiError(429))
    await expect(runImport([row('a'), row('b')], send, mark, signal(), wait)).resolves.toBe('stopped')
    expect(send).toHaveBeenCalledTimes(maximumRateLimitWaits + 1)
    expect(mark).not.toHaveBeenCalled()
  })

  it('aborto durante a espera termina como aborted', async () => {
    const controller = new AbortController()
    const wait = vi.fn<Wait>(() => {
      controller.abort()
      return Promise.resolve()
    })
    const send = vi.fn<() => Promise<unknown>>().mockRejectedValue(new ApiError(429))
    await expect(runImport([row('a')], send, vi.fn(), controller.signal, wait)).resolves.toBe('aborted')
    expect(send).toHaveBeenCalledOnce()
  })
})
