import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { client, signupClient } from './client'
import { confirmationBlocker, exchangeConfirmation, isTransientAuthError, revokeLocalSession } from './sessionHelpers'
import { signUpWithConfirmation, type AuthResult } from './signup'

export type { AuthResult } from './signup'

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
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (signingOut.current) return
      if (suppressAuthEvent.current) return
      const previous = current.current
      if (event === 'PASSWORD_RECOVERY') session = null
      if (event === 'SIGNED_IN' && confirmationActive.current) return
      if (!session || previous?.session.user.id !== session.user.id) previous?.lifetime.abort()
      const next = !session
        ? null
        : previous && !previous.lifetime.signal.aborted
          ? { ...previous, session }
          : { session, lifetime: new AbortController(), epoch: ++epoch.current }
      current.current = next
      setIdentity(next)
      setInitialized(true)
    })
    return () => {
      subscription.unsubscribe()
      current.current?.lifetime.abort()
      current.current = null
    }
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
    const warning = await revokeLocalSession()
    signingOut.current = false
    setFailure([message, warning].filter(Boolean).join(' '))
    setInitialized(true)
  }, [])

  const expire = useCallback(
    (token: string) => {
      if (token === current.current?.session.access_token) void signOut('Sua sessão expirou. Entre novamente.')
    },
    [signOut],
  )

  const signUp = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!signupClient) return { kind: 'error', message: 'O cadastro local não está disponível.' }
    if (current.current?.session.user.id) {
      return { kind: 'error', message: 'Saia da conta atual antes de iniciar um novo cadastro.' }
    }
    return signUpWithConfirmation(email, password)
  }, [])

  const verify = useCallback(async (tokenHash: string, type: string): Promise<AuthResult> => {
    const blocked = await confirmationBlocker(tokenHash, type, Boolean(current.current))
    if (blocked) return blocked
    const revision = ++authRevision.current
    let confirmed = false
    try {
      confirmationActive.current = true
      suppressAuthEvent.current = true
      const session = await exchangeConfirmation(tokenHash, () => revision !== authRevision.current)
      if ('kind' in session) return session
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
        if (client && confirmed && !current.current) {
          try {
            const session = (await client.auth.getSession()).data.session
            if (session) {
              const next = { session, lifetime: new AbortController(), epoch: ++epoch.current }
              current.current = next
              setIdentity(next)
            }
          } catch {
            setFailure('O e-mail foi confirmado, mas não foi possível iniciar a sessão. Entre manualmente.')
          }
        }
      }
    }
  }, [])

  useEffect(() => {
    if (!client || !candidateLifetime || !tokenToVerify) return
    let obsolete = false
    setFailure('')
    void client.auth
      .getUser(tokenToVerify)
      .then(({ data, error }) => {
        if (obsolete || candidateLifetime.signal.aborted || tokenToVerify !== current.current?.session.access_token)
          return
        if (!error && data.user.id === current.current.session.user.id) {
          setVerified(candidateLifetime)
        } else if (error && isTransientAuthError(error)) {
          setFailure('Não foi possível verificar a sessão. Tente novamente.')
        } else {
          void signOut('Entre novamente para continuar.')
        }
      })
      .catch(() => {
        if (!obsolete && !candidateLifetime.signal.aborted)
          setFailure('Não foi possível verificar a sessão. Tente novamente.')
      })
    return () => {
      obsolete = true
    }
  }, [candidateLifetime, tokenToVerify, checking, signOut])

  return {
    identity: identity && verified === candidateLifetime ? identity : null,
    pending: !initialized || Boolean(identity && verified !== candidateLifetime && !failure),
    verifyingError: Boolean(identity && verified !== candidateLifetime && failure),
    failure,
    retry: () => {
      setFailure('')
      setChecking(value => value + 1)
    },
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
