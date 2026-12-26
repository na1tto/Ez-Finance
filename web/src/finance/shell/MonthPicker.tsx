import { useRef } from 'react'
import { Icon } from '../../ui/Icon'
import { monthLabel, moveMonth, today } from '../model/dates'

const arrowButton =
  'control-motion grid size-11 shrink-0 place-items-center rounded-full text-(--text-strong) hover:bg-(--surface-tint) disabled:cursor-not-allowed disabled:opacity-[.45]'

export function MonthPicker({ month, selectMonth }: { month: string; selectMonth: (month: string) => void }) {
  const current = today().slice(0, 7)
  const isCurrent = month === current
  const next = useRef<HTMLButtonElement>(null)

  // O botão some ao voltar ao mês atual: o foco passa antes para o vizinho.
  function backToCurrent() {
    next.current?.focus()
    selectMonth(current)
  }

  return (
    <div
      role="group"
      aria-label="Mês da consulta"
      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-(--surface-raised)"
    >
      <button
        type="button"
        className={arrowButton}
        aria-label="Mês anterior"
        disabled={month === '0001-01'}
        onClick={() => selectMonth(moveMonth(month, -1))}
      >
        <Icon name="chevronLeft" className="size-4.5" />
      </button>
      <div
        className={`relative flex min-h-11 min-w-[9.25rem] flex-col items-center px-1 text-center ${
          isCurrent ? 'justify-center' : 'justify-start pt-1'
        }`}
      >
        <span
          aria-live="polite"
          className="pointer-events-none relative z-10 type-ui font-semibold text-(--text-strong)"
        >
          {monthLabel(month)}
        </span>
        {isCurrent ? null : (
          <button
            type="button"
            className="control-motion absolute inset-0 z-0 flex min-h-11 items-end justify-center rounded-full pb-px type-micro font-semibold text-(--text-accent) underline underline-offset-2 hover:bg-(--surface-tint)"
            onClick={backToCurrent}
          >
            Mês atual
          </button>
        )}
      </div>
      <button
        ref={next}
        type="button"
        className={arrowButton}
        aria-label="Próximo mês"
        disabled={month === '9999-12'}
        onClick={() => selectMonth(moveMonth(month, 1))}
      >
        <Icon name="chevron" className="size-4.5" />
      </button>
    </div>
  )
}
