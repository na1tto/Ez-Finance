import { field, label } from '../ui/classes'

// O aviso divide a linha com o rótulo: aparece e some sem mover nada.
export function EmailField({ invalid, onInput }: { invalid: boolean; onInput: () => void }) {
  return (
    <div>
      <div className="flex flex-wrap justify-between gap-x-2">
        <label className={label} htmlFor="access-email">
          E-mail
        </label>
        {invalid && (
          <p id="email-error" className="type-ui text-(--text-danger)">
            Informe um e-mail válido.
          </p>
        )}
      </div>
      <input
        id="access-email"
        className={field}
        name="email"
        type="email"
        autoComplete="username"
        spellCheck={false}
        placeholder="voce@exemplo.com"
        required
        onInput={onInput}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? 'email-error' : undefined}
      />
    </div>
  )
}
