import { useRef, useState, type FormEvent } from 'react'
import { authLink, isSignupRequested } from '../routes'
import type { AuthResult } from './useSession'
import { authTitle, field, label, primary } from '../ui/classes'
import { passwordRequirements } from './passwordPolicy'

const controlLayout = 'mt-5 grid min-w-0 gap-4 sm:mt-6 sm:gap-5'

export function AccessScreen({
  signIn,
  signUp,
  message,
}: {
  signIn: (email: string, password: string) => Promise<string>
  signUp: (email: string, password: string) => Promise<AuthResult>
  message: string
}) {
  const signup = isSignupRequested()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [signupNotice, setSignupNotice] = useState('')
  const [password, setPassword] = useState('')
  const [confirmationPassword, setConfirmationPassword] = useState('')
  const flight = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const rawPassword = String(data.get('password') ?? '')
    if (
      signup &&
      (rawPassword !== String(data.get('confirmation-password') ?? '') || !passwordRequirements(rawPassword))
    ) {
      setError(
        rawPassword !== String(data.get('confirmation-password') ?? '')
          ? 'As senhas não coincidem.'
          : 'A senha deve ter ao menos 8 caracteres e incluir letra maiúscula, minúscula, número e símbolo.',
      )
      return
    }
    flight.current = true
    setBusy(true)
    setError('')
    try {
      if (signup) {
        const outcome = await signUp(String(data.get('email')), rawPassword)
        if (outcome.kind === 'error') setError(outcome.message)
        else if (outcome.neutral) {
          setConfirmationEmail('')
          setSignupNotice('Se os dados corresponderem a um cadastro elegível, você receberá instruções para continuar.')
          setConfirmation(true)
          setPassword('')
          setConfirmationPassword('')
        } else {
          setConfirmationEmail(String(data.get('email')).trim())
          setSignupNotice('')
          setConfirmation(true)
          setPassword('')
          setConfirmationPassword('')
        }
      } else setError(await signIn(String(data.get('email')), rawPassword))
    } catch {
      setError(
        signup
          ? 'Não foi possível concluir o cadastro. Tente novamente.'
          : 'O serviço de entrada está indisponível. Tente novamente.',
      )
    } finally {
      if (!signup) (form.elements.namedItem('password') as HTMLInputElement).value = ''
      flight.current = false
      setBusy(false)
    }
  }

  if (confirmation)
    return (
      <section aria-labelledby="confirmation-sent-title">
        <h1 id="confirmation-sent-title" className={authTitle}>
          Verifique seu e-mail
        </h1>
        <p className="mt-5 text-sm text-(--body-ink)" role="status">
          {signupNotice || (
            <>
              Se o cadastro puder ser concluído, enviaremos instruções
              {confirmationEmail ? (
                <>
                  {' '}
                  para <span className="[overflow-wrap:anywhere]">{confirmationEmail}</span>
                </>
              ) : null}
              . Confirme pelo link recebido e volte para entrar.
            </>
          )}
        </p>
        <a className="mt-5 inline-flex min-h-11 items-center font-bold text-(--link)" href={authLink(false)}>
          Voltar para entrar
        </a>
      </section>
    )

  const passwordError =
    signup && password.length > 0 && !passwordRequirements(password)
      ? 'Use 8 ou mais caracteres, com maiúscula, minúscula, número e símbolo.'
      : ''
  const matchError =
    signup && confirmationPassword.length > 0 && password !== confirmationPassword ? 'As senhas não coincidem.' : ''
  const submitDisabled = busy || (signup && (!passwordRequirements(password) || password !== confirmationPassword))

  return (
    <section aria-labelledby="access-title">
      <h1 id="access-title" className={authTitle}>
        {signup ? 'Crie sua conta' : 'Entre na sua conta'}
      </h1>
      {(error || (!signup && message)) && (
        <p className="mt-5 rounded-lg bg-(--error-paper) p-3 text-sm text-(--error-text)" role="alert">
          {error || message}
        </p>
      )}
      <form className={controlLayout} onSubmit={submit} aria-busy={busy}>
        <fieldset className="grid min-w-0 gap-4 sm:gap-5" disabled={busy} aria-label="Credenciais da conta">
          <label className={`${label} text-(--body-ink)`}>
            Email
            <input
              className={field}
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              placeholder="voce@exemplo.com"
              required
            />
          </label>
          <label className={`${label} text-(--body-ink)`}>
            Senha
            <input
              className={field}
              name="password"
              type="password"
              autoComplete={signup ? 'new-password' : 'current-password'}
              value={signup ? password : undefined}
              onChange={signup ? event => setPassword(event.target.value) : undefined}
              required
              aria-invalid={Boolean(passwordError) || undefined}
              aria-describedby={passwordError ? 'password-guidance' : undefined}
            />
          </label>
          {signup && (
            <>
              <p id="password-guidance" className="text-xs text-(--muted)" aria-live="polite">
                {passwordError || 'Use ao menos 8 caracteres, com maiúscula, minúscula, número e símbolo.'}
              </p>
              <label className={`${label} text-(--body-ink)`}>
                Confirme a senha
                <input
                  className={field}
                  name="confirmation-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmationPassword}
                  onChange={event => setConfirmationPassword(event.target.value)}
                  required
                  aria-invalid={Boolean(matchError) || undefined}
                  aria-describedby={matchError ? 'password-match' : undefined}
                />
              </label>
              {matchError && (
                <p id="password-match" className="text-xs text-(--error-text)" role="status">
                  {matchError}
                </p>
              )}
            </>
          )}
        </fieldset>
        <button className={`${primary} min-h-12`} type="submit" disabled={submitDisabled}>
          {busy ? (signup ? 'Criando conta…' : 'Entrando…') : signup ? 'Criar conta' : 'Entrar'}
        </button>
      </form>
      <div className="mt-4 flex items-center gap-3 text-xs text-(--muted) sm:mt-5" aria-hidden="true">
        <span className="h-px flex-1 bg-(--line)" />
        ou
        <span className="h-px flex-1 bg-(--line)" />
      </div>
      <button
        type="button"
        disabled
        aria-describedby="google-availability"
        className="mt-1 min-h-12 w-full cursor-not-allowed rounded-xs bg-(--line) px-2 py-2 text-sm font-bold text-(--muted)"
      >
        <span className="me-2" aria-hidden="true">
          G
        </span>
        Continuar com Google
      </button>
      <p id="google-availability" className="mt-1.5 text-center text-xs text-(--muted)">
        Em breve
      </p>
      <p className="mt-4 text-center text-sm text-(--balance) sm:mt-5">
        {signup ? 'Já tem conta? ' : 'Ainda não tem conta? '}
        <a
          href={authLink(!signup)}
          className="inline-flex min-h-11 items-center font-bold text-(--link)"
          aria-disabled={busy || undefined}
          onClick={event => {
            if (flight.current) event.preventDefault()
          }}
        >
          {signup ? 'Entrar' : 'Criar conta'}
        </a>
      </p>
    </section>
  )
}
