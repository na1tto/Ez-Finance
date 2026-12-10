import { useState } from 'react'
import { emptyTransaction, type Draft, type Kind, type TransactionDraft } from '../model/transaction'
import type { Saved } from './mutation'

export type FieldError = { field?: keyof Draft; message: string }

// Rascunho do formulário, comparado à versão carregada, com o erro e a confirmação da última gravação.
export function useEditorDraft() {
  const [initial, setInitial] = useState(emptyTransaction)
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<FieldError | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)

  function edit(update: (previous: TransactionDraft) => TransactionDraft) {
    setDraft(update)
    setError(null)
    setSaved(null)
  }

  return {
    draft,
    dirty: (Object.keys(draft) as (keyof TransactionDraft)[]).some(key => draft[key] !== initial[key]),
    error,
    saved,
    setError,
    setSaved,
    /** Troca a base de comparação e o rascunho pelo mesmo valor. */
    load(baseline: TransactionDraft) {
      setInitial(baseline)
      setDraft(baseline)
    },
    change: (fieldName: keyof Draft, value: string) => edit(previous => ({ ...previous, [fieldName]: value })),
    changeKind: (kind: Kind) => edit(previous => ({ ...previous, kind, category: '' })),
  }
}
