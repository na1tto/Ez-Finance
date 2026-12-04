import type { ChangeEvent, FormEvent } from 'react'
import { categoriesFor, monthLabel, today, type Category, type Draft, type Kind } from '../finance'
import { destructiveOutline, eyebrow, feedback, field, fields, label, notice, panel, primary, secondary, subtitle } from '../finance-style'
import { ConfirmDialog } from './ConfirmDialog'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  controller: ReturnType<typeof useTransactionEditor>
  visible: boolean
  query: { month: string; category: Category | '' }
}

export function TransactionEditor({ controller, visible, query }: Props) {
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

  const editing = editor.mode === 'edit'
  const noForm = editor.mode === 'loading' || editor.mode === 'error'
  const heading = editor.mode !== 'create' ? 'Editar lançamento' : draft.kind === 'expense' ? 'Nova despesa' : 'Nova receita'
  const savingLabel = pendingAction === 'create' ? 'Tentar salvar novamente'
    : editing ? 'Salvar alterações' : draft.kind === 'expense' ? 'Salvar despesa' : 'Salvar receita'
  const outside = saved?.fields && (!saved.fields.occurredOn.startsWith(`${query.month}-`) || (query.category && query.category !== saved.fields.categoryId))
  return <>
    <section hidden={!visible} className={`expense min-w-0 p-[clamp(1rem,3vw,1.5rem)] ${panel}`} aria-labelledby="expense-title">
      <p className={eyebrow}>Registro</p>
      <h2 id="expense-title" ref={formTitle} tabIndex={-1} className={`scroll-mt-4 ${subtitle}`}>{heading}</h2>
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
          <div><label className={label} htmlFor="expense-amount">Valor (R$)</label><input id="expense-amount" {...fieldProps('amount')} inputMode="decimal" placeholder="0,00" />{fieldError('amount')}</div>
          <div><label className={label} htmlFor="expense-date">Data</label><input id="expense-date" {...fieldProps('date')} type="date" min="0001-01-01" max={today()} />{fieldError('date')}</div>
          <div><label className={label} htmlFor="expense-category">Categoria</label><select id="expense-category" {...fieldProps('category')}><option value="">Selecione</option>
            {Object.entries(categoriesFor(draft.kind)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>{fieldError('category')}</div>
        </fieldset>
        {error && !error.field ? <p className={feedback} role="alert">{error.message}</p> : null}
        {pendingAction && pendingAction !== 'create' ? <button type="button" ref={verifyButton} className={primary} disabled={Boolean(busy)} onClick={controller.verify}> {busy || 'Verificar operação'}</button>
          : busy && busy !== 'Salvando…' ? <p className={notice} role="status">{busy}</p>
          : <button className={primary} type="submit" ref={submitButton} disabled={Boolean(busy)}>{busy || savingLabel}</button>}
        {editing || dirty || pendingAction ? <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} disabled={Boolean(busy)} onClick={() => choose({ action: 'reset' })}>Cancelar</button>
          {editing && !pendingAction ? <button type="button" className={destructiveOutline} disabled={Boolean(busy)} onClick={() => choose({ action: 'delete' })}>Excluir lançamento</button> : null}
        </div> : null}
      </form>}
      <div role="status">{saved ? <div className={`mt-3 ${notice}`}>
        {saved.message === 'Despesa salva.' && outside && saved.fields
          ? <p>{`Despesa salva em ${monthLabel(saved.fields.occurredOn.slice(0, 7))}. Ela não faz parte do recorte selecionado.`}</p>
          : <><p>{saved.message}</p>{outside ? <p>O lançamento não faz parte do recorte selecionado.</p> : null}</>}
      </div> : null}</div>
    </section>
    {confirmation ? <ConfirmDialog confirmation={confirmation} title={editor.mode === 'edit' ? editor.item.description : ''} dirty={dirty} uncertain={Boolean(pendingAction)}
      close={controller.cancelConfirmation} confirm={controller.confirm} /> : null}
  </>
}
