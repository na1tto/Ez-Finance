import { Icon } from '../ui/Icon'
import { field, label } from '../ui/classes'

type Typed = { value: string; onChange: (value: string) => void; invalid: boolean }

// Senha e, ao criar conta, a confirmação ao lado. O botão de olho fica no último campo e vale para os dois.
export function PasswordFields({
  signup,
  password,
  confirmation,
  describedBy,
  shown,
  onToggle,
}: {
  signup: boolean
  password: Typed
  confirmation: Typed
  describedBy: string
  shown: boolean
  onToggle: () => void
}) {
  const type = shown ? 'text' : 'password'
  const eye = (
    <button
      type="button"
      className="absolute end-0.5 bottom-0.5 grid size-11 place-items-center rounded-sm text-(--text-muted) enabled:hover:text-(--text-strong)"
      aria-pressed={shown}
      aria-label={shown ? 'Ocultar senha' : 'Mostrar senha'}
      onClick={onToggle}
    >
      <Icon name={shown ? 'eyeOff' : 'eye'} />
    </button>
  )
  return (
    <div className="@container">
      <div
        className={`auth-pair grid gap-y-(--auth-gap) *:min-w-0 ${signup ? '@min-[14rem]:grid-cols-[1fr_1fr] @min-[14rem]:gap-x-2' : '@min-[14rem]:grid-cols-[1fr_0fr]'}`}
      >
        <div>
          <label className={label} htmlFor="access-password">
            Senha
          </label>
          <div className="relative">
            <input
              id="access-password"
              className={field}
              name="password"
              type={type}
              autoComplete={signup ? 'new-password' : 'current-password'}
              value={signup ? password.value : undefined}
              onChange={signup ? event => password.onChange(event.target.value) : undefined}
              required
              aria-invalid={password.invalid || undefined}
              aria-describedby={signup ? describedBy : undefined}
            />
            {!signup && eye}
          </div>
        </div>
        {signup ? (
          <div className="auth-now">
            <label className={label} htmlFor="access-confirmation">
              Confirme a senha
            </label>
            <div className="relative">
              <input
                id="access-confirmation"
                className={field}
                name="confirmation-password"
                type={type}
                autoComplete="new-password"
                value={confirmation.value}
                onChange={event => confirmation.onChange(event.target.value)}
                required
                aria-invalid={confirmation.invalid || undefined}
                aria-describedby={describedBy}
              />
              {eye}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
