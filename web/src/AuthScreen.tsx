import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { field, label, primary } from './finance-style'
import type { AuthResult } from './session'

const controlLayout = 'mt-5 grid min-w-0 gap-4 sm:mt-6 sm:gap-5'
const titleStyle = 'font-(family-name:--display) text-2xl leading-tight font-bold tracking-[-.04em] text-(--balance) sm:text-[1.875rem]'
const passwordSymbols = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~"
const passwordRequirements = (password: string) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password) &&
  [...password].some(character => passwordSymbols.includes(character))

function authLink(signup: boolean) {
  const url = new URL(window.location.href)
  if (signup) url.searchParams.set('acesso', 'cadastro')
  else url.searchParams.delete('acesso')
  url.pathname = '/'
  return url.pathname + url.search
}

export function AuthFrame({ children }: { children: ReactNode }) {
  return <div className="auth-frame relative isolate grid min-h-dvh grid-rows-[1fr_auto_1fr] gap-4 px-4 py-4">
    <div className="auth-corners pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden lg:block" aria-hidden="true">
      <div className="auth-corner-top absolute start-0 top-0 bg-(--auth-mint)" />
      <div className="absolute end-0 bottom-8 h-[3.75rem] w-[6.75rem] rounded-tl-[2rem] bg-(--action-hover)" />
      <div className="absolute end-0 bottom-0 h-[3.875rem] w-[13.5rem] rounded-tl-[3.875rem] bg-(--auth-mint)" />
    </div>
    <div className="row-start-2 mx-auto grid w-full max-w-[28.5rem] gap-6">
      <p className="auth-logo text-center font-(family-name:--display) text-4xl leading-tight font-bold tracking-[-.055em] text-(--action-hover)"><span aria-hidden="true">EZ$</span><span className="sr-only">Ez Finance</span></p>
      <div className="auth-card rounded-2xl border border-(--line) bg-(--paper) px-0 py-4 sm:p-10 sm:pb-12">{children}</div>
    </div>
    <footer className="row-start-3 self-end justify-self-center text-xs text-(--muted)">
      <a className="inline-flex min-h-11 items-center px-2" href="/diagnostico">Diagnóstico local</a>
    </footer>
  </div>
}

function CallbackScreen({ verify, message }: { verify: (tokenHash: string, type: string) => Promise<AuthResult>; message: string }) {
  const [callback] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const tokenHash = params.get('token_hash') ?? ''
    const type = params.get('type') ?? ''
    return { tokenHash, type }
  })
  const { tokenHash, type } = callback
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AuthResult | null>(null)
  const flight = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const confirmed = result?.kind === 'verified' && !result.neutral
  const eligible = Boolean(tokenHash && type === 'email')
  useEffect(() => {
    if (window.location.search || window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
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
      setResult({ kind: 'error', message: 'Não foi possível confirmar o e-mail. Verifique sua conexão e tente novamente.' })
    } finally { flight.current = false; setBusy(false) }
  }

  return <section aria-labelledby="confirmation-title">
    <h1 ref={heading} tabIndex={-1} id="confirmation-title" className={titleStyle}>{confirmed ? 'E-mail confirmado' : 'Confirme seu e-mail'}</h1>
    {(result?.kind === 'error' || message) && <p className="mt-5 rounded-lg bg-(--error-paper) p-3 text-sm text-(--error-text)" role="alert">{result?.kind === 'error' ? result.message : message}</p>}
    {confirmed ? <p className="mt-5 text-sm text-(--body-ink)">Seu endereço foi confirmado. Entre para continuar.</p>
      : <p className="mt-5 text-sm text-(--body-ink)">O link só será verificado quando você escolher confirmar. Se estiver inválido ou já tiver sido usado, solicite um novo e-mail.</p>}
    {!confirmed && <button type="button" className={`${primary} mt-6 min-h-12 w-full`} disabled={busy || !eligible} onClick={() => void submit()}>
      {busy ? 'Confirmando…' : 'Confirmar e-mail'}
    </button>}
    {confirmed && <a className="mt-5 inline-flex min-h-11 items-center font-bold text-(--link)" href={authLink(false)}>Ir para entrada</a>}
    {!tokenHash || type !== 'email' ? <p className="mt-3 text-sm text-(--error-text)" role="status">Link inválido. Solicite um novo e-mail de confirmação.</p> : null}
  </section>
}

export function AuthScreen({ signIn, signUp, verify, message }: {
  signIn: (email: string, password: string) => Promise<string>
  signUp: (email: string, password: string) => Promise<AuthResult>
  verify: (tokenHash: string, type: string) => Promise<AuthResult>
  message: string
}) {
  if (window.location.pathname === '/auth/callback' || window.location.pathname === '/auth/callback/') return <CallbackScreen verify={verify} message={message} />
  return <AccessScreen signIn={signIn} signUp={signUp} message={message} />
}

