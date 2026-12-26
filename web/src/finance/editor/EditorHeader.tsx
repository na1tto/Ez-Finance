import type { Ref } from 'react'
import { roundButton, subtitle } from '../../ui/classes'
import { Icon } from '../../ui/Icon'

export type EntryMode = 'manual' | 'import'

// Cabeçalho fixo do painel. O link leva à importação de extrato e, de lá, de volta a digitar.
export function EditorHeader({
  title,
  titleRef,
  mode,
  locked,
  asking,
  switchTo,
  close,
}: {
  title: string
  titleRef: Ref<HTMLHeadingElement>
  /** Sem modo, não há o que trocar: edição ou operação pendente. */
  mode: EntryMode | undefined
  /** Envio ou operação pendente: o painel não fecha. */
  locked: boolean
  /** Há uma pergunta no rodapé: antes de trocar de modo, responda ou feche. */
  asking: boolean
  switchTo: (mode: EntryMode) => void
  close: () => void
}) {
  const importing = mode === 'import'
  return (
    <header className="flex shrink-0 items-center gap-2 px-4 pt-4 pb-3 short:pt-2 short:pb-1 sm:px-6">
      <h2 id="expense-title" ref={titleRef} tabIndex={-1} className={`min-w-0 flex-1 ${subtitle}`}>
        {title}
      </h2>
      {mode ? (
        <button
          type="button"
          className="min-h-11 rounded-full px-2 type-ui font-bold text-(--text-accent) underline-offset-4 enabled:hover:underline disabled:cursor-not-allowed disabled:opacity-[.68]"
          disabled={locked || asking}
          onClick={() => switchTo(importing ? 'manual' : 'import')}
        >
          {importing ? 'Digitar ' : 'Importar '}
          <span className="max-sm:sr-only">{importing ? 'lançamento' : 'extrato'}</span>
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Fechar"
        className={`${roundButton} enabled:hover:bg-(--surface-control)`}
        disabled={locked}
        onClick={close}
      >
        <Icon name="close" />
      </button>
    </header>
  )
}
