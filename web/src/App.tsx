import { FinanceScreen } from './FinanceScreen'
import { configurationError, useSession } from './session'
import { AuthFrame, AuthScreen } from './AuthScreen'
import { Brand } from './ui/Brand'
import { dialogActions, feedback, panel, primary, secondary, title } from './ui/classes'
import './stage.css'

const entrance = `mx-auto mt-[clamp(1rem,7vh,5rem)] w-full max-w-md p-[clamp(1.125rem,4vw,2rem)] ${panel}`
const intro = 'mb-6 mt-3 text-(--muted)'
export function App() {
  const auth = useSession()
  const { identity } = auth
  const callback = window.location.pathname === '/auth/callback' || window.location.pathname === '/auth/callback/'
  function signOut() {
    const url = new URL(window.location.href)
    if (url.searchParams.has('area')) {
      url.searchParams.delete('area')
      window.history.replaceState(window.history.state, '', url)
    }
    void auth.signOut()
  }
  return <main className={`stage min-h-screen bg-(--canvas) text-(--ink) ${identity ? '' : 'p-[clamp(1rem,4vw,2.5rem)]'}`}>
    {callback ? <AuthFrame><AuthScreen signIn={auth.signIn} signUp={auth.signUp} verify={auth.verify} message={auth.failure} /></AuthFrame>
      : identity ? <FinanceScreen key={identity.epoch} email={identity.session.user.email} token={identity.session.access_token}
      lifetime={identity.lifetime.signal} expire={auth.expire} signOut={signOut} />
      : configurationError || auth.pending || auth.verifyingError ? <section className={entrance} aria-labelledby="session-title">
        <div className="mb-8"><Brand /></div>
        <h1 className={title} id="session-title">Acesso à conta</h1>
        {configurationError || auth.verifyingError ? <p className={feedback} role="alert">{configurationError || auth.failure}</p>
          : <p className={intro} role="status">Verificando sessão…</p>}
        {auth.verifyingError ? <div className={dialogActions}><button className={primary} onClick={auth.retry}>Tentar novamente</button>
          <button className={secondary} onClick={() => { void auth.signOut() }}>Voltar para a entrada</button></div> : null}
      </section> : <AuthFrame><AuthScreen signIn={auth.signIn} signUp={auth.signUp} verify={auth.verify} message={auth.failure} /></AuthFrame>}
    {!identity && <footer className="mx-auto mt-6 w-fit text-sm"><a className="inline-flex min-h-11 items-center px-2" href="/diagnostico">Diagnóstico local</a></footer>}
  </main>
}
