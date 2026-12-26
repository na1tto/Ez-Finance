import { useRef, useState, type SubmitEvent } from 'react'
import { authLink } from '../routes'
import type { AuthResult } from './useSession'
import { authTitle, field, label, primary } from '../ui/classes'
import { ConfirmationSent } from './ConfirmationSent'
import { PasswordChecklist } from './PasswordChecklist'
import { passwordRequirements } from './passwordPolicy'

const controlLayout = 'mt-4 grid min-w-0 gap-4'

export function AccessScreen({
  signup,
  onSwitch,
  signIn,
  signUp,
  message,
}: {
  signup: boolean
  onSwitch: (signup: boolean) => void
  signIn: (email: string, password: string) => Promise<string>
  signUp: (email: string, password: string) => Promise<AuthResult>
  message: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [signupNotice, setSignupNotice] = useState('')
  const [password, setPassword] = useState('')
  const [confirmationPassword, setConfirmationPassword] = useState('')
  const flight = useRef(false)

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (name: string) => {
      const value = data.get(name)
      return typeof value === 'string' ? value : ''
    }
    const rawPassword = text('password')
    if (signup && (rawPassword !== text('confirmation-password') || !passwordRequirements(rawPassword))) {
      setError(
        rawPassword !== text('confirmation-password')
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
        const outcome = await signUp(text('email'), rawPassword)
        if (outcome.kind === 'error') setError(outcome.message)
        else if (outcome.neutral) {
          setConfirmationEmail('')
          setSignupNotice('Se os dados corresponderem a um cadastro elegível, você receberá instruções para continuar.')
          setConfirmation(true)
          setPassword('')
          setConfirmationPassword('')
        } else {
          setConfirmationEmail(text('email').trim())
          setSignupNotice('')
          setConfirmation(true)
          setPassword('')
          setConfirmationPassword('')
        }
      } else setError(await signIn(text('email'), rawPassword))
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

  if (confirmation) return <ConfirmationSent notice={signupNotice} email={confirmationEmail} />

  const passwordInvalid = signup && password.length > 0 && !passwordRequirements(password)
  const matchError =
    signup && confirmationPassword.length > 0 && password !== confirmationPassword ? 'As senhas não coincidem.' : ''
  const submitDisabled = busy || (signup && (!passwordRequirements(password) || password !== confirmationPassword))

  return (
    <section aria-labelledby="access-title">
      <h1 id="access-title" tabIndex={-1} className={authTitle}>
        {signup ? 'Crie sua conta' : 'Entre na sua conta'}
      </h1>
      {signup && (
        <p className="mt-2 text-center text-balance type-ui text-(--text-body)">
          Veja todo o seu dinheiro em um só lugar.
        </p>
      )}
      {(error || (!signup && message)) && (
        <p className="mt-4 rounded-lg bg-(--surface-danger) p-3 type-ui text-(--text-danger)" role="alert">
          {error || message}
        </p>
      )}
      <form className={controlLayout} onSubmit={event => void submit(event)} aria-busy={busy}>
        <fieldset className="grid min-w-0 gap-4" disabled={busy} aria-label="Credenciais da conta">
          <label className={`${label} text-(--text-body)`}>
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
          <label className={`${label} text-(--text-body)`}>
            Senha
            <input
              className={field}
              name="password"
              type="password"
              autoComplete={signup ? 'new-password' : 'current-password'}
              value={signup ? password : undefined}
              onChange={signup ? event => setPassword(event.target.value) : undefined}
              required
              aria-invalid={passwordInvalid || undefined}
              aria-describedby={signup ? 'password-guidance' : undefined}
            />
          </label>
          {signup && (
            <>
              <PasswordChecklist id="password-guidance" password={password} />
              <label className={`${label} text-(--text-body)`}>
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
                <p id="password-match" className="type-micro text-(--text-danger)" role="status">
                  {matchError}
                </p>
              )}
            </>
          )}
        </fieldset>
        <button className={primary} type="submit" disabled={submitDisabled}>
          {busy ? (signup ? 'Criando conta…' : 'Entrando…') : signup ? 'Criar conta' : 'Entrar'}
        </button>
      </form>
      <div className="mt-4 flex items-center gap-3 type-micro text-(--text-muted)" aria-hidden="true">
        <span className="h-px flex-1 bg-(--border-subtle)" />
        ou
        <span className="h-px flex-1 bg-(--border-subtle)" />
      </div>
      <button
        type="button"
        disabled
        aria-describedby="google-availability"
        className="mt-4 min-h-11 w-full cursor-not-allowed rounded-full bg-(--surface-disabled) px-2 py-2 type-ui font-bold text-(--text-muted)"
      >
        <span className="me-2" aria-hidden="true">
          G
        </span>
        Continuar com Google
      </button>
      <p id="google-availability" className="mt-2 text-center type-micro text-(--text-muted)">
        Em breve
      </p>
      <p className="mt-2 text-center type-ui text-(--text-body)">
        {signup ? 'Já tem conta? ' : 'Ainda não tem conta? '}
        <a
          href={authLink(!signup)}
          className="inline-flex min-h-11 items-center font-bold text-(--text-link)"
          aria-disabled={busy || undefined}
          onClick={event => {
            // Abrir em outra aba continua sendo do navegador.
            if (event.ctrlKey || event.metaKey || event.shiftKey) return
            event.preventDefault()
            if (!flight.current) onSwitch(!signup)
          }}
        >
          {signup ? 'Entrar' : 'Criar conta'}
        </a>
      </p>
    </section>
  )
}
