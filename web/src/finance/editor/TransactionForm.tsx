import type { SubmitEvent } from 'react'
import { Field } from '../../ui/Field'
import { goTo } from '../../ui/motion'
import { maskAmount } from './amountInput'
import { CategoryPicker } from './CategoryPicker'
import { DayPicker } from './DayPicker'
import { KindTabs } from './KindTabs'
import type { useTransactionEditor } from './useTransactionEditor'

type Props = {
  /** Liga o formulário ao botão de salvar, que fica no rodapé do painel. */
  id: string
  controller: ReturnType<typeof useTransactionEditor>
}

// Campos de criação e edição, no meio do painel. O rodapé (EditorFooter) tem as ações.
export function TransactionForm({ id, controller }: Props) {
  const { draft, busy, error, invalid, pendingAction, change } = controller
  const expense = draft.kind === 'expense'

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const first = controller.save()
    const input = first && event.currentTarget.querySelector<HTMLElement>(`[name=${first}]`)
    if (!input) return
    input.focus({ preventScroll: true })
    goTo(input.closest<HTMLElement>('[data-highlight]') ?? input)
  }

  return (
    <form id={id} onSubmit={submit} autoComplete="off" noValidate aria-busy={Boolean(busy)}>
      <fieldset
        className="grid min-w-0 gap-3 short:gap-2"
        disabled={Boolean(busy || pendingAction)}
        aria-label={expense ? 'Dados da despesa' : 'Dados da receita'}
      >
        <KindTabs kind={draft.kind} change={controller.changeKind} />
        <Field
          id="expense-amount"
          label={expense ? 'Quanto foi?' : 'Quanto entrou?'}
          error={invalid.amount}
          describedBy="expense-amount-help"
          look="hero"
        >
          {control => (
            <div className="flex items-baseline gap-2">
              <span aria-hidden="true" className="type-title">
                R$
              </span>
              <input
                {...control}
                ref={controller.focus.amountInput}
                name="amount"
                value={draft.amount}
                onChange={event => change('amount', maskAmount(event, draft.amount))}
                inputMode="numeric"
                placeholder="0,00"
                required
              />
            </div>
          )}
        </Field>
        <p id="expense-amount-help" className="sr-only">
          Valor em reais. Só números: 1234 vira 12,34.
        </p>
        <Field id="expense-description" label="Descrição" error={invalid.description} look="line">
          {control => (
            <input
              {...control}
              name="description"
              value={draft.description}
              onChange={event => change('description', event.target.value)}
              placeholder={expense ? 'Ex.: Almoço' : 'Ex.: Salário'}
              required
            />
          )}
        </Field>
        <CategoryPicker
          kind={draft.kind}
          value={draft.category}
          error={invalid.category}
          change={category => change('category', category)}
        />
        <DayPicker value={draft.date} error={invalid.date} change={day => change('date', day)} />
      </fieldset>
      {/* O aviso do rodapé cresce por cima do fim do formulário: esta folga deixa rolar até o último campo. */}
      {error ? <div aria-hidden="true" className="h-32" /> : null}
    </form>
  )
}
