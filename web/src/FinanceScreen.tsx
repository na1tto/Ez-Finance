import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiError, createTransaction, getTransaction, mutateTransaction, verifyOperation, type Operation } from './api'
import { categoriesFor, draftFromItem, emptyTransaction, monthLabel, normalizeTransaction, today, type Draft, type Item, type Kind, type TransactionDraft, type TransactionFields } from './finance'
import { destructive, destructiveOutline, dialogActions, eyebrow, feedback, field, fields, label, notice, panel, primary, secondary, subtitle } from './finance-style'
import { CardsWorkspace } from './FinanceOverview'
import { FinanceShell, type FinanceView } from './FinanceShell'
import { MonthlySummary } from './MonthlySummary'
import { useMonthly } from './use-monthly'

type Props = { email?: string; token: string; lifetime: AbortSignal; expire: (token: string) => void; signOut: () => void }
type Editor = { mode: 'create' } | { mode: 'loading'; id: string } | { mode: 'error'; id: string; unavailable: boolean } | { mode: 'edit'; item: Item }
type Mutation = { action: 'create'; item: Item } | { action: 'update'; operation: Operation; body: TransactionFields } | { action: 'delete'; operation: Operation }
type Saved = { message: string; fields?: TransactionFields }
type Confirmation = { action: 'exit' | 'reset' | 'delete' } | { action: 'open'; id: string }
const sessionWarning = 'A operação pode já ter sido gravada. Confira o resumo antes de repetir.'

