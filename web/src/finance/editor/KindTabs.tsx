import type { Kind } from '../model/transaction'

const options: [Kind, string][] = [
  ['expense', 'Despesa'],
  ['income', 'Receita'],
]

// Despesa ou Receita, no visual das abas do login. São rádios nativos: as setas do teclado trocam a opção.
export function KindTabs({ kind, change }: { kind: Kind; change: (kind: Kind) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="Tipo"
      className="relative grid grid-cols-2 rounded-full bg-(--surface-page) p-1 has-disabled:opacity-[.68]"
    >
      <span
        aria-hidden="true"
        className={`choice-pill absolute inset-y-1 start-1 w-[calc(50%-0.25rem)] rounded-full bg-(--surface-raised) ${kind === 'income' ? 'translate-x-full' : ''}`}
      />
      {options.map(([value, text]) => (
        <label
          key={value}
          className="relative grid min-h-11 cursor-pointer place-items-center rounded-full px-2 type-ui font-bold text-(--text-muted) outline-offset-3 outline-(--focus) hover:text-(--text-strong) has-checked:text-(--text-strong) has-focus-visible:outline-3 has-disabled:cursor-not-allowed"
        >
          <input
            className="sr-only"
            type="radio"
            name="kind"
            value={value}
            checked={kind === value}
            onChange={() => change(value)}
          />
          {text}
        </label>
      ))}
    </div>
  )
}
