import { useRef, useState } from 'react'
import { draftFromItem, emptyTransaction, type Draft } from '../model/transaction'
import {
  busyLabel,
  describeFailure,
  failureStatus,
  isAborted,
  submitMutation,
  type Mutation,
  type Saved,
} from './mutation'
import { inPanel, type Confirmation, type Editor } from './editorState'
import { decide, deletion, prepareSubmission, readEditor } from './submission'
import { useEditorDraft } from './useEditorDraft'
import { useEditorFocus, type FocusTarget } from './useEditorFocus'
import { useUnloadGuard } from './useUnloadGuard'

type Options = {
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
  signOut: () => void
  onSaved: (result: Saved) => void
  /** Há outro trabalho no diálogo (extrato ajustado ou em envio) que fechar descartaria. */
  guarded: boolean
  onClose: () => void
}

export function useTransactionEditor({ token, lifetime, expire, signOut, onSaved, guarded, onClose }: Options) {
  const [editor, setEditor] = useState<Editor>({ mode: 'create' })
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState<Mutation | null>(null)
  const [busy, setBusy] = useState('')
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const flight = useRef(false)
  const reading = useRef<AbortController | null>(null)
  const form = useEditorDraft()
  const { draft, dirty, setError, setSaved } = form
  const protectedDraft = dirty || Boolean(pending) || Boolean(busy) || guarded
  useUnloadGuard(protectedDraft)
  const focus = useEditorFocus({ busy, editor, pending, confirmation })
  const { nextFocus, createTrigger, originId } = focus

  function resetEditor(focus: FocusTarget) {
    reading.current?.abort()
    reading.current = null
    nextFocus.current = focus
    setEditor({ mode: 'create' })
    form.load(emptyTransaction())
    setPending(null)
    setError(null)
    setSaved(null)
  }

  async function open(id: string) {
    if (flight.current || lifetime.aborted) return
    resetEditor('result')
    setVisible(true)
    originId.current = id
    const controller = new AbortController()
    reading.current = controller
    const signal = AbortSignal.any([controller.signal, lifetime])
    setEditor({ mode: 'loading', id })
    try {
      const next = await readEditor({ token, expire }, signal, id)
      if (!next) return
      if (next.mode === 'edit') {
        nextFocus.current = 'form'
        form.load(draftFromItem(next.item))
      }
      setEditor(next)
    } finally {
      if (reading.current === controller) reading.current = null
    }
  }

  function choose(action: Confirmation) {
    if (flight.current || lifetime.aborted) return
    const decision = decide(action, editor, Boolean(pending), protectedDraft)
    if (decision === 'ignore') return
    if (decision === 'focus-verify') focus.elements.verifyButton.current?.focus()
    else if (decision === 'focus-form') focus.elements.amountInput.current?.focus()
    else if (decision === 'confirm') {
      focus.beforeQuestion.current = document.activeElement
      setConfirmation(action)
    } else proceed(action)
  }

  function proceed(action: Confirmation) {
    if (flight.current || lifetime.aborted) return
    switch (action.action) {
      case 'exit':
        signOut()
        break
      case 'leave':
        resetEditor('form')
        nextFocus.current = null
        action.navigate()
        break
      case 'open':
        void open(action.id)
        break
      case 'reset':
        resetEditor(editor.mode === 'create' ? 'trigger' : 'row')
        setVisible(false)
        onClose()
        break
      case 'delete':
        runDeletion()
    }
  }

  function save(): keyof Draft | undefined {
    if (flight.current || lifetime.aborted || confirmation) return
    if (pending) {
      if (pending.action === 'create') void run(pending)
      return
    }
    const result = prepareSubmission(editor, draft)
    if (!result) return
    if (Array.isArray(result)) {
      form.setInvalid(result)
      return result[0]?.field
    }
    void run(result)
    return undefined
  }

  function runDeletion() {
    const mutation = deletion(editor, Boolean(pending))
    if (mutation) void run(mutation)
  }

  async function run(mutation: Mutation, verify = false) {
    if (flight.current || lifetime.aborted) return
    flight.current = true
    nextFocus.current = 'form'
    setBusy(busyLabel(mutation, verify))
    setError(null)
    setSaved(null)
    try {
      const result = await submitMutation(
        { token, signal: lifetime },
        mutation,
        verify,
        () => originId.current ?? undefined,
      )
      if (isAborted(lifetime)) return
      resetEditor(mutation.action === 'create' ? 'trigger' : 'form')
      setVisible(false)
      // Todo fechamento do diálogo descarta o trabalho escondido nele (prévia de importação).
      onClose()
      if (result.returnId) nextFocus.current = null
      setSaved(result)
      onSaved(result)
    } catch (reason) {
      const status = failureStatus(reason, lifetime, () => expire(token))
      if (status === null) return
      const failure = describeFailure(mutation, status, verify, Boolean(pending))
      if (failure.pending) setPending(mutation)
      setError({ message: failure.message })
    } finally {
      flight.current = false
      if (!isAborted(lifetime)) setBusy('')
    }
  }

  return {
    editor,
    draft,
    dirty,
    saved: form.saved,
    error: form.error,
    invalid: form.invalid,
    busy,
    visible,
    pendingAction: pending?.action,
    change: form.change,
    changeKind: form.changeKind,
    save,
    choose,
    closeAfterImport: () => proceed({ action: 'reset' }),
    openCreate: (target: HTMLButtonElement) => {
      if (flight.current || lifetime.aborted || visible) return
      createTrigger.current = target
      originId.current = null
      resetEditor('form')
      setVisible(true)
    },
    retryRead: () => {
      if (editor.mode === 'error' && !editor.unavailable) void open(editor.id)
    },
    verify: () => {
      if (pending && pending.action !== 'create') void run(pending, true)
    },
    focus: focus.elements,
    confirmation,
    cancelConfirmation: () => {
      if (inPanel(confirmation)) nextFocus.current = 'back'
      setConfirmation(null)
    },
    confirm: () => {
      if (!confirmation) return
      setConfirmation(null)
      proceed(confirmation)
    },
  }
}
