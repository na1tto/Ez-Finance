import { useState } from 'react'
import { emptyTransaction, type Draft, type Invalid, type Kind, type TransactionDraft } from '../model/transaction'
import type { Saved } from './mutation'

// Rascunho do formulário, comparado à versão carregada, com os erros e a confirmação da última gravação.
export function useEditorDraft() {
  const [initial, setInitial] = useState(emptyTransaction)
  const [draft, setDraft] = useState(initial)
  /** Falha da operação inteira; os erros de cada campo ficam em `invalid`. */
  const [error, setError] = useState<{ message: string } | null>(null)
  const [invalid, setInvalid] = useState<Partial<Draft>>({})
  const [saved, setSaved] = useState<Saved | null>(null)

  // Mexer em um campo apaga só o erro dele.
  function edit(field: keyof Draft, update: (previous: TransactionDraft) => TransactionDraft) {
    setDraft(update)
    setInvalid(({ [field]: _corrected, ...rest }) => rest)
    setError(null)
    setSaved(null)
  }

  return {
    draft,
    dirty: (Object.keys(draft) as (keyof TransactionDraft)[]).some(key => draft[key] !== initial[key]),
    error,
    invalid,
    saved,
    setError,
    setInvalid: (found: Invalid[]) => setInvalid(Object.fromEntries(found.map(each => [each.field, each.message]))),
    setSaved,
    /** Troca a base de comparação e o rascunho pelo mesmo valor. */
    load(baseline: TransactionDraft) {
      setInitial(baseline)
      setDraft(baseline)
      setInvalid({})
    },
    change: (fieldName: keyof Draft, value: string) =>
      edit(fieldName, previous => ({ ...previous, [fieldName]: value })),
    changeKind: (kind: Kind) => edit('category', previous => ({ ...previous, kind, category: '' })),
  }
}
