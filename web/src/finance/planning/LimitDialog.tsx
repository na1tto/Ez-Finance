import { useLayoutEffect, useRef, type SubmitEvent } from 'react'
import { CategoryIcon } from '../../ui/CategoryIcon'
import {
  destructiveOutline,
  feedback,
  field,
  fields,
  info,
  label,
  primary,
  secondary,
  subtitle,
} from '../../ui/classes'
import { SheetDialog } from '../../ui/SheetDialog'
import { maskAmount } from '../editor/amountInput'
import { categories } from '../model/categories'
import { monthLabel } from '../model/dates'
import type { LimitTarget, useLimitEditor } from './useLimitEditor'

export function LimitDialog({
  editor: { amount, busy, error, change, save, remove, cancel },
  target: { month, categoryId, limitCents },
}: {
  editor: ReturnType<typeof useLimitEditor>
  target: LimitTarget
}) {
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
    else if (error) input.current?.focus()
  }, [sending, error])

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    save()
  }

  return (
    <SheetDialog open labelledBy="limit-title" locked={sending} dismiss={cancel} className="sm:max-w-md">
      <div className="flex items-center gap-3">
        <CategoryIcon category={categoryId} />
        <h2 id="limit-title" ref={title} tabIndex={-1} className={`min-w-0 ${subtitle}`}>
          Limite de {categories[categoryId]}
        </h2>
      </div>
      <form className={`mt-4 ${fields}`} onSubmit={submit} autoComplete="off" noValidate aria-busy={sending}>
        {error && !error.inField ? (
          <p className={feedback} role="alert">
            {error.message}
          </p>
        ) : null}
        <fieldset className={fields} disabled={sending}>
          <div className="min-w-0">
            <label className={label} htmlFor="limit-amount">
              Limite por mês (R$)
            </label>
            <input
              id="limit-amount"
              ref={input}
              className={field}
              value={amount}
              onChange={event => change(maskAmount(event, amount))}
              inputMode="numeric"
              placeholder="0,00"
              required
              aria-invalid={error?.inField || undefined}
              aria-describedby={error?.inField ? 'limit-error limit-help' : 'limit-help'}
            />
            {error?.inField ? (
              <p id="limit-error" className="mt-2 type-ui text-(--text-danger)" role="alert">
                {error.message}
              </p>
            ) : null}
          </div>
          <p id="limit-help" className={info}>
            Vale a partir de {monthLabel(month)}. Meses anteriores não mudam.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`border-(--border-accent)! ${secondary}`} onClick={cancel}>
              Cancelar
            </button>
            <button type="submit" className={`${primary} flex-1`}>
              {busy === 'Salvando…' ? busy : 'Salvar limite'}
            </button>
          </div>
          {limitCents === null ? null : (
            <button type="button" className={`${destructiveOutline} justify-self-start`} onClick={remove}>
              {busy === 'Removendo…' ? busy : 'Remover limite'}
            </button>
          )}
        </fieldset>
      </form>
      <p role="status" className="sr-only">
        {busy}
      </p>
    </SheetDialog>
  )
}
