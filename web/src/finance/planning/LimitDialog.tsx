import { useLayoutEffect, useRef, type SubmitEvent } from 'react'
import { CategoryIcon } from '../../ui/CategoryIcon'
import { roundButton, subtitle } from '../../ui/classes'
import { Field } from '../../ui/Field'
import { Icon } from '../../ui/Icon'
import { goTo } from '../../ui/motion'
import { SheetDialog } from '../../ui/SheetDialog'
import { maskAmount } from '../editor/amountInput'
import { categories } from '../model/categories'
import { monthName } from '../model/dates'
import { LimitFooter } from './LimitFooter'
import { limitReading } from './limitReading'
import type { LimitTarget, useLimitEditor } from './useLimitEditor'

const formId = 'limit-form'

export function LimitDialog({
  editor: { amount, busy, error, change, save, remove, cancel },
  target,
}: {
  editor: ReturnType<typeof useLimitEditor>
  target: LimitTarget
}) {
  const { month, categoryId, limitCents } = target
  const title = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const sending = busy !== ''

  // Abrir seleciona o valor, como entrar no campo com Tab: digitar troca o limite inteiro.
  useLayoutEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  // Os controles ficam indisponíveis no envio: sem outro alvo, o foco sairia do diálogo.
  useLayoutEffect(() => {
    if (sending) title.current?.focus()
    else if (error) input.current?.focus({ preventScroll: true })
    const highlight = error?.inField && input.current?.closest<HTMLElement>('[data-highlight]')
    if (highlight) goTo(highlight)
  }, [sending, error])

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    save()
  }

  return (
    <SheetDialog
      open
      labelledBy="limit-title"
      locked={sending}
      dismiss={cancel}
      // No celular o painel tem só a altura do conteúdo, que não muda enquanto ele está aberto.
      className="max-sm:h-auto! max-sm:max-h-[95dvh]!"
      header={
        <header className="flex shrink-0 items-center gap-3 px-4 pt-4 pb-3 short:pt-2 short:pb-1 sm:px-6">
          <CategoryIcon category={categoryId} />
          <h2
            id="limit-title"
            ref={title}
            tabIndex={-1}
            className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${subtitle}`}
          >
            Limite de {categories[categoryId]}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            className={`${roundButton} enabled:hover:bg-(--surface-control)`}
            disabled={sending}
            onClick={cancel}
          >
            <Icon name="close" />
          </button>
        </header>
      }
      footer={
        <LimitFooter
          form={formId}
          busy={busy}
          error={error && !error.inField ? error.message : undefined}
          remove={limitCents === null ? undefined : remove}
        />
      }
    >
      {/* A folga embaixo é o espaço do erro, que cresce do rodapé para cima. */}
      <form
        id={formId}
        className="pt-2 pb-8 max-sm:min-h-72"
        onSubmit={submit}
        autoComplete="off"
        noValidate
        aria-busy={sending}
      >
        <fieldset className="grid min-w-0 gap-4" disabled={sending} aria-label="Valor do limite">
          <Field
            id="limit-amount"
            label="Quanto por mês?"
            error={error?.inField ? error.message : undefined}
            describedBy="limit-help"
            look="hero"
          >
            {control => (
              <div className="flex items-baseline gap-2">
                <span aria-hidden="true" className="type-title">
                  R$
                </span>
                <input
                  {...control}
                  ref={input}
                  value={amount}
                  onChange={event => change(maskAmount(event, amount))}
                  inputMode="numeric"
                  placeholder="0,00"
                  required
                />
              </div>
            )}
          </Field>
          {/* Duas linhas reservadas: a frase muda a cada tecla e não pode mover o que vem depois. */}
          <p id="limit-reading" aria-live="polite" className="min-h-[2lh] type-body font-semibold tabular-nums">
            {limitReading({ ...target, amount })}
          </p>
          <p id="limit-help" className="type-ui text-(--text-muted)">
            Vale a partir de {monthName(month)}. Os meses anteriores não mudam.
          </p>
        </fieldset>
      </form>
    </SheetDialog>
  )
}
