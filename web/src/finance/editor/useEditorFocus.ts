import { useEffect, useRef } from 'react'
import type { Mutation } from './mutation'

export type FocusTarget = 'form' | 'result' | 'row' | 'trigger'

type Options = {
  busy: string
  /** Estado do editor: só dispara o efeito quando muda. */
  editor: unknown
  pending: Mutation | null
}

// Devolve o foco ao alvo pedido (formulário, linha de origem, gatilho) quando o editor sai de uma operação.
export function useEditorFocus({ busy, editor, pending }: Options) {
  const descriptionInput = useRef<HTMLInputElement>(null)
  const formTitle = useRef<HTMLHeadingElement>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const verifyButton = useRef<HTMLButtonElement>(null)
  const nextFocus = useRef<FocusTarget | null>(null)
  const createTrigger = useRef<HTMLButtonElement>(null)
  const originId = useRef<string | null>(null)

  useEffect(() => {
    if (busy || !nextFocus.current) return
    const target = nextFocus.current
    nextFocus.current = null
    if (target === 'row') {
      const row = originId.current && document.getElementById(`entry-${originId.current}`)?.closest('button')
      if (row && !row.disabled) row.focus()
      else (document.getElementById('ledger-title') ?? document.getElementById('monthly-title'))?.focus()
    } else if (pending?.action === 'create') submitButton.current?.focus()
    else if (pending) verifyButton.current?.focus()
    else if (target === 'trigger')
      (createTrigger.current?.isConnected ? createTrigger.current : document.getElementById('monthly-title'))?.focus()
    else if (target === 'form' && descriptionInput.current) descriptionInput.current.focus()
    else formTitle.current?.focus()
  }, [busy, editor, pending])

  return { descriptionInput, formTitle, submitButton, verifyButton, nextFocus, createTrigger, originId }
}
