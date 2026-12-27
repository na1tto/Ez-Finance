import { useEffect, useRef, useState } from 'react'
import { authCallbackParams, clearAuthCallbackParams } from '../routes'
import type { AuthResult } from './useSession'
import { primary } from '../ui/classes'
import { AuthNotice } from './AuthNotice'

export function CallbackScreen({
  verify,
  message,
}: {
  verify: (tokenHash: string, type: string) => Promise<AuthResult>
  message: string
}) {
  const [callback] = useState(authCallbackParams)
  const { tokenHash, type } = callback
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AuthResult | null>(null)
  const flight = useRef(false)
  const confirmed = result?.kind === 'verified' && !result.neutral
  const eligible = Boolean(tokenHash && type === 'email')
  const error = result?.kind === 'error' ? result.message : message
  useEffect(clearAuthCallbackParams, [])

  async function submit() {
    if (flight.current) return
    flight.current = true
    setBusy(true)
    try {
      const outcome = await verify(tokenHash, type)
      setResult(outcome)
    } catch {
      setResult({
        kind: 'error',
        message: 'Não foi possível confirmar o e-mail. Verifique sua conexão e tente novamente.',
      })
    } finally {
      flight.current = false
      setBusy(false)
    }
  }

  if (confirmed)
    return (
      <AuthNotice
        key="confirmed"
        icon="check"
        titleId="confirmation-title"
        title="E-mail confirmado"
        back="Ir para entrada"
        opening
      >
        <p>Seu endereço foi confirmado. Entre para continuar.</p>
      </AuthNotice>
    )

  // O erro e o aviso de link inválido entram no lugar da explicação, que continua guardando o espaço.
  const replaced = Boolean(error) || !eligible
  return (
    <AuthNotice
      icon="mail"
      titleId="confirmation-title"
      title="Confirme seu e-mail"
      opening={false}
      action={
        <button
          type="button"
          className={`${primary} mt-2 px-6`}
          disabled={busy || !eligible}
          onClick={() => void submit()}
        >
          {busy ? 'Confirmando…' : 'Confirmar e-mail'}
        </button>
      }
    >
      <p className={replaced ? 'invisible' : ''} aria-hidden={replaced || undefined}>
        O link só será verificado quando você escolher confirmar. Se estiver inválido ou já tiver sido usado, solicite
        um novo e-mail.
      </p>
      {replaced && (
        <div className="grid content-center gap-2 text-(--text-danger)">
          {error && <p role="alert">{error}</p>}
          {!eligible && <p role="status">Link inválido. Solicite um novo e-mail de confirmação.</p>}
        </div>
      )}
    </AuthNotice>
  )
}
