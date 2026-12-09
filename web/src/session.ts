import { createClient, isAuthRetryableFetchError, type Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'

const url = import.meta.env.VITE_SUPABASE_URL
const publicKey = import.meta.env.VITE_SUPABASE_PUBLIC_KEY
const storageKey = 'ez-finance-local-auth-v1'

function configure() {
  const localTestAuth = import.meta.env.DEV && import.meta.env.VITE_EZ_FINANCE_TEST_MODE === '1' && url === 'http://127.0.0.1:57321'
  if ((!['http://127.0.0.1:55321', 'http://localhost:55321'].includes(url) && !localTestAuth) || !publicKey || publicKey.startsWith('sb_secret_')) {
    return { error: 'Configure a URL e a chave pública do Supabase local. Consulte o README.' }
  }
  // Reject privileged legacy JWT keys as well as modern secret keys.
  if (!publicKey.startsWith('sb_publishable_')) {
    try {
      if (JSON.parse(atob(publicKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role !== 'anon') throw new Error()
    } catch { return { error: 'Use somente a chave pública (publishable ou anon) do Supabase local.' } }
  }
  try {
    localStorage.setItem(`${storageKey}-check`, '1')
    localStorage.removeItem(`${storageKey}-check`)
    return { client: createClient(url, publicKey, {
      auth: { storageKey, storage: localStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
    }) }
  } catch { return { error: 'O navegador bloqueou o armazenamento necessário para manter a sessão.' } }
}

const { client, error: configurationError } = configure()
const signupClient = client && url && publicKey ? createClient(url, publicKey, {
  auth: { storageKey: `${storageKey}-signup`, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
}) : null
export { configurationError }

export type AuthResult = { kind: 'verified'; neutral?: boolean } | { kind: 'error'; message: string }

type Identity = { session: Session; lifetime: AbortController; epoch: number }

export function useSession() {
  const [identity, setIdentity] = useState<Identity | null>(null)
  const current = useRef<Identity | null>(null)
  const epoch = useRef(0)
  const signingOut = useRef(false)
  const [initialized, setInitialized] = useState(false)
  const [verified, setVerified] = useState<AbortController | null>(null)
  const [failure, setFailure] = useState('')
  const [checking, setChecking] = useState(0)
  const authRevision = useRef(0)
  const suppressAuthEvent = useRef(false)
  const confirmationActive = useRef(false)
  const candidateLifetime = identity?.lifetime
  const session = identity?.session
  const tokenToVerify = candidateLifetime !== verified ? session?.access_token : undefined

  useEffect(() => {
    if (!client) return
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (signingOut.current) return
      if (suppressAuthEvent.current) return
      const previous = current.current
      if (event === 'PASSWORD_RECOVERY') session = null
      if (event === 'SIGNED_IN' && confirmationActive.current) return
      if (!session || previous?.session.user.id !== session.user.id) previous?.lifetime.abort()
      const next = !session ? null : previous && !previous.lifetime.signal.aborted
        ? { ...previous, session }
        : { session, lifetime: new AbortController(), epoch: ++epoch.current }
      current.current = next
      setIdentity(next)
      setInitialized(true)
    })
    return () => { subscription.unsubscribe(); current.current?.lifetime.abort(); current.current = null }
  }, [])

  const signOut = useCallback(async (message = '') => {
    if (!client || signingOut.current) return
    signingOut.current = true
    current.current?.lifetime.abort()
    current.current = null
    setIdentity(null)
    setVerified(null)
    setFailure('')
    setInitialized(false)
    let warning = ''
    try {
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) warning = 'A revogação remota não foi confirmada.'
    } catch { warning = 'A revogação remota não foi confirmada.' }
    finally {
      try { localStorage.removeItem(storageKey) } catch { warning = 'O navegador não permitiu limpar o armazenamento.' }
      signingOut.current = false
      setFailure([message, warning].filter(Boolean).join(' '))
      setInitialized(true)
    }
  }, [])

  const expire = useCallback((token: string) => {
    if (token === current.current?.session.access_token) void signOut('Sua sessão expirou. Entre novamente.')
  }, [signOut])

  const signUp = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!signupClient) return { kind: 'error', message: 'O cadastro local não está disponível.' }
    const previousId = current.current?.session.user.id
    if (previousId) {
      return { kind: 'error', message: 'Saia da conta atual antes de iniciar um novo cadastro.' }
    }
    try {
      const { data, error } = await signupClient.auth.signUp({
        email: email.trim(), password,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      })
      if (error) {
        if (error.code === 'user_already_exists' || error.code === 'email_exists') return { kind: 'verified', neutral: true }
        return { kind: 'error', message: error.code === 'weak_password'
          ? 'A senha não atende aos requisitos configurados. Use 8 ou mais caracteres, com maiúscula, minúscula, número e símbolo.'
          : 'Não foi possível concluir o cadastro. Verifique os dados e tente novamente.' }
      }
      if (data.session) {
        await signupClient.auth.signOut({ scope: 'local' })
        return { kind: 'error', message: 'O provedor concluiu o cadastro sem exigir confirmação. O acesso foi bloqueado; revise a configuração local de confirmação.' }
      }
      return { kind: 'verified', neutral: true }
    } catch {
      return { kind: 'error', message: 'Não foi possível concluir o cadastro. Verifique sua conexão e tente novamente.' }
    }
  }, [])

  const verify = useCallback(async (tokenHash: string, type: string): Promise<AuthResult> => {
    if (!client || type !== 'email' || !tokenHash) return { kind: 'error', message: 'O link de confirmação é inválido ou expirou.' }
    if (current.current) return { kind: 'error', message: 'Saia da conta atual antes de confirmar outro endereço.' }
    await client.auth.getSession()
    const saved = localStorage.getItem(storageKey)
    if (saved) return { kind: 'error', message: 'Há uma sessão anterior neste navegador. Saia antes de confirmar outro endereço; nenhum usuário será substituído.' }
    const revision = ++authRevision.current
    let confirmed = false
    try {
      confirmationActive.current = true
      suppressAuthEvent.current = true
      const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
      if (error || !data.user || revision !== authRevision.current) return { kind: 'error', message: 'O link é inválido, expirou ou já foi utilizado. Solicite uma nova confirmação.' }
      const session = data.session ?? (await client.auth.getSession()).data.session
      if (!session || session.user.id !== data.user.id) return { kind: 'error', message: 'O e-mail foi confirmado, mas a sessão não corresponde ao endereço confirmado. Entre manualmente.' }
      confirmed = true
      setFailure('')
      const next = { session, lifetime: new AbortController(), epoch: ++epoch.current }
      current.current = next
      setIdentity(next)
      setInitialized(true)
      return { kind: 'verified' }
    } catch {
      return { kind: 'error', message: 'Não foi possível confirmar o e-mail. Verifique sua conexão e tente novamente.' }
    } finally {
      if (suppressAuthEvent.current) {
        suppressAuthEvent.current = false
        confirmationActive.current = false
        if (confirmed && !current.current) {
          try {
            const session = (await client.auth.getSession()).data.session
            if (session) {
              const next = { session, lifetime: new AbortController(), epoch: ++epoch.current }
              current.current = next
              setIdentity(next)
            }
          } catch { setFailure('O e-mail foi confirmado, mas não foi possível iniciar a sessão. Entre manualmente.') }
        }
      }
    }
  }, [])

  useEffect(() => {
    if (!client || !candidateLifetime || !tokenToVerify) return
    let obsolete = false
    setFailure('')
    void client.auth.getUser(tokenToVerify).then(({ data, error }) => {
      if (obsolete || candidateLifetime.signal.aborted || tokenToVerify !== current.current?.session.access_token) return
      if (!error && data.user?.id === current.current?.session.user.id && data.user) {
        setVerified(candidateLifetime)
      } else if (error && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500 || !error.status || error.status === 429)) {
        setFailure('Não foi possível verificar a sessão. Tente novamente.')
      } else {
        void signOut('Entre novamente para continuar.')
      }
    }).catch(() => {
      if (!obsolete && !candidateLifetime.signal.aborted) setFailure('Não foi possível verificar a sessão. Tente novamente.')
    })
    return () => { obsolete = true }
  }, [candidateLifetime, tokenToVerify, checking, signOut])

  return {
    identity: identity && verified === candidateLifetime ? identity : null,
    pending: !initialized || Boolean(identity && verified !== candidateLifetime && !failure),
    verifyingError: Boolean(identity && verified !== candidateLifetime && failure),
    failure,
    retry: () => { setFailure(''); setChecking(value => value + 1) },
    signIn: async (email: string, password: string) => {
      setFailure('')
      if (!client) return 'O serviço de entrada está indisponível. Tente novamente.'
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      if (!error) return ''
      return error.code === 'invalid_credentials' || error.code === 'email_not_confirmed'
        ? 'Não foi possível entrar. Confira o email e a senha da conta de teste.'
        : 'O serviço de entrada está indisponível. Tente novamente.'
    },
    signUp,
    verify,
    signOut,
    expire,
  }
}
