import { useRef } from 'react'
import { field } from '../../ui/classes'
import { dayBefore, pickedDayLabel, today } from '../model/dates'
import { OptionGroup } from './OptionGroup'

const option =
  'control-motion min-h-11 w-full rounded-full border-2 border-transparent bg-(--surface-tint) px-1 type-ui whitespace-nowrap font-semibold enabled:hover:bg-(--surface-hover) aria-pressed:border-(--border-selected) aria-pressed:bg-(--surface-selected) disabled:cursor-not-allowed disabled:opacity-[.68]'

// Hoje e Ontem em um toque; "Outro dia" abre o seletor de data do navegador e passa a mostrar o dia escolhido.
export function DayPicker({
  value,
  error,
  change,
}: {
  value: string
  error?: string | undefined
  change: (day: string) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const now = today()
  const yesterday = dayBefore(now)
  const other = value !== now && value !== yesterday

  function openPicker() {
    try {
      picker.current?.showPicker()
    } catch {
      // Navegador sem `showPicker`: focar o campo abre o seletor no celular.
      picker.current?.focus()
    }
  }

  return (
    <OptionGroup id="expense-day" label="Quando" error={error} role="group">
      <div data-highlight className="mt-2 grid grid-cols-3 gap-2 rounded-full">
        <button type="button" className={option} aria-pressed={value === now} onClick={() => change(now)}>
          Hoje
        </button>
        <button type="button" className={option} aria-pressed={value === yesterday} onClick={() => change(yesterday)}>
          Ontem
        </button>
        <div className="relative">
          {/* O campo nativo fica invisível atrás do botão: dá o seletor e o lugar em que ele abre. */}
          <input
            ref={picker}
            id="expense-date"
            className={`${field} pointer-events-none absolute inset-0 mt-0! opacity-0!`}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            min="0001-01-01"
            max={now}
            value={value}
            onChange={event => {
              // "Limpar", no seletor, mantém o dia que já estava.
              if (event.target.value) change(event.target.value)
            }}
          />
          <button type="button" name="date" className={`relative ${option}`} aria-pressed={other} onClick={openPicker}>
            {other ? (
              <>
                <span className="sr-only">Outro dia: </span>
                {pickedDayLabel(value, now)}
              </>
            ) : (
              'Outro dia'
            )}
          </button>
        </div>
      </div>
    </OptionGroup>
  )
}
