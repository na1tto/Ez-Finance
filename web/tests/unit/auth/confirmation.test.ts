import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

// Usa o supabase-js de verdade (só o fetch é falso): prova que nada da confirmação fica persistido.
const user = { id: 'user-a', email: 'a@exemplo.test', aud: 'authenticated' }
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function confirm(logoutStatus: number) {
  vi.resetModules()
  vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:55321')
  vi.stubEnv('VITE_SUPABASE_PUBLIC_KEY', 'sb_publishable_x')
  localStorage.clear()
  const calls: string[] = []
  vi.stubGlobal('fetch', (input: string | URL) => {
    const path = new URL(input).pathname + new URL(input).search
    calls.push(path)
    if (path.startsWith('/auth/v1/verify'))
      return Promise.resolve(
        reply({ access_token: 'token-a', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user }),
      )
    if (path.startsWith('/auth/v1/logout')) return Promise.resolve(reply({}, logoutStatus))
    return Promise.resolve(reply(user))
  })
  const { useSession } = await import('../../../src/auth/useSession')
  const hook = renderHook(() => useSession())
  let outcome: unknown
  await act(async () => {
    outcome = await hook.result.current.verify('hash', 'email')
  })
  return { hook, outcome, calls }
}

describe('confirmação de e-mail com o cliente real do Auth', () => {
  it.each([
    ['revogada', 204],
    ['não revogada', 500],
  ])('confirma sem abrir nem guardar sessão (sessão temporária %s)', async (_case, status) => {
    const { hook, outcome, calls } = await confirm(status)
    expect(outcome).toEqual({ kind: 'verified' })
    expect(calls).toContain('/auth/v1/logout?scope=local')
    expect(Object.keys(localStorage)).toEqual([])
    expect(hook.result.current.identity).toBeNull()
  })
})
