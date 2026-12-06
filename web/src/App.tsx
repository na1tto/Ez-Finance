import { useRef, useState, type FormEvent } from 'react'
import { FinanceScreen } from './FinanceScreen'
import { configurationError, useSession } from './session'
import { Brand, dialogActions, eyebrow, feedback, field, fields, label, panel, primary, ReceiptArt, secondary, title } from './finance-style'
import './stage.css'

const entrance = `mx-auto mt-[clamp(1rem,7vh,5rem)] w-full max-w-md p-[clamp(1.125rem,4vw,2rem)] ${panel}`
const intro = 'mb-6 mt-3 text-(--muted)'

function SignIn({ signIn, message }: { signIn: (email: string, password: string) => Promise<string>; message: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const flight = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const password = form.elements.namedItem('password') as HTMLInputElement
    flight.current = true
    setBusy(true)
    setError('')
    try { setError(await signIn(String(data.get('email')), String(data.get('password')))) }
    catch { setError('O serviço de entrada está indisponível. Tente novamente.') }
    finally { password.value = ''; flight.current = false; setBusy(false) }
  }

  return <div className={`mx-auto mt-[clamp(1rem,7vh,5rem)] grid w-full max-w-[58rem] overflow-hidden md:grid-cols-[minmax(0,1fr)_minmax(0,.95fr)] ${panel}`}>
    <div className="p-[clamp(1.125rem,4vw,2.5rem)]">
    <div className="mb-8"><Brand /></div>
    <p className={eyebrow}>Ambiente local de testes</p>
    <h1 className={title}>Entre na sua conta</h1>
    <p className={intro}>Registre seus lançamentos e acompanhe o saldo do mês.</p>
    <form className={`mt-6 ${fields}`} onSubmit={submit} aria-busy={busy}>
      <fieldset className={fields} disabled={busy} aria-label="Credenciais da conta">
        <label className={label}>Email<input className={field} name="email" type="email" autoComplete="username" spellCheck={false} required /></label>
        <label className={label}>Senha<input className={field} name="password" type="password" autoComplete="current-password" required /></label>
      </fieldset>
      {error || message ? <p className={feedback} role="alert">{error || message}</p> : null}
      <button className={primary} type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
    </form>
    </div>
    <div aria-hidden="true" className="balance-surface grid min-h-32 place-items-center p-4 text-(--action-hover)">
      <ReceiptArt className="w-36 max-w-full md:w-64" />
    </div>
  </div>
}

export function App() {
  const auth = useSession()
  const { identity } = auth
  return <main className={`stage min-h-screen bg-(--canvas) text-(--ink) ${identity ? '' : 'p-[clamp(1rem,4vw,2.5rem)]'}`}>
    {identity ? <FinanceScreen key={identity.epoch} email={identity.session.user.email} token={identity.session.access_token}
      lifetime={identity.lifetime.signal} expire={auth.expire} signOut={() => { void auth.signOut() }} />
      : configurationError || auth.pending || auth.verifyingError ? <section className={entrance} aria-labelledby="session-title">
        <div className="mb-8"><Brand /></div>
        <h1 className={title} id="session-title">Acesso à conta</h1>
        {configurationError || auth.verifyingError ? <p className={feedback} role="alert">{configurationError || auth.failure}</p>
          : <p className={intro} role="status">Verificando sessão…</p>}
        {auth.verifyingError ? <div className={dialogActions}><button className={primary} onClick={auth.retry}>Tentar novamente</button>
          <button className={secondary} onClick={() => { void auth.signOut() }}>Voltar para a entrada</button></div> : null}
      </section> : <SignIn signIn={auth.signIn} message={auth.failure} />}
    {!identity && <footer className="mx-auto mt-6 w-fit text-sm"><a className="inline-flex min-h-11 items-center px-2" href="/diagnostico">Diagnóstico local</a></footer>}
  </main>
}
