import type { ReactNode } from 'react'
import { field, label as labelStyle } from './classes'

type Control = {
  id: string
  className: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

// Campo com rótulo à esquerda e erro à direita, em um espaço reservado: o erro aparece e some sem mover nada.
// Cabem duas linhas de mensagem, ou três onde o campo é estreito; além disso o espaço cresce, sem cobrir o rótulo.
// Quem usa espalha `control` no input, select ou textarea; a ligação com o rótulo e o erro já vem pronta.
export function Field({
  id,
  label,
  error,
  describedBy,
  children,
}: {
  id: string
  label: string
  error?: string | undefined
  /** Id de um texto de ajuda, lido depois do erro. */
  describedBy?: string
  children: (control: Control) => ReactNode
}) {
  const errorId = `${id}-error`
  return (
    <div className="@container min-w-0">
      <div className="flex min-h-[2lh] items-end justify-between gap-3 type-ui @max-xs:min-h-[3lh]">
        <label className={`shrink-0 ${labelStyle}`} htmlFor={id}>
          {label}
        </label>
        {error ? (
          <p id={errorId} className="min-w-0 text-right text-(--text-danger) [overflow-wrap:anywhere]" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {children({
        id,
        className: field,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [error ? errorId : '', describedBy].filter(Boolean).join(' ') || undefined,
      })}
    </div>
  )
}
