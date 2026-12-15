import { createClient } from '@supabase/supabase-js'
import * as v from 'valibot'

// O Vite tipa as variáveis VITE_* como any; aqui elas viram texto (vazio quando ausentes).
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const url = text(import.meta.env.VITE_SUPABASE_URL)
const publicKey = text(import.meta.env.VITE_SUPABASE_PUBLIC_KEY)
const JwtPayloadSchema = v.object({ role: v.literal('anon') })
export const storageKey = 'ez-finance-local-auth-v1'
// Projetos Supabase hospedados (staging e produção), aceitos só no build de produção e só com
// chave publishable. Trocar ou incluir um projeto exige um PR revisado (ver docs/contexto/CI.md).
export const hostedAuthUrls = ['https://agyurnhpfjfxzmcjbbys.supabase.co', 'https://wyujvbmugndduhysglsu.supabase.co']

function configure() {
  const localTestAuth =
    import.meta.env.DEV && import.meta.env.VITE_EZ_FINANCE_TEST_MODE === '1' && url === 'http://127.0.0.1:57321'
  const hostedAuth = import.meta.env.PROD && hostedAuthUrls.includes(url) && publicKey.startsWith('sb_publishable_')
  if (
    (!['http://127.0.0.1:55321', 'http://localhost:55321'].includes(url) && !localTestAuth && !hostedAuth) ||
    !publicKey ||
    publicKey.startsWith('sb_secret_')
  ) {
    return { error: 'Configure a URL e a chave pública do Supabase local. Consulte o README.' }
  }
  // Reject privileged legacy JWT keys as well as modern secret keys.
  if (!publicKey.startsWith('sb_publishable_')) {
    try {
      const payload: unknown = JSON.parse(atob((publicKey.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/')))
      if (!v.is(JwtPayloadSchema, payload)) throw new Error()
    } catch {
      return { error: 'Use somente a chave pública (publishable ou anon) do Supabase local.' }
    }
  }
  try {
    localStorage.setItem(`${storageKey}-check`, '1')
    localStorage.removeItem(`${storageKey}-check`)
    return {
      client: createClient(url, publicKey, {
        auth: {
          storageKey,
          storage: localStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
        global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
      }),
    }
  } catch {
    return { error: 'O navegador bloqueou o armazenamento necessário para manter a sessão.' }
  }
}

const { client, error: configurationError } = configure()
export const signupClient =
  client && url && publicKey
    ? createClient(url, publicKey, {
        auth: {
          storageKey: `${storageKey}-signup`,
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
      })
    : null
export { client, configurationError }
