import { isAuthRetryableFetchError, type AuthError, type Session } from '@supabase/supabase-js'
import { client, storageKey } from './client'
import type { AuthResult } from './signup'

type Failure = Extract<AuthResult, { kind: 'error' }>

const fail = (message: string): Failure => ({ kind: 'error', message })

/** Encerra a sessão local e limpa o armazenamento; devolve o aviso (vazio se tudo deu certo). */
export async function revokeLocalSession(): Promise<string> {
  let warning = ''
  try {
    const { error } = (await client?.auth.signOut({ scope: 'local' })) ?? {}
    if (error) warning = 'A revogação remota não foi confirmada.'
  } catch {
    warning = 'A revogação remota não foi confirmada.'
  }
  try {
    localStorage.removeItem(storageKey)
  } catch {
    warning = 'O navegador não permitiu limpar o armazenamento.'
  }
  return warning
}

/** Falha de rede, limite ou servidor: a sessão pode ser válida, então vale tentar de novo. */
export function isTransientAuthError(error: AuthError): boolean {
  return isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500 || !error.status || error.status === 429
}

/** Recusa a confirmação antes de chamar o Auth; devolve o motivo, ou `null` se pode seguir. */
export async function confirmationBlocker(tokenHash: string, type: string, signedIn: boolean): Promise<Failure | null> {
  if (!client || type !== 'email' || !tokenHash) return fail('O link de confirmação é inválido ou expirou.')
  if (signedIn) return fail('Saia da conta atual antes de confirmar outro endereço.')
  await client.auth.getSession()
  if (!localStorage.getItem(storageKey)) return null
  return fail(
    'Há uma sessão anterior neste navegador. Saia antes de confirmar outro endereço; nenhum usuário será substituído.',
  )
}

/** Troca o token do link por uma sessão; `stale()` diz se outra confirmação começou no meio. */
export async function exchangeConfirmation(tokenHash: string, stale: () => boolean): Promise<Session | Failure> {
  if (!client) return fail('O link de confirmação é inválido ou expirou.')
  const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' })
  if (error || !data.user || stale())
    return fail('O link é inválido, expirou ou já foi utilizado. Solicite uma nova confirmação.')
  const session = data.session ?? (await client.auth.getSession()).data.session
  if (!session || session.user.id !== data.user.id)
    return fail('O e-mail foi confirmado, mas a sessão não corresponde ao endereço confirmado. Entre manualmente.')
  return session
}
