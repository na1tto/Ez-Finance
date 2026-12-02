import { createClient, isAuthRetryableFetchError, type Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'

const url = import.meta.env.VITE_SUPABASE_URL
const publicKey = import.meta.env.VITE_SUPABASE_PUBLIC_KEY
const storageKey = 'ez-finance-local-auth-v1'

function configure() {
  if (!['http://127.0.0.1:55321', 'http://localhost:55321'].includes(url) || !publicKey || publicKey.startsWith('sb_secret_')) {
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
export { configurationError }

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
  const candidateLifetime = identity?.lifetime
  const session = identity?.session
  const tokenToVerify = candidateLifetime !== verified ? session?.access_token : undefined

  useEffect(() => {
    if (!client) return
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (signingOut.current) return
      const previous = current.current
      if (event === 'PASSWORD_RECOVERY') session = null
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
      const { error } = await client!.auth.signInWithPassword({ email: email.trim(), password })
      if (!error) return ''
      return error.code === 'invalid_credentials' || error.code === 'email_not_confirmed'
        ? 'Não foi possível entrar. Confira o email e a senha da conta de teste.'
        : 'O serviço de entrada está indisponível. Tente novamente.'
    },
    signOut,
    expire,
  }
}
