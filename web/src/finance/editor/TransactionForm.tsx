import type { ChangeEvent, SubmitEvent } from 'react'
import { categoriesFor } from '../model/categories'
import { today } from '../model/dates'
import type { Draft } from '../model/transaction'
import { destructiveOutline, feedback, field, fields, label, notice, primary, secondary } from '../../ui/classes'
import { formatAmountInput } from './amountInput'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
}

const kindOption =
  'grid min-h-11 cursor-pointer place-items-center rounded-xs border border-(--action-hover) px-2 text-sm font-bold text-(--action-hover) peer-checked:border-(--action) peer-checked:bg-(--action) peer-checked:text-(--paper) peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-(--focus) peer-disabled:cursor-not-allowed peer-disabled:opacity-[.68]'

// Formulário de criação/edição exibido dentro do diálogo do editor.
export function TransactionForm({ controller }: Props) {
  const { editor, draft, busy, error, pendingAction, change, choose } = controller
  const { descriptionInput, submitButton, verifyButton } = controller.focus

  function submit(event: SubmitEvent<HTMLFormElement>) {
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
    const native = event.nativeEvent as Partial<InputEvent>
    const { value, position } = formatAmountInput({
      raw: input.value,
      caret: input.selectionStart ?? input.value.length,
      inputType: native.inputType,
      data: native.data,
      previous: draft.amount,
    })
    if (position !== null) {
      input.value = value
      input.setSelectionRange(position, position)
    }
    change('amount', value)
  }

  const editing = editor.mode === 'edit'
  const savingLabel =
    pendingAction === 'create'
      ? 'Tentar salvar novamente'
      : editing
        ? 'Salvar alterações'
        : draft.kind === 'expense'
          ? 'Salvar despesa'
          : 'Salvar receita'

  return (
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
              <span className={kindOption}>{kind === 'expense' ? 'Despesa' : 'Receita'}</span>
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
            aria-describedby={error?.field === 'amount' ? 'expense-error expense-amount-help' : 'expense-amount-help'}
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
      {pendingAction && <p className="text-sm text-(--muted)">Resolva a operação pendente para fechar o formulário.</p>}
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
  )
}
