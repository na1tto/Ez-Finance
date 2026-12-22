import { useEffect, useRef, useState } from 'react'
import { authCallbackParams, authLink, clearAuthCallbackParams } from '../routes'
import type { AuthResult } from './useSession'
import { authTitle, primary } from '../ui/classes'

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
  const heading = useRef<HTMLHeadingElement>(null)
  const confirmed = result?.kind === 'verified' && !result.neutral
  const eligible = Boolean(tokenHash && type === 'email')
  useEffect(() => {
    clearAuthCallbackParams()
    heading.current?.focus()
  }, [])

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

  return (
    <section aria-labelledby="confirmation-title">
      <h1 ref={heading} tabIndex={-1} id="confirmation-title" className={authTitle}>
        {confirmed ? 'E-mail confirmado' : 'Confirme seu e-mail'}
      </h1>
      {(result?.kind === 'error' || message) && (
        <p className="mt-4 rounded-lg bg-(--surface-danger) p-3 type-ui text-(--text-danger)" role="alert">
          {result?.kind === 'error' ? result.message : message}
        </p>
      )}
      {confirmed ? (
        <p className="mt-4 text-center type-ui text-(--text-body)">
          Seu endereço foi confirmado. Entre para continuar.
        </p>
      ) : (
        <p className="mt-4 text-center type-ui text-(--text-body)">
          O link só será verificado quando você escolher confirmar. Se estiver inválido ou já tiver sido usado, solicite
          um novo e-mail.
        </p>
      )}
      {!confirmed && (
        <button
          type="button"
          className={`${primary} mt-4 w-full`}
          disabled={busy || !eligible}
          onClick={() => void submit()}
        >
          {busy ? 'Confirmando…' : 'Confirmar e-mail'}
        </button>
      )}
      {confirmed && (
        <a
          className="mt-4 flex min-h-11 items-center justify-center font-bold text-(--text-link)"
          href={authLink(false)}
        >
          Ir para entrada
        </a>
      )}
      {!tokenHash || type !== 'email' ? (
        <p className="mt-3 text-center type-ui text-(--text-danger)" role="status">
          Link inválido. Solicite um novo e-mail de confirmação.
        </p>
      ) : null}
    </section>
  )
}
