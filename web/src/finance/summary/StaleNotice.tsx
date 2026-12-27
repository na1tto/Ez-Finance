import type { Ref } from 'react'
import { panel, secondary } from '../../ui/classes'
import { Icon } from '../../ui/Icon'

// A leitura falhou e a tela segue com o último mês que chegou. Depois de salvar, diz os dois resultados e que
// tentar de novo não repete a gravação.
export function StaleNotice({
  title,
  detail,
  button,
  buttonId,
  retry,
}: {
  title: string
  detail: string
  button: Ref<HTMLButtonElement>
  buttonId?: string
  retry: (trigger: HTMLButtonElement) => void
}) {
  return (
    <div className={`mb-4 flex flex-wrap items-center gap-3 p-3 ${panel}`}>
      <span className="grid size-10.5 shrink-0 place-items-center rounded-sm bg-(--surface-danger-tint) text-(--text-danger)">
        <Icon name="offline" />
      </span>
      <div role="alert" className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
        <p className="type-body font-semibold">{title}</p>
        <p id="refresh-help" className="type-ui text-(--text-muted)">
          {detail}
        </p>
      </div>
      <button
        ref={button}
        id={buttonId}
        type="button"
        aria-describedby="refresh-help"
        className={`max-sm:w-full ${secondary}`}
        onClick={event => retry(event.currentTarget)}
      >
        Tentar de novo
      </button>
    </div>
  )
}
