import { useRef, useState } from 'react'
import { getTransaction } from '../api'
import { today } from '../model/dates'
import { draftFromItem, emptyTransaction, normalizeTransaction, type Draft } from '../model/transaction'
import {
  busyLabel,
  describeFailure,
  failureStatus,
  isAborted,
  newOperation,
  submitMutation,
  type Mutation,
  type Saved,
} from './mutation'
import type { Confirmation, Editor } from './editorState'
import { useEditorDraft } from './useEditorDraft'
import { useEditorFocus, type FocusTarget } from './useEditorFocus'
import { useUnloadGuard } from './useUnloadGuard'

type Options = {
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
  signOut: () => void
  onSaved: (result: Saved) => void
  /** Há outro trabalho no diálogo (prévia de importação) que fechar descartaria. */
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
  const focus = useEditorFocus({ busy, editor, pending })
  const { descriptionInput, verifyButton, nextFocus, createTrigger, originId } = focus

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
      const item = await getTransaction({ token, signal }, id)
      if (signal.aborted) return
      nextFocus.current = 'form'
      form.load(draftFromItem(item))
      setEditor({ mode: 'edit', item })
    } catch (reason) {
      const status = failureStatus(reason, signal, () => expire(token))
      if (status === null) return
      setEditor({ mode: 'error', id, unavailable: status === 404 })
    } finally {
      if (reading.current === controller) reading.current = null
    }
  }

  function choose(action: Confirmation) {
    if (flight.current || lifetime.aborted) return
    if ((action.action === 'leave' || action.action === 'reset') && pending) return
    if (action.action === 'open' && editor.mode === 'edit' && editor.item.id === action.id) {
      if (pending) verifyButton.current?.focus()
      else descriptionInput.current?.focus()
      return
    }
    if (action.action === 'delete' || protectedDraft) setConfirmation(action)
    else proceed(action)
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
        if (editor.mode === 'edit' && !pending)
          void run({ action: 'delete', operation: newOperation(editor.item.id, 'DELETE') })
    }
  }

  function save(): keyof Draft | undefined {
    if (flight.current || lifetime.aborted || (editor.mode !== 'create' && editor.mode !== 'edit')) return
    if (pending) {
      if (pending.action === 'create') void run(pending)
      return
    }
    const body = normalizeTransaction(draft, today())
    if ('field' in body) {
      setError(body)
      return body.field
    }
    void (editor.mode === 'edit'
      ? run({ action: 'update', operation: newOperation(editor.item.id, 'PUT'), body })
      : run({ action: 'create', item: { id: crypto.randomUUID(), ...body } }))
    return undefined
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
    focus: { descriptionInput, formTitle: focus.formTitle, submitButton: focus.submitButton, verifyButton },
    confirmation,
    cancelConfirmation: () => setConfirmation(null),
    confirm: () => {
      if (!confirmation) return
      setConfirmation(null)
      proceed(confirmation)
    },
  }
}
