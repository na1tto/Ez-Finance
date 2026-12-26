import type { ReactNode } from 'react'
import { field, hero, heroField, label as labelStyle } from './classes'
import { LabelLine } from './LabelLine'

type Control = {
  id: string
  className: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

// Campo com rótulo à esquerda e erro à direita, em um espaço reservado: o erro aparece e some sem mover nada.
// Quem usa espalha `control` no input, select ou textarea; a ligação com o rótulo e o erro já vem pronta.
export function Field({
  id,
  label,
  error,
  describedBy,
  look = 'roomy',
  children,
}: {
  id: string
  label: string
  error?: string | undefined
  /** Id de um texto de ajuda, lido depois do erro. */
  describedBy?: string
  /**
   * `roomy`: cabem duas linhas de erro, ou três onde o campo é estreito; além disso o espaço cresce.
   * `line`: uma linha só, para mensagem curta. `hero`: uma linha, com o valor em destaque no bloco lilás.
   */
  look?: 'roomy' | 'line' | 'hero'
  children: (control: Control) => ReactNode
}) {
  const errorId = `${id}-error`
  const highlighted = look === 'hero'
  const content = (
    <>
      <LabelLine
        errorId={errorId}
        error={error}
        className={look === 'roomy' ? 'min-h-[2lh] @max-xs:min-h-[3lh]' : 'min-h-[1lh]'}
        tone={highlighted ? 'font-semibold text-(--text-hero-danger)' : 'text-(--text-danger)'}
        label={
          <label className={`shrink-0 ${highlighted ? 'text-(--text-hero-muted)' : labelStyle}`} htmlFor={id}>
            {label}
          </label>
        }
      />
      {children({
        id,
        className: highlighted ? heroField : field,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [error ? errorId : '', describedBy].filter(Boolean).join(' ') || undefined,
      })}
    </>
  )
  return (
    <div className="@container min-w-0">
      {highlighted ? (
        <div
          data-highlight
          className={`${hero} px-4 py-3 outline-offset-3 outline-(--border-selected) has-focus-visible:outline-3 short:py-2`}
        >
          {content}
        </div>
      ) : (
        content
      )}
    </div>
  )
}
