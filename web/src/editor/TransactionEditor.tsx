import type { ChangeEvent, FormEvent } from 'react'
import { amountText, categoriesFor, monthLabel, parseAmount, today, type Category, type Draft, type Kind } from '../finance'
import { destructiveOutline, eyebrow, feedback, field, fields, label, notice, panel, primary, secondary, subtitle } from '../finance-style'
import { ConfirmDialog } from './ConfirmDialog'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
  visible: boolean
  highlighted: boolean
  query: { month: string; category: Category | '' }
}

export function TransactionEditor({ controller, visible, highlighted, query }: Props) {
  const { editor, draft, busy, dirty, saved, error, pendingAction, change, choose, confirmation } = controller
  const { descriptionInput, formTitle, submitButton, verifyButton } = controller.focus

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalid = controller.save()
    if (invalid) event.currentTarget.querySelector<HTMLElement>(`[name=${invalid}]`)?.focus()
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

  function changeAmount(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const raw = input.value
    // Apply the same whitespace rule as save before choosing centavos or decimal reais.
    const text = raw.trim()
    const native = event.nativeEvent as InputEvent
    const digits = text.replace(/\D/g, '')
    const caret = input.selectionStart ?? raw.length
    const decimalText = /[.,]/.test(text) && (native.inputType === 'insertFromPaste' ||
      native.inputType === 'insertFromDrop' || /[.,]/.test(native.data ?? '') ||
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
        if (/[.,]/.test(value[position - 1] ?? '') &&
            (native.inputType === 'deleteContentBackward' || /[.,]/.test(raw[caret] ?? ''))) position--
      }
      input.value = value
      input.setSelectionRange(position, position)
    }
    change('amount', value)
  }

  const editing = editor.mode === 'edit'
  const noForm = editor.mode === 'loading' || editor.mode === 'error'
  const heading = editor.mode !== 'create' ? 'Editar lançamento' : 'Nova transação'
  const savingLabel = pendingAction === 'create' ? 'Tentar salvar novamente'
    : editing ? 'Salvar alterações' : draft.kind === 'expense' ? 'Salvar despesa' : 'Salvar receita'
  const outside = saved?.fields && (!saved.fields.occurredOn.startsWith(`${query.month}-`) || (query.category && query.category !== saved.fields.categoryId))
  return <>
    <section hidden={!visible} data-highlighted={highlighted || undefined} aria-labelledby="expense-title"
      className={`expense min-w-0 p-[clamp(1rem,3vw,1.5rem)] ${panel} data-[highlighted=true]:bg-(--hover) motion-safe:transition-[background-color] motion-safe:duration-500 motion-safe:ease-out motion-safe:data-[highlighted=true]:duration-0`}>
      <p className={eyebrow}>Registro</p>
      <h2 id="expense-title" ref={formTitle} tabIndex={-1} className={`scroll-mt-4 ${subtitle}`}>{heading}</h2>
      {editor.mode === 'edit' && <p className="mt-2 text-sm text-(--muted) [overflow-wrap:anywhere]">{`Editando: ${editor.item.description}`}</p>}
      {noForm ? <div className="mt-4 grid gap-3">
        {editor.mode === 'loading' ? <p className={notice} role="status">Carregando lançamento…</p> : <p className={feedback} role="alert">
          {editor.unavailable ? 'Lançamento não encontrado ou indisponível.' : 'Não foi possível carregar o lançamento.'}
        </p>}
        <div className="flex flex-wrap gap-2">
          {editor.mode === 'error' && !editor.unavailable ? <button type="button" className={primary} onClick={controller.retryRead}>Tentar carregar novamente</button> : null}
          <button type="button" className={secondary} onClick={() => choose({ action: 'reset' })}>Cancelar</button>
        </div>
      </div> : <form className={`mt-4 ${fields}`} onSubmit={submit} autoComplete="off" noValidate aria-busy={Boolean(busy)}>
        <fieldset className={`${fields} md:grid-cols-2`} disabled={Boolean(busy || pendingAction)} aria-label={draft.kind === 'expense' ? 'Dados da despesa' : 'Dados da receita'}>
          <div><label className={label} htmlFor="expense-kind">Tipo</label><select className={field} id="expense-kind" name="kind" value={draft.kind} onChange={event => controller.changeKind(event.target.value as Kind)}><option value="expense">Despesa</option><option value="income">Receita</option></select></div>
          <div><label className={label} htmlFor="expense-description">Descrição</label><input id="expense-description" {...fieldProps('description')} ref={descriptionInput} placeholder={draft.kind === 'expense' ? 'Ex.: Almoço' : 'Ex.: Salário'} />{fieldError('description')}</div>
          <div>
            <label className={label} htmlFor="expense-amount">Valor (R$)</label>
            <input id="expense-amount" {...fieldProps('amount')} onChange={changeAmount} inputMode="numeric" placeholder="0,00"
              aria-describedby={error?.field === 'amount' ? 'expense-error expense-amount-help' : 'expense-amount-help'} />
            <p id="expense-amount-help" className="mt-1.5 text-xs text-(--muted)">Só números: 1234 vira 12,34.</p>
            {fieldError('amount')}
          </div>
          <div><label className={label} htmlFor="expense-date">Data</label><input id="expense-date" {...fieldProps('date')} type="date" min="0001-01-01" max={today()} />{fieldError('date')}</div>
          <div><label className={label} htmlFor="expense-category">Categoria</label><select id="expense-category" {...fieldProps('category')}><option value="">Selecione</option>
            {Object.entries(categoriesFor(draft.kind)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>{fieldError('category')}</div>
        </fieldset>
        {error && !error.field ? <p className={feedback} role="alert">{error.message}</p> : null}
        {pendingAction && pendingAction !== 'create' ? <button type="button" ref={verifyButton} className={`${primary} justify-self-start`} disabled={Boolean(busy)} onClick={controller.verify}> {busy || 'Verificar operação'}</button>
          : busy && busy !== 'Salvando…' ? <p className={notice} role="status">{busy}</p>
          : <button className={`${primary} justify-self-start`} type="submit" ref={submitButton} disabled={Boolean(busy)}>{busy || savingLabel}</button>}
        {editing || dirty || pendingAction ? <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} disabled={Boolean(busy)} onClick={() => choose({ action: 'reset' })}>Cancelar</button>
          {editing && !pendingAction ? <button type="button" className={destructiveOutline} disabled={Boolean(busy)} onClick={() => choose({ action: 'delete' })}>Excluir lançamento</button> : null}
        </div> : null}
      </form>}
      <div role="status">{saved ? <div className={`mt-3 rounded-lg border-s-3 p-3 text-sm ${outside ? 'border-(--link) bg-(--info-paper) text-(--link)' : 'border-(--action-hover) bg-(--success-paper) text-(--action-hover)'}`}>
        {saved.message === 'Despesa salva.' && outside && saved.fields
          ? <p>{`Despesa salva em ${monthLabel(saved.fields.occurredOn.slice(0, 7))}. Ela não faz parte do recorte selecionado.`}</p>
          : <><p>{saved.message}</p>{outside ? <p>O lançamento não faz parte do recorte selecionado.</p> : null}</>}
      </div> : null}</div>
    </section>
    {confirmation ? <ConfirmDialog confirmation={confirmation} title={editor.mode === 'edit' ? editor.item.description : ''} dirty={dirty} uncertain={Boolean(pendingAction)}
      close={controller.cancelConfirmation} confirm={controller.confirm} /> : null}
  </>
}
