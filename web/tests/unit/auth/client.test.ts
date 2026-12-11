import { beforeEach, describe, expect, it, vi } from 'vitest'
import { including } from '../support/matchers'

const createClient = vi.hoisted(() => vi.fn(() => ({ auth: {} })))
vi.mock('@supabase/supabase-js', () => ({ createClient }))

const jwt = (payload: object) => `header.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.signature`

async function load(env: Record<string, string>) {
  vi.resetModules()
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  return import('../../../src/auth/client')
}

describe('configuração do cliente do Auth', () => {
  beforeEach(() => createClient.mockClear())

  it('aceita a chave publishable do Supabase local e cria os dois clientes', async () => {
    const module = await load({
      VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
      VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x',
    })
    expect(module.configurationError).toBeUndefined()
    expect(module.client).toBeDefined()
    expect(module.signupClient).toBeDefined()
    expect(createClient).toHaveBeenCalledTimes(2)
    expect(createClient).toHaveBeenCalledWith(
      'http://127.0.0.1:55321',
      'sb_publishable_x',
      including({ auth: including({ storageKey: 'ez-finance-local-auth-v1' }) }),
    )
  })

  it('aceita a chave anon legada (JWT com role anon)', async () => {
    const module = await load({
      VITE_SUPABASE_URL: 'http://localhost:55321',
      VITE_SUPABASE_PUBLIC_KEY: jwt({ role: 'anon' }),
    })
    expect(module.configurationError).toBeUndefined()
  })

  it.each([
    [
      'URL fora da allowlist',
      { VITE_SUPABASE_URL: 'https://projeto.supabase.co', VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x' },
    ],
    ['chave ausente', { VITE_SUPABASE_URL: 'http://127.0.0.1:55321', VITE_SUPABASE_PUBLIC_KEY: '' }],
    ['chave secreta', { VITE_SUPABASE_URL: 'http://127.0.0.1:55321', VITE_SUPABASE_PUBLIC_KEY: 'sb_secret_x' }],
    [
      'Auth de teste fora do modo de teste',
      { VITE_SUPABASE_URL: 'http://127.0.0.1:57321', VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x' },
    ],
  ])('recusa %s sem criar cliente', async (_case, env) => {
    const module = await load(env)
    expect(module.configurationError).toBe('Configure a URL e a chave pública do Supabase local. Consulte o README.')
    expect(module.client).toBeUndefined()
    expect(module.signupClient).toBeNull()
    expect(createClient).not.toHaveBeenCalled()
  })

  it.each([
    ['service_role', jwt({ role: 'service_role' })],
    ['JWT ilegível', 'nao-e-jwt'],
  ])('recusa chave privilegiada ou inválida (%s)', async (_case, key) => {
    const module = await load({ VITE_SUPABASE_URL: 'http://127.0.0.1:55321', VITE_SUPABASE_PUBLIC_KEY: key })
    expect(module.configurationError).toBe('Use somente a chave pública (publishable ou anon) do Supabase local.')
  })

  it('aceita o Auth isolado de teste só em desenvolvimento com o modo de teste ligado', async () => {
    const module = await load({
      VITE_SUPABASE_URL: 'http://127.0.0.1:57321',
      VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x',
      VITE_EZ_FINANCE_TEST_MODE: '1',
    })
    expect(module.configurationError).toBeUndefined()
  })

  describe('Auth hospedado', () => {
    const staging = 'https://agyurnhpfjfxzmcjbbys.supabase.co'
    const production = 'https://wyujvbmugndduhysglsu.supabase.co'

    it.each([staging, production])('aceita %s no build de produção com chave publishable', async url => {
      vi.stubEnv('PROD', true)
      vi.stubEnv('DEV', false)
      const module = await load({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x' })
      expect(module.configurationError).toBeUndefined()
      expect(createClient).toHaveBeenCalledWith(url, 'sb_publishable_x', expect.anything())
    })

    it.each([
      ['projeto fora da allowlist', 'https://outro.supabase.co', 'sb_publishable_x', true],
      ['projeto permitido em build de desenvolvimento', staging, 'sb_publishable_x', false],
      ['chave anon legada', staging, jwt({ role: 'anon' }), true],
      ['chave secreta', production, 'sb_secret_x', true],
      ['HTTP em vez de HTTPS', 'http://agyurnhpfjfxzmcjbbys.supabase.co', 'sb_publishable_x', true],
      ['caminho extra na URL', `${staging}/`, 'sb_publishable_x', true],
    ])('recusa %s', async (_case, url, key, prod) => {
      vi.stubEnv('PROD', prod)
      vi.stubEnv('DEV', !prod)
      const module = await load({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLIC_KEY: key })
      expect(module.configurationError).toBe('Configure a URL e a chave pública do Supabase local. Consulte o README.')
      expect(createClient).not.toHaveBeenCalled()
    })

    it('mantém o Supabase local aceito no build de produção', async () => {
      vi.stubEnv('PROD', true)
      vi.stubEnv('DEV', false)
      const module = await load({
        VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
        VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x',
      })
      expect(module.configurationError).toBeUndefined()
    })
  })

  it('explica quando o navegador bloqueia o armazenamento da sessão', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked')
    })
    const module = await load({
      VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
      VITE_SUPABASE_PUBLIC_KEY: 'sb_publishable_x',
    })
    expect(module.configurationError).toBe('O navegador bloqueou o armazenamento necessário para manter a sessão.')
  })
})
