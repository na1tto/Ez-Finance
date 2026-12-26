import { vi } from 'vitest'

export type Call = { method: string; path: string; headers: Record<string, string>; body: unknown; init: RequestInit }
type Reply = Response | Error | ((call: Call) => Response | Error)

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** 429 da API: recusado antes de ler o corpo, com Retry-After opcional. */
export const limited = (retryAfter?: string) =>
  new Response(JSON.stringify({ code: 'rate_limited' }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(retryAfter === undefined ? {} : { 'Retry-After': retryAfter }),
    },
  })

/** Resposta que nunca chega ao navegador (ex.: conexão perdida depois do commit no servidor). */
export const lost = () => new TypeError('Failed to fetch')

// Substitui o fetch global por um servidor falso: cada chamada é registrada e respondida pelo handler.
// Um handler que devolve Promise segura a resposta até o teste resolvê-la.
export function serveFetch(handler: (call: Call) => Response | Error | Promise<Response>) {
  const { calls } = stubFetch()
  const queue = vi.mocked(globalThis.fetch)
  queue.mockImplementation((input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = describe(input, init)
    calls.push(call)
    const reply = handler(call)
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply)
  })
  return { calls }
}

function describe(input: RequestInfo | URL, init: RequestInit): Call {
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    'http://localhost',
  )
  const headers = Object.fromEntries(new Headers(init.headers).entries())
  const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
  return { method: init.method ?? 'GET', path: url.pathname + url.search, headers, body, init }
}

// Substitui o fetch global por uma fila de respostas e registra cada chamada.
export function stubFetch(...replies: Reply[]) {
  const calls: Call[] = []
  const queue = [...replies]
  const fetch = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = describe(input, init)
    calls.push(call)
    const next = queue.shift()
    if (!next) return Promise.reject(new Error(`Chamada inesperada: ${call.method} ${call.path}`))
    const reply = typeof next === 'function' ? next(call) : next
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply)
  })
  vi.stubGlobal('fetch', fetch)
  return { calls, fetch, push: (...more: Reply[]) => queue.push(...more) }
}
