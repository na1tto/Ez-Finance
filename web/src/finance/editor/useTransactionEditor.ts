import { useEffect, useRef, useState } from 'react'
import { ApiError, getTransaction } from '../api'
import { today } from '../model/dates'
import {
  draftFromItem,
  emptyTransaction,
  normalizeTransaction,
  type Draft,
  type Item,
  type Kind,
  type TransactionDraft,
} from '../model/transaction'
import { busyLabel, describeFailure, newOperation, submitMutation, type Mutation, type Saved } from './mutation'

type Editor =
  | { mode: 'create' }
  | { mode: 'loading'; id: string }
  | { mode: 'error'; id: string; unavailable: boolean }
  | { mode: 'edit'; item: Item }
type FocusTarget = 'form' | 'result' | 'row' | 'trigger'
export type Confirmation =
  { action: 'exit' | 'reset' | 'delete' } | { action: 'open'; id: string } | { action: 'leave'; navigate: () => void }

type Options = {
  token: string
  lifetime: AbortSignal
  expire: (token: string) => void
  signOut: () => void
  onSaved: (result: Saved) => void
}

export function useTransactionEditor({ token, lifetime, expire, signOut, onSaved }: Options) {
  const [editor, setEditor] = useState<Editor>({ mode: 'create' })
  const [visible, setVisible] = useState(false)
  const [initial, setInitial] = useState(emptyTransaction)
  const [draft, setDraft] = useState(initial)
  const [pending, setPending] = useState<Mutation | null>(null)
  const [error, setError] = useState<{ field?: keyof Draft; message: string } | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [busy, setBusy] = useState('')
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const flight = useRef(false)
  const reading = useRef<AbortController | null>(null)
  const descriptionInput = useRef<HTMLInputElement>(null)
  const formTitle = useRef<HTMLHeadingElement>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const verifyButton = useRef<HTMLButtonElement>(null)
  const nextFocus = useRef<FocusTarget | null>(null)
  const createTrigger = useRef<HTMLButtonElement>(null)
  const originId = useRef<string | null>(null)
  const dirty = (Object.keys(draft) as (keyof TransactionDraft)[]).some(key => draft[key] !== initial[key])
  const protectedDraft = dirty || Boolean(pending) || Boolean(busy)

  useEffect(() => {
    if (!protectedDraft) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [protectedDraft])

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

  function resetEditor(focus: FocusTarget) {
    reading.current?.abort()
    reading.current = null
    const next = emptyTransaction()
    nextFocus.current = focus
    setEditor({ mode: 'create' })
    setInitial(next)
    setDraft(next)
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
      const baseline = draftFromItem(item)
      nextFocus.current = 'form'
      setInitial(baseline)
      setDraft(baseline)
      setEditor({ mode: 'edit', item })
    } catch (reason) {
      if (signal.aborted) return
      const status = reason instanceof ApiError ? reason.status : 0
      if (status === 401) expire(token)
      if (signal.aborted) return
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
        break
      case 'delete':
        if (editor.mode === 'edit' && !pending)
          void run({ action: 'delete', operation: newOperation(editor.item.id, 'DELETE') })
    }
  }

  function change(fieldName: keyof Draft, value: string) {
    setDraft(previous => ({ ...previous, [fieldName]: value }))
    setError(null)
    setSaved(null)
  }

  function changeKind(kind: Kind) {
    setDraft(previous => ({ ...previous, kind, category: '' }))
    setError(null)
    setSaved(null)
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
      if (lifetime.aborted) return
      resetEditor(mutation.action === 'create' ? 'trigger' : 'form')
      setVisible(false)
      if (result.returnId) nextFocus.current = null
      setSaved(result)
      onSaved(result)
    } catch (reason) {
      if (lifetime.aborted) return
      const status = reason instanceof ApiError ? reason.status : 0
      if (status === 401) expire(token)
      if (lifetime.aborted) return
      const failure = describeFailure(mutation, status, verify, Boolean(pending))
      if (failure.pending) setPending(mutation)
      setError({ message: failure.message })
    } finally {
      flight.current = false
      if (!lifetime.aborted) setBusy('')
    }
  }

  return {
    editor,
    draft,
    dirty,
    saved,
    error,
    busy,
    visible,
    pendingAction: pending?.action,
    change,
    changeKind,
    save,
    choose,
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
    focus: { descriptionInput, formTitle, submitButton, verifyButton },
    confirmation,
    cancelConfirmation: () => setConfirmation(null),
    confirm: () => {
      if (!confirmation) return
      setConfirmation(null)
      proceed(confirmation)
    },
  }
}
