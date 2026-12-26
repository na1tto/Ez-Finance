import { useEffect, useRef } from 'react'
import type { Mutation } from './mutation'

export type FocusTarget = 'form' | 'result' | 'row' | 'trigger' | 'back'

type Options = {
  busy: string
  /** Estado do editor: só dispara o efeito quando muda. */
  editor: unknown
  pending: Mutation | null
  confirmation: unknown
}

// Devolve o foco ao alvo pedido (formulário, linha de origem, gatilho) quando o editor sai de uma operação, ou a
// quem o tinha antes de uma pergunta no rodapé.
export function useEditorFocus({ busy, editor, pending, confirmation }: Options) {
  const amountInput = useRef<HTMLInputElement>(null)
  const formTitle = useRef<HTMLHeadingElement>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const verifyButton = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const beforeQuestion = useRef<Element | null>(null)
  const nextFocus = useRef<FocusTarget | null>(null)
  const createTrigger = useRef<HTMLButtonElement>(null)
  const originId = useRef<string | null>(null)

  useEffect(() => {
    if (busy || !nextFocus.current) return
    const target = nextFocus.current
    nextFocus.current = null
    if (target === 'back') {
      const before = beforeQuestion.current
      // A lixeira sai da tela durante a pergunta: a que volta é outro elemento.
      if (before instanceof HTMLElement && before.isConnected && before !== document.body) before.focus()
      else (deleteButton.current ?? amountInput.current ?? formTitle.current)?.focus()
    } else if (target === 'row') {
      const row = originId.current && document.getElementById(`entry-${originId.current}`)?.closest('button')
      if (row && !row.disabled) row.focus()
      else (document.getElementById('ledger-title') ?? document.getElementById('monthly-title'))?.focus()
    } else if (pending?.action === 'create') submitButton.current?.focus()
    else if (pending) verifyButton.current?.focus()
    else if (target === 'trigger')
      (createTrigger.current?.isConnected ? createTrigger.current : document.getElementById('monthly-title'))?.focus()
    else if (target === 'form' && amountInput.current) amountInput.current.focus()
    else formTitle.current?.focus()
  }, [busy, editor, pending, confirmation])

  return {
    /** O que os componentes ligam aos elementos deles. */
    elements: { amountInput, formTitle, submitButton, verifyButton, deleteButton },
    nextFocus,
    createTrigger,
    originId,
    beforeQuestion,
  }
}
