import { FinanceScreen } from './finance/FinanceScreen'
import { configurationError } from './auth/client'
import { useAccessMode } from './auth/useAccessMode'
import { useSession } from './auth/useSession'
import { AccessScreen } from './auth/AccessScreen'
import { AuthFrame } from './auth/AuthFrame'
import { CallbackScreen } from './auth/CallbackScreen'
import { Brand } from './ui/Brand'
import { dialogActions, feedback, panel, primary, secondary, title } from './ui/classes'
import { clearArea, isAuthCallbackPath } from './routes'
import './styles/fonts.css'
import './styles/theme.css'

const entrance = `mx-auto mt-8 w-full max-w-md p-4 sm:p-8 ${panel}`
const intro = 'mb-6 mt-3 text-(--text-muted)'
export function App() {
  const auth = useSession()
  const access = useAccessMode()
  const { identity } = auth
  const callback = isAuthCallbackPath()
  const checking = !callback && !identity && Boolean(configurationError || auth.pending || auth.verifyingError)
  function signOut() {
    clearArea()
    void auth.signOut()
  }
  return (
    <main
      className={`stage min-h-screen bg-(--surface-page) text-(--text-strong) ${checking ? 'p-(--page-gutter)' : ''}`}
    >
      {callback ? (
        <AuthFrame>
          <CallbackScreen verify={auth.verify} message={auth.failure} />
        </AuthFrame>
      ) : identity ? (
        <FinanceScreen
          key={identity.epoch}
          email={identity.session.user.email}
          token={identity.session.access_token}
          userId={identity.session.user.id}
          lifetime={identity.lifetime.signal}
          expire={auth.expire}
          signOut={signOut}
        />
      ) : checking ? (
        <section className={entrance} aria-labelledby="session-title">
          <div className="mb-8">
            <Brand />
          </div>
          <h1 className={title} id="session-title">
            Acesso à conta
          </h1>
          {configurationError || auth.verifyingError ? (
            <p className={feedback} role="alert">
              {configurationError || auth.failure}
            </p>
          ) : (
            <p className={intro} role="status">
              Verificando sessão…
            </p>
          )}
          {auth.verifyingError ? (
            <div className={dialogActions}>
              <button className={primary} onClick={auth.retry}>
                Tentar novamente
              </button>
              <button
                className={secondary}
                onClick={() => {
                  void auth.signOut()
                }}
              >
                Voltar para a entrada
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <AuthFrame>
          <AccessScreen
            key={String(access.signup)}
            signup={access.signup}
            onSwitch={access.switchTo}
            signIn={auth.signIn}
            signUp={auth.signUp}
            message={auth.failure}
          />
        </AuthFrame>
      )}
      {checking && (
        <footer className="mx-auto mt-6 w-fit type-ui">
          <a className="inline-flex min-h-11 items-center px-2" href="/diagnostico">
            Diagnóstico local
          </a>
        </footer>
      )}
    </main>
  )
}
