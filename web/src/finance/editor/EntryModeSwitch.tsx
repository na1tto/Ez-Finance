import { label, segmentOption } from '../../ui/classes'

export type EntryMode = 'manual' | 'import'

type Props = {
  mode: EntryMode
  disabled: boolean
  change: (mode: EntryMode) => void
}

const options: [EntryMode, string][] = [
  ['manual', 'Manual'],
  ['import', 'Importar extrato'],
]

// Escolha entre digitar um lançamento e importar um extrato, no mesmo padrão segmentado do "Tipo".
export function EntryModeSwitch({ mode, disabled, change }: Props) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="entry-mode-label">
      <p id="entry-mode-label" className={`col-span-2 ${label}`}>
        Como registrar
      </p>
      {options.map(([value, text]) => (
        <label key={value}>
          <input
            className="peer sr-only"
            type="radio"
            name="entry-mode"
            value={value}
            checked={mode === value}
            disabled={disabled}
            onChange={() => change(value)}
          />
          <span className={segmentOption}>{text}</span>
        </label>
      ))}
    </div>
  )
}