function AccessScreen({ signIn, signUp, message }: {
  signIn: (email: string, password: string) => Promise<string>
  signUp: (email: string, password: string) => Promise<AuthResult>
  message: string
}) {
  const signup = new URLSearchParams(window.location.search).get('acesso') === 'cadastro'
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
    if (signup && (rawPassword !== String(data.get('confirmation-password') ?? '') || !passwordRequirements(rawPassword))) {
      setError(rawPassword !== String(data.get('confirmation-password') ?? '') ? 'As senhas não coincidem.' : 'A senha deve ter ao menos 8 caracteres e incluir letra maiúscula, minúscula, número e símbolo.')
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
      setError(signup ? 'Não foi possível concluir o cadastro. Tente novamente.' : 'O serviço de entrada está indisponível. Tente novamente.')
    } finally { flight.current = false; setBusy(false) }
  }

  if (confirmation) return <section aria-labelledby="confirmation-sent-title">
    <h1 id="confirmation-sent-title" className={titleStyle}>Verifique seu e-mail</h1>
    <p className="mt-5 text-sm text-(--body-ink)" role="status">{signupNotice || <>Se o cadastro puder ser concluído, enviaremos instruções{confirmationEmail ? <> para <span className="[overflow-wrap:anywhere]">{confirmationEmail}</span></> : null}. Confirme pelo link recebido e volte para entrar.</>}</p>
    <a className="mt-5 inline-flex min-h-11 items-center font-bold text-(--link)" href={authLink(false)}>Voltar para entrar</a>
  </section>

  const passwordError = signup && password.length > 0 && !passwordRequirements(password)
    ? 'Use 8 ou mais caracteres, com maiúscula, minúscula, número e símbolo.' : ''
  const matchError = signup && confirmationPassword.length > 0 && password !== confirmationPassword ? 'As senhas não coincidem.' : ''
  const submitDisabled = busy || (signup && (!passwordRequirements(password) || password !== confirmationPassword))

  return <section aria-labelledby="access-title">
    <h1 id="access-title" className={titleStyle}>{signup ? 'Crie sua conta' : 'Entre na sua conta'}</h1>
    {(error || (!signup && message)) && <p className="mt-5 rounded-lg bg-(--error-paper) p-3 text-sm text-(--error-text)" role="alert">{error || message}</p>}
    <form className={controlLayout} onSubmit={submit} aria-busy={busy}>
      <fieldset className="grid min-w-0 gap-4 sm:gap-5" disabled={busy} aria-label="Credenciais da conta">
        <label className={`${label} text-(--body-ink)`}>Email
          <input className={field} name="email" type="email" autoComplete="username" spellCheck={false} placeholder="voce@exemplo.com" required />
        </label>
        <label className={`${label} text-(--body-ink)`}>Senha
          <input className={field} name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} value={signup ? password : undefined}
            onChange={signup ? event => setPassword(event.target.value) : undefined} required aria-invalid={Boolean(passwordError) || undefined} aria-describedby={passwordError ? 'password-guidance' : undefined} />
        </label>
        {signup && <>
          <p id="password-guidance" className="text-xs text-(--muted)" aria-live="polite">{passwordError || 'Use ao menos 8 caracteres, com maiúscula, minúscula, número e símbolo.'}</p>
          <label className={`${label} text-(--body-ink)`}>Confirme a senha
            <input className={field} name="confirmation-password" type="password" autoComplete="new-password" value={confirmationPassword}
              onChange={event => setConfirmationPassword(event.target.value)} required aria-invalid={Boolean(matchError) || undefined} aria-describedby={matchError ? 'password-match' : undefined} />
          </label>
          {matchError && <p id="password-match" className="text-xs text-(--error-text)" role="status">{matchError}</p>}
        </>}
      </fieldset>
      <button className={`${primary} min-h-12`} type="submit" disabled={submitDisabled}>{busy ? (signup ? 'Criando conta…' : 'Entrando…') : (signup ? 'Criar conta' : 'Entrar')}</button>
    </form>
    <div className="mt-4 flex items-center gap-3 text-xs text-(--muted) sm:mt-5" aria-hidden="true"><span className="h-px flex-1 bg-(--line)" />ou<span className="h-px flex-1 bg-(--line)" /></div>
    <button type="button" disabled aria-describedby="google-availability" className="mt-1 min-h-12 w-full cursor-not-allowed rounded-xs bg-(--line) px-2 py-2 text-sm font-bold text-(--muted)">
      <span className="me-2" aria-hidden="true">G</span>Continuar com Google
    </button>
    <p id="google-availability" className="mt-1.5 text-center text-xs text-(--muted)">Em breve</p>
    <p className="mt-4 text-center text-sm text-(--balance) sm:mt-5">
      {signup ? 'Já tem conta? ' : 'Ainda não tem conta? '}
      <a href={authLink(!signup)} className="inline-flex min-h-11 items-center font-bold text-(--link)" aria-disabled={busy || undefined}
        onClick={event => { if (flight.current) event.preventDefault() }}>{signup ? 'Entrar' : 'Criar conta'}</a>
    </p>
  </section>
}
