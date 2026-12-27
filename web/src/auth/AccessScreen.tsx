import { useRef, useState, type SubmitEvent } from 'react'
import type { AuthResult } from './useSession'
import { primary, title } from '../ui/classes'
import { AccessTabs } from './AccessTabs'
import { AuthSwap } from './AuthSwap'
import { ConfirmationSent } from './ConfirmationSent'
import { EmailField } from './EmailField'
import { GoogleSoon } from './GoogleSoon'
import { PasswordChecklist } from './PasswordChecklist'
import { PasswordFields } from './PasswordFields'
import { passwordChecklist, passwordRequirements } from './passwordPolicy'

const entering = {
  title: 'Bom te ver de novo',
  intro: 'Entre para ver como está o seu mês.',
  action: 'Entrar',
  busy: 'Entrando…',
}
const creating = {
  title: 'Vamos começar',
  intro: 'Veja todo o seu dinheiro em um só lugar.',
  action: 'Criar conta',
  busy: 'Criando conta…',
}
const guidance = 'password-guidance'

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
  const [repeated, setRepeated] = useState('')
  const [shown, setShown] = useState(false)
  // Envios barrados por pendência: o primeiro já pinta o que falta, e cada um repete o alerta.
  const [attempts, setAttempts] = useState(0)
  const [missing, setMissing] = useState('')
  const [emailInvalid, setEmailInvalid] = useState(false)
  const flight = useRef(false)

  /** Diz o que falta para criar a conta e leva o foco ao primeiro campo a corrigir; `false` se nada falta. */
  function blocked(form: HTMLFormElement, rawPassword: string, rawRepeated: string) {
    const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement
    const emailOk = input('email').validity.valid
    const unmet = passwordChecklist(rawPassword, rawRepeated).filter(item => !item.met)
    if (emailOk && !unmet.length) return false
    const names = [...(emailOk ? [] : ['e-mail válido']), ...unmet.map(item => item.label.toLowerCase())]
    setAttempts(count => count + 1)
    setMissing(`Falta: ${names.join(', ')}.`)
    setEmailInvalid(!emailOk)
    input(!emailOk ? 'email' : passwordRequirements(rawPassword) ? 'confirmation-password' : 'password').focus()
    return true
  }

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
    setShown(false)
    setError('')
    if (signup && blocked(form, rawPassword, text('confirmation-password'))) return
    flight.current = true
    setBusy(true)
    setAttempts(0)
    try {
      if (signup) {
        const outcome = await signUp(text('email'), rawPassword)
        if (outcome.kind === 'error') setError(outcome.message)
        else {
          setConfirmationEmail(outcome.neutral ? '' : text('email').trim())
          setSignupNotice(
            outcome.neutral
              ? 'Se os dados corresponderem a um cadastro elegível, você receberá instruções para continuar.'
              : '',
          )
          setConfirmation(true)
          setPassword('')
          setRepeated('')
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

  const [now, away] = signup ? [creating, entering] : [entering, creating]
  const alert = error || (signup ? '' : message)
  const attempted = attempts > 0

  return (
    <>
      {/* Depois do cadastro o formulário fica invisível atrás do aviso: é ele que mantém a altura do cartão. */}
      <section
        aria-labelledby="access-title"
        className="auth-access inert:invisible inert:opacity-0"
        data-signup={signup || undefined}
        inert={confirmation}
        aria-hidden={confirmation || undefined}
      >
        <AccessTabs signup={signup} busy={busy} onSwitch={onSwitch} />
        <h1 id="access-title" tabIndex={-1} className={`${title} mt-(--auth-title-gap)`}>
          <AuthSwap now={now.title} away={away.title} />
        </h1>
        <p className="auth-intro my-1 type-body text-(--text-muted)">
          <AuthSwap now={now.intro} away={away.intro} />
        </p>
        <form
          className="mt-(--auth-gap)"
          onSubmit={event => void submit(event)}
          onInput={() => {
            if (!signup) return
            setError('')
            setMissing('')
          }}
          noValidate={signup}
          aria-busy={busy}
        >
          <fieldset className="grid min-w-0 gap-(--auth-gap)" disabled={busy} aria-label="Credenciais da conta">
            <EmailField invalid={emailInvalid} onInput={() => setEmailInvalid(false)} />
            <PasswordFields
              signup={signup}
              password={{
                value: password,
                onChange: setPassword,
                invalid: attempted && !passwordRequirements(password),
              }}
              confirmation={{
                value: repeated,
                onChange: setRepeated,
                invalid: attempted && (password === '' || password !== repeated),
              }}
              describedBy={guidance}
              shown={shown}
              onToggle={() => setShown(!shown)}
            />
          </fieldset>
          {/* Requisitos e erro dividem o mesmo espaço, reservado também ao entrar. */}
          <div className="my-1 grid min-h-(--auth-note) content-center *:[grid-area:1/1]">
            <PasswordChecklist
              id={guidance}
              password={password}
              confirmation={repeated}
              attempted={attempted}
              className={signup ? 'auth-now' : 'auth-away'}
              hidden={!signup || Boolean(alert)}
            />
            {alert && (
              <p className="self-center type-ui text-(--text-danger)" role="alert">
                {alert}
              </p>
            )}
            {missing && (
              <p key={attempts} className="sr-only" role="alert">
                {missing}
              </p>
            )}
          </div>
          <button className={`${primary} min-h-(--auth-action)! w-full`} type="submit" disabled={busy}>
            <AuthSwap now={busy ? now.busy : now.action} away={away.action} />
          </button>
        </form>
        <GoogleSoon />
      </section>
      {confirmation && <ConfirmationSent notice={signupNotice} email={confirmationEmail} />}
    </>
  )
}
