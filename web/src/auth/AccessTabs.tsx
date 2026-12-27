import { authLink } from '../routes'

const tab =
  'relative grid min-h-11 place-items-center rounded-full px-2 text-center type-ui font-bold text-(--text-muted) hover:text-(--text-strong) aria-[current=page]:text-(--text-strong)'

// Entrar e criar conta são endereços: continuam links, com a pílula branca marcando o atual.
export function AccessTabs({
  signup,
  busy,
  onSwitch,
}: {
  signup: boolean
  busy: boolean
  onSwitch: (signup: boolean) => void
}) {
  const link = (target: boolean, text: string) => (
    <a
      href={authLink(target)}
      className={tab}
      aria-current={target === signup ? 'page' : undefined}
      aria-disabled={busy || undefined}
      onClick={event => {
        // Abrir em outra aba continua sendo do navegador.
        if (event.ctrlKey || event.metaKey || event.shiftKey) return
        event.preventDefault()
        if (!busy && target !== signup) onSwitch(target)
      }}
    >
      {text}
    </a>
  )
  return (
    <div
      role="group"
      aria-label="Entrar ou criar conta"
      className="relative grid grid-cols-2 rounded-full bg-(--surface-page) p-1"
    >
      <span
        aria-hidden="true"
        className={`auth-pill absolute inset-y-1 start-1 w-[calc(50%-0.25rem)] rounded-full bg-(--surface-raised) ${signup ? 'translate-x-full' : ''}`}
      />
      {link(false, 'Entrar')}
      {link(true, 'Criar conta')}
    </div>
  )
}
