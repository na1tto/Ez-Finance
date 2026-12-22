// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { resolveConfig } from 'vite'
import { describe, expect, it, vi } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const jwt = (payload: object) => `header.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.assinatura`

function build(key: string, command: 'build' | 'serve' = 'build') {
  vi.stubEnv('VITE_SUPABASE_PUBLIC_KEY', key)
  return resolveConfig({ root, logLevel: 'silent' }, command, 'production')
}

describe('chave do Supabase no build', () => {
  it.each([
    ['secreta', 'sb_secret_valor-que-nao-pode-vazar'],
    ['secreta com espaços', '  sb_secret_valor-que-nao-pode-vazar '],
    ['JWT service_role', jwt({ role: 'service_role' })],
    ['JWT sem role', jwt({ sub: 'x' })],
  ])('reprova chave %s sem imprimir o valor', async (_case, key) => {
    const failure = await build(key).then(
      () => '',
      (reason: unknown) => String(reason),
    )
    expect(failure).toContain('VITE_SUPABASE_PUBLIC_KEY')
    expect(failure).not.toContain(key.trim())
  })

  it.each([
    ['vazia', ''],
    ['publishable', 'sb_publishable_x'],
    ['JWT anon', jwt({ role: 'anon' })],
  ])('aceita chave %s', async (_case, key) => {
    await expect(build(key)).resolves.toBeDefined()
  })

  it('não interfere no servidor de desenvolvimento', async () => {
    await expect(build('sb_secret_x', 'serve')).resolves.toBeDefined()
  })
})

describe('CSP do servidor', () => {
  // `img-src`/`font-src 'self'` bloqueiam `data:`; nenhum asset pode ser embutido no bundle.
  it('não embute assets como data:', async () => {
    await expect(build('')).resolves.toMatchObject({ build: { assetsInlineLimit: 0 } })
  })
})
