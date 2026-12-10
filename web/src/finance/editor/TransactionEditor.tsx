import { useLayoutEffect, useRef, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { categoriesFor } from '../model/categories'
import { today } from '../model/dates'
import { amountText, parseAmount } from '../model/money'
import type { Draft } from '../model/transaction'
import {
  destructiveOutline,
  eyebrow,
  feedback,
  field,
  fields,
  label,
  notice,
  panel,
  primary,
  secondary,
  subtitle,
} from '../../ui/classes'
import { ConfirmDialog } from './ConfirmDialog'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
}

export function TransactionEditor({ controller }: Props) {
  const { editor, draft, busy, dirty, error, pendingAction, change, choose, confirmation, visible } = controller
  const { descriptionInput, formTitle, submitButton, verifyButton } = controller.focus
  const modal = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = modal.current
    if (visible) node?.showModal()
    else node?.close()
  }, [visible])

  function wrapTab(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return
    const controls = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled:not([type="radio"]), input[type="radio"]:enabled:checked, select:enabled',
      ),
    ]
    const first = controls[0]
    const last = controls.at(-1)
    if (!first || !last) {
      event.preventDefault()
      return
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    }
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalid = controller.save()
    if (invalid) event.currentTarget.querySelector<HTMLElement>(`[name=${invalid}]`)?.focus()
  }

  function fieldProps(name: keyof Draft) {
    return {
      className: field,
      name,
      value: draft[name],
      required: true,
      'aria-invalid': error?.field === name || undefined,
      'aria-describedby': error?.field === name ? 'expense-error' : undefined,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => change(name, event.target.value),
    }
  }

  function fieldError(name: keyof Draft) {
    return error?.field === name ? (
      <p id="expense-error" className={`mt-1.5 ${feedback}`} role="alert">
        {error.message}
      </p>
    ) : null
  }

  function changeAmount(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const raw = input.value
    // Apply the same whitespace rule as save before choosing centavos or decimal reais.
    const text = raw.trim()
    const native = event.nativeEvent as InputEvent
    const digits = text.replace(/\D/g, '')
    const caret = input.selectionStart ?? raw.length
    const decimalText =
      /[.,]/.test(text) &&
      (native.inputType === 'insertFromPaste' ||
        native.inputType === 'insertFromDrop' ||
        /[.,]/.test(native.data ?? '') ||
        (draft.amount !== '' && parseAmount(draft.amount) === null))
    let value = raw
    if (decimalText) {
      const cents = parseAmount(text)
      if (cents !== null && Number.isSafeInteger(cents)) value = amountText(cents)
    } else if (/^[\d.,]*$/.test(text)) {
      const significant = digits.replace(/^0+/, '')
      if (!digits || (!significant && draft.amount === '0,00' && native.inputType?.startsWith('delete'))) value = ''
      else if (significant.length <= 15) value = amountText(Number(significant))
    }
    if (value !== raw) {
      // Restore the caret by digit, not by the separators added by formatting.
      let remaining = raw.slice(caret).replace(/\D/g, '').length
      let position = value.length
      if (remaining > 0) {
        while (position > 0 && remaining > 0) {
          if (/\d/.test(value[--position])) remaining--
        }
        if (
          /[.,]/.test(value[position - 1] ?? '') &&
          (native.inputType === 'deleteContentBackward' || /[.,]/.test(raw[caret] ?? ''))
        )
          position--
      }
      input.value = value
      input.setSelectionRange(position, position)
    }
    change('amount', value)
  }

  const editing = editor.mode === 'edit'
  const noForm = editor.mode === 'loading' || editor.mode === 'error'
  const heading = editor.mode !== 'create' ? 'Editar lançamento' : 'Nova transação'
  const savingLabel =
    pendingAction === 'create'
      ? 'Tentar salvar novamente'
      : editing
        ? 'Salvar alterações'
        : draft.kind === 'expense'
          ? 'Salvar despesa'
          : 'Salvar receita'

  return (
    <>
      <dialog
        ref={modal}
        id="transaction-dialog"
        aria-labelledby="expense-title"
        onKeyDown={wrapTab}
        onCancel={event => {
          event.preventDefault()
          choose({ action: 'reset' })
        }}
        className={`expense inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[92dvh] w-full max-w-none overscroll-contain rounded-b-none p-4 shadow-lg backdrop:bg-(--backdrop) sm:inset-0 sm:m-auto sm:w-[calc(100%-2rem)] sm:max-w-lg sm:rounded-b-lg sm:p-6 ${panel}`}
      >
        <div className="flex items-center justify-between gap-2">
          <p className={eyebrow}>Carteira / Lançamentos</p>
          <button
            type="button"
            className={secondary}
            disabled={Boolean(busy || pendingAction)}
            onClick={() => choose({ action: 'reset' })}
          >
            Fechar
          </button>
        </div>
        <h2 id="expense-title" ref={formTitle} tabIndex={-1} className={`scroll-mt-4 ${subtitle}`}>
          {heading}
        </h2>
        {editor.mode === 'edit' && (
          <p className="mt-2 text-sm text-(--muted) [overflow-wrap:anywhere]">{`Editando: ${editor.item.description}`}</p>
        )}
        {noForm ? (
          <div className="mt-4 grid gap-3">
            {editor.mode === 'loading' ? (
              <p className={notice} role="status">
                Carregando lançamento…
              </p>
            ) : (
              <p className={feedback} role="alert">
                {editor.unavailable
                  ? 'Lançamento não encontrado ou indisponível.'
                  : 'Não foi possível carregar o lançamento.'}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {editor.mode === 'error' && !editor.unavailable ? (
                <button type="button" className={primary} onClick={controller.retryRead}>
                  Tentar carregar novamente
                </button>
              ) : null}
              <button type="button" className={secondary} onClick={() => choose({ action: 'reset' })}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <form className={`mt-4 ${fields}`} onSubmit={submit} autoComplete="off" noValidate aria-busy={Boolean(busy)}>
            <fieldset
              className={`${fields} grid-cols-2`}
              disabled={Boolean(busy || pendingAction)}
              aria-label={draft.kind === 'expense' ? 'Dados da despesa' : 'Dados da receita'}
            >
              <fieldset className="col-span-2 grid grid-cols-2 gap-2">
                <legend className={label}>Tipo</legend>
                {(['expense', 'income'] as const).map(kind => (
                  <label key={kind} className="mt-1.5">
                    <input
                      className="peer sr-only"
                      type="radio"
                      name="kind"
                      value={kind}
                      checked={draft.kind === kind}
                      onChange={() => controller.changeKind(kind)}
                    />
                    <span className="grid min-h-11 cursor-pointer place-items-center rounded-xs border border-(--action-hover) px-2 text-sm font-bold text-(--action-hover) peer-checked:border-(--action) peer-checked:bg-(--action) peer-checked:text-(--paper) peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-(--focus) peer-disabled:cursor-not-allowed peer-disabled:opacity-[.68]">
                      {kind === 'expense' ? 'Despesa' : 'Receita'}
                    </span>
                  </label>
                ))}
              </fieldset>
              <div className="col-span-2">
                <label className={label} htmlFor="expense-description">
                  Descrição
                </label>
                <input
                  id="expense-description"
                  {...fieldProps('description')}
                  ref={descriptionInput}
                  placeholder={draft.kind === 'expense' ? 'Ex.: Almoço' : 'Ex.: Salário'}
                />
                {fieldError('description')}
              </div>
              <div className="min-w-0">
                <label className={label} htmlFor="expense-amount">
                  Valor (R$)
                </label>
                <input
                  id="expense-amount"
                  {...fieldProps('amount')}
                  onChange={changeAmount}
                  inputMode="numeric"
                  placeholder="0,00"
                  aria-describedby={
                    error?.field === 'amount' ? 'expense-error expense-amount-help' : 'expense-amount-help'
                  }
                />
                <p id="expense-amount-help" className="mt-1.5 text-xs text-(--muted)">
                  Só números: 1234 vira 12,34.
                </p>
                {fieldError('amount')}
              </div>
              <div className="min-w-0">
                <label className={label} htmlFor="expense-date">
                  Data
                </label>
                <input id="expense-date" {...fieldProps('date')} type="date" min="0001-01-01" max={today()} />
                {fieldError('date')}
              </div>
              <div className="col-span-2">
                <label className={label} htmlFor="expense-category">
                  Categoria
                </label>
                <select id="expense-category" {...fieldProps('category')}>
                  <option value="">Selecione</option>
                  {Object.entries(categoriesFor(draft.kind)).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                {fieldError('category')}
              </div>
            </fieldset>
            {error && !error.field ? (
              <p className={feedback} role="alert">
                {error.message}
              </p>
            ) : null}
            {pendingAction && (
              <p className="text-sm text-(--muted)">Resolva a operação pendente para fechar o formulário.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {!pendingAction && (
                <button
                  type="button"
                  className={`border-(--action-hover)! ${secondary}`}
                  disabled={Boolean(busy)}
                  onClick={() => choose({ action: 'reset' })}
                >
                  Cancelar
                </button>
              )}
              {pendingAction && pendingAction !== 'create' ? (
                <button
                  type="button"
                  ref={verifyButton}
                  className={`${primary} flex-1`}
                  disabled={Boolean(busy)}
                  onClick={controller.verify}
                >
                  {' '}
                  {busy || 'Verificar operação'}
                </button>
              ) : busy && busy !== 'Salvando…' ? (
                <p className={notice} role="status">
                  {busy}
                </p>
              ) : (
                <button className={`${primary} flex-1`} type="submit" ref={submitButton} disabled={Boolean(busy)}>
                  {busy || savingLabel}
                </button>
              )}
            </div>
            {editing && !pendingAction ? (
              <button
                type="button"
                className={`${destructiveOutline} justify-self-start`}
                disabled={Boolean(busy)}
                onClick={() => choose({ action: 'delete' })}
              >
                Excluir lançamento
              </button>
            ) : null}
          </form>
        )}
      </dialog>

      {confirmation ? (
        <ConfirmDialog
          confirmation={confirmation}
          title={editor.mode === 'edit' ? editor.item.description : ''}
          dirty={dirty}
          uncertain={Boolean(pendingAction)}
          overEditor={visible}
          close={controller.cancelConfirmation}
          confirm={controller.confirm}
        />
      ) : null}
    </>
  )
}