export function FinanceScreen({ email, token, lifetime, expire, signOut }: Props) {
  const monthly = useMonthly(token, lifetime, expire)
  const [view, setView] = useState<FinanceView>('wallet')
  const [editor, setEditor] = useState<Editor>({ mode: 'create' })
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
  const nextFocus = useRef<'form' | 'result' | 'row' | null>(null)
  const originId = useRef<string | null>(null)
  const dirty = (Object.keys(draft) as (keyof TransactionDraft)[]).some(key => draft[key] !== initial[key])
  const protectedDraft = dirty || Boolean(pending) || Boolean(busy)

  useEffect(() => {
    if (!protectedDraft) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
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
      else formTitle.current?.focus()
    } else if (pending?.action === 'create') submitButton.current?.focus()
    else if (pending) verifyButton.current?.focus()
    else if (target === 'form' && descriptionInput.current) descriptionInput.current.focus()
    else formTitle.current?.focus()
  }, [busy, editor, pending])

  function resetEditor(focus: 'form' | 'row' | 'result') {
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
    if (flight.current || lifetime.aborted || (action.action === 'open' && editor.mode === 'edit' && editor.item.id === action.id)) return
    if (action.action === 'delete' || protectedDraft) setConfirmation(action)
    else proceed(action)
  }

  function proceed(action: Confirmation) {
    if (flight.current || lifetime.aborted) return
    switch (action.action) {
      case 'exit': signOut(); break
      case 'open': void open(action.id); break
      case 'reset': resetEditor(editor.mode === 'create' ? 'form' : 'row'); break
      case 'delete':
        if (editor.mode === 'edit' && !pending) void run({ action: 'delete', operation: newOperation(editor.item.id, 'DELETE') })
    }
  }

  function change(fieldName: keyof Draft, value: string) {
    setDraft(previous => ({ ...previous, [fieldName]: value }))
    setError(null)
    setSaved(null)
  }

  function fieldProps(name: keyof Draft) {
    return {
      className: field, name, value: draft[name], required: true,
      'aria-invalid': error?.field === name || undefined,
      'aria-describedby': error?.field === name ? 'expense-error' : undefined,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => change(name, event.target.value),
    }
  }

  function fieldError(name: keyof Draft) {
    return error?.field === name ? <p id="expense-error" className={`mt-1.5 ${feedback}`} role="alert">{error.message}</p> : null
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (flight.current || lifetime.aborted || (editor.mode !== 'create' && editor.mode !== 'edit')) return
    if (pending) {
      if (pending.action === 'create') void run(pending)
      return
    }
    const body = normalizeTransaction(draft, today())
    if ('field' in body) {
      setError(body)
      event.currentTarget.querySelector<HTMLElement>(`[name=${body.field}]`)?.focus()
      return
    }
    void (editor.mode === 'edit'
      ? run({ action: 'update', operation: newOperation(editor.item.id, 'PUT'), body })
      : run({ action: 'create', item: { id: crypto.randomUUID(), ...body } }))
  }

  async function run(mutation: Mutation, verify = false) {
    if (flight.current || lifetime.aborted) return
    flight.current = true
    nextFocus.current = 'form'
    setBusy(verify ? 'Verificando…' : mutation.action === 'delete' ? 'Excluindo…' : 'Salvando…')
    setError(null)
    setSaved(null)
    const access = { token, signal: lifetime }
    try {
      let result: Saved
      if (mutation.action === 'create') {
        const item = await createTransaction(access, mutation.item)
        result = { message: item.kind === 'expense' ? 'Despesa salva.' : 'Receita salva.', fields: item }
      } else {
        if (verify) await verifyOperation(access, mutation.operation)
        else await mutateTransaction(access, mutation.operation, mutation.action === 'update' ? mutation.body : undefined)
        result = mutation.action === 'update' ? { message: 'Lançamento atualizado.', fields: mutation.body } : { message: 'Lançamento excluído.' }
      }
      if (lifetime.aborted) return
      resetEditor('form')
      setSaved(result)
      monthly.reload()
    } catch (reason) {
      if (lifetime.aborted) return
      const status = reason instanceof ApiError ? reason.status : 0
      if (status === 401) expire(token)
      if (lifetime.aborted) return
      if (!verify && !pending && (status === 400 || status === 404 || status === 401)) {
        setError({ message: status === 404 ? 'Lançamento não encontrado ou indisponível.'
          : status === 401 ? 'A sessão mudou. Tente novamente.' : 'A API rejeitou os dados. Confira os campos antes de enviar novamente.' })
      } else {
        setPending(mutation)
        const kind = mutation.action === 'create' && mutation.item.kind === 'expense' ? 'a despesa' : 'a receita'
        setError({ message: mutation.action === 'create' ? status === 409
          ? 'A API informou um conflito. Confira o resumo antes de lançar novamente. Esta tentativa mantém os mesmos dados.'
          : `Não foi possível confirmar a gravação. Tente novamente com os mesmos dados para não duplicar ${kind}.`
          : verify ? 'A operação continua sem confirmação. A consulta não comprovou a alteração.'
          : 'Não foi possível confirmar a operação. Verifique o resultado antes de tentar outra alteração.' })
      }
    } finally {
      flight.current = false
      if (!lifetime.aborted) setBusy('')
    }
  }

  const editing = editor.mode === 'edit'
  const noForm = editor.mode === 'loading' || editor.mode === 'error'
  const heading = editor.mode !== 'create' ? 'Editar lançamento' : draft.kind === 'expense' ? 'Nova despesa' : 'Nova receita'
  const savingLabel = pending?.action === 'create' ? 'Tentar salvar novamente'
    : editing ? 'Salvar alterações' : draft.kind === 'expense' ? 'Salvar despesa' : 'Salvar receita'
  const { query } = monthly
  const outside = saved?.fields && (!saved.fields.occurredOn.startsWith(`${query.month}-`) || (query.category && query.category !== saved.fields.categoryId))
  const showEditor = view === 'wallet' || view === 'transactions'

  return <>
    <FinanceShell view={view} email={email} busy={Boolean(busy)} select={setView} signOut={() => choose({ action: 'exit' })} editor={showEditor}>
      {view === 'cards' ? <CardsWorkspace openAnalytics={() => setView('analytics')} /> : view === 'settings' ? <section className={`min-w-0 p-5 ${panel}`}>
        <p className={eyebrow}>Preferências</p>
        <h2 className={subtitle}>Minha conta</h2>
        <p className="mt-3 text-sm [overflow-wrap:anywhere]">{email}</p>
        <p className="mt-2 text-sm text-[--muted]">Mais opções de configuração em breve.</p>
        <a className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[--action]" href="/diagnostico">Diagnóstico local</a>
      </section> : <MonthlySummary monthly={monthly} open={id => choose({ action: 'open', id })} locked={Boolean(busy)} view={view} openCards={() => setView('cards')} />}
      <section hidden={!showEditor} className={`expense min-w-0 p-[clamp(1rem,3vw,1.5rem)] ${panel}`} aria-labelledby="expense-title">
        <p className={eyebrow}>Registro</p>
        <h2 id="expense-title" ref={formTitle} tabIndex={-1} className={`scroll-mt-4 ${subtitle}`}>{heading}</h2>
        {noForm ? <div className="mt-4 grid gap-3">
          {editor.mode === 'loading' ? <p className={notice} role="status">Carregando lançamento…</p> : <p className={feedback} role="alert">
            {editor.unavailable ? 'Lançamento não encontrado ou indisponível.' : 'Não foi possível carregar o lançamento.'}
          </p>}
          <div className="flex flex-wrap gap-2">
            {editor.mode === 'error' && !editor.unavailable ? <button type="button" className={primary} onClick={() => void open(editor.id)}>Tentar carregar novamente</button> : null}
            <button type="button" className={secondary} onClick={() => choose({ action: 'reset' })}>Cancelar</button>
          </div>
        </div> : <form className={`mt-4 ${fields}`} onSubmit={save} autoComplete="off" noValidate aria-busy={Boolean(busy)}>
          <fieldset className={`${fields} md:grid-cols-2`} disabled={Boolean(busy || pending)} aria-label={draft.kind === 'expense' ? 'Dados da despesa' : 'Dados da receita'}>
            <div><label className={label} htmlFor="expense-kind">Tipo</label><select className={field} id="expense-kind" name="kind" value={draft.kind} onChange={event => {
              const kind = event.target.value as Kind
              setDraft(previous => ({ ...previous, kind, category: '' }))
              setError(null)
              setSaved(null)
            }}><option value="expense">Despesa</option><option value="income">Receita</option></select></div>
            <div><label className={label} htmlFor="expense-description">Descrição</label><input id="expense-description" {...fieldProps('description')} ref={descriptionInput} placeholder={draft.kind === 'expense' ? 'Ex.: Almoço' : 'Ex.: Salário'} />{fieldError('description')}</div>
            <div><label className={label} htmlFor="expense-amount">Valor (R$)</label><input id="expense-amount" {...fieldProps('amount')} inputMode="decimal" placeholder="0,00" />{fieldError('amount')}</div>
            <div><label className={label} htmlFor="expense-date">Data</label><input id="expense-date" {...fieldProps('date')} type="date" min="0001-01-01" max={today()} />{fieldError('date')}</div>
            <div><label className={label} htmlFor="expense-category">Categoria</label><select id="expense-category" {...fieldProps('category')}><option value="">Selecione</option>
              {Object.entries(categoriesFor(draft.kind)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>{fieldError('category')}</div>
          </fieldset>
          {error && !error.field ? <p className={feedback} role="alert">{error.message}</p> : null}
          {pending && pending.action !== 'create' ? <button type="button" ref={verifyButton} className={primary} disabled={Boolean(busy)} onClick={() => void run(pending, true)}> {busy || 'Verificar operação'}</button>
            : busy && busy !== 'Salvando…' ? <p className={notice} role="status">{busy}</p>
            : <button className={primary} type="submit" ref={submitButton} disabled={Boolean(busy)}>{busy || savingLabel}</button>}
          {editing || dirty || pending ? <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={Boolean(busy)} onClick={() => choose({ action: 'reset' })}>Cancelar</button>
            {editing && !pending ? <button type="button" className={destructiveOutline} disabled={Boolean(busy)} onClick={() => choose({ action: 'delete' })}>Excluir lançamento</button> : null}
          </div> : null}
        </form>}
        <div role="status">{saved ? <div className={`mt-3 ${notice}`}>
          {saved.message === 'Despesa salva.' && outside && saved.fields
            ? <p>{`Despesa salva em ${monthLabel(saved.fields.occurredOn.slice(0, 7))}. Ela não faz parte do recorte selecionado.`}</p>
            : <><p>{saved.message}</p>{outside ? <p>O lançamento não faz parte do recorte selecionado.</p> : null}</>}
        </div> : null}</div>
      </section>
    </FinanceShell>
    {confirmation ? <ConfirmDialog confirmation={confirmation} title={editor.mode === 'edit' ? editor.item.description : ''} dirty={dirty} uncertain={Boolean(pending)}
      close={() => setConfirmation(null)} confirm={() => { setConfirmation(null); proceed(confirmation) }} /> : null}
  </>
}

function newOperation(id: string, method: Operation['method']): Operation {
  return { id, operationId: crypto.randomUUID(), method }
}

function ConfirmDialog({ confirmation, title, dirty, uncertain, close, confirm }: {
  confirmation: Confirmation; title: string; dirty: boolean; uncertain: boolean; close: () => void; confirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const deleting = confirmation.action === 'delete'
  const exiting = confirmation.action === 'exit'
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    cancel.current?.focus()
    return () => { dialog?.close() }
  }, [])
  return <dialog ref={ref} className={`m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overscroll-contain p-5 text-[--ink] backdrop:bg-[rgb(29_59_49_/_0.45)] ${panel}`}
    onCancel={event => { event.preventDefault(); ref.current?.close(); close() }} aria-labelledby="confirmation-title" aria-describedby="confirmation-help">
    <h2 className={subtitle} id="confirmation-title">{deleting ? 'Excluir lançamento?' : exiting ? 'Sair da conta?' : 'Descartar alterações?'}</h2>
    <p className="mt-3 [overflow-wrap:anywhere]" id="confirmation-help">{deleting
      ? <>O lançamento <strong>{title}</strong> será excluído permanentemente.{dirty ? ' As alterações não salvas também serão descartadas após a exclusão.' : ''}</>
      : uncertain ? sessionWarning : 'Os dados não salvos do formulário serão descartados.'}</p>
    <div className={dialogActions}>
      <button type="button" className={secondary} ref={cancel} onClick={() => { ref.current?.close(); close() }}>{deleting ? 'Cancelar' : 'Continuar editando'}</button>
      <button type="button" className={destructive} onClick={() => { ref.current?.close(); confirm() }}>{deleting ? 'Excluir' : exiting ? 'Sair mesmo assim' : 'Descartar alterações'}</button>
    </div>
  </dialog>
}
