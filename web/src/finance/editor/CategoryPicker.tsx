import { categoryTone, CategoryIcon } from '../../ui/CategoryIcon'
import { categoriesFor } from '../model/categories'
import type { Kind } from '../model/transaction'
import { OptionGroup } from './OptionGroup'

const kinds: Kind[] = ['expense', 'income']
// Em painel estreito, palavra maior que isto não cabe em meia largura: o bloco ocupa a linha, e ela não é cortada.
const longestInHalf = 12
const hasLongWord = (name: string) => name.split(' ').some(word => word.length > longestInHalf)

// Todas as categorias do tipo, em blocos. São rádios nativos: as setas do teclado trocam a escolha.
export function CategoryPicker({
  kind,
  value,
  error,
  change,
}: {
  kind: Kind
  value: string
  error?: string | undefined
  change: (category: string) => void
}) {
  // Reserva as linhas do tipo com mais categorias: trocar entre despesa e receita não move o que vem abaixo.
  const rows = Math.max(...kinds.map(each => Math.ceil(Object.keys(categoriesFor(each)).length / 2)))
  return (
    <OptionGroup id="expense-category" label="Categoria" error={error} role="radiogroup">
      <div
        data-highlight
        className="mt-2 grid auto-rows-[minmax(var(--form-tile),auto)] grid-cols-2 gap-2 rounded-xs"
        style={{ gridTemplateRows: `repeat(${rows}, minmax(var(--form-tile), auto))` }}
      >
        {Object.entries(categoriesFor(kind)).map(([id, name]) => (
          <label
            key={id}
            className={`relative flex cursor-pointer items-center gap-2 rounded-xs bg-(--surface-tint) py-px ps-1 pe-1 type-ui font-semibold outline-offset-3 outline-(--focus) hover:bg-(--surface-hover) has-focus-visible:outline-3 has-disabled:cursor-not-allowed has-disabled:opacity-[.68] ${hasLongWord(name) ? '@max-xs:col-span-2' : ''}`}
          >
            <input
              className="peer sr-only"
              type="radio"
              name="category"
              value={id}
              required
              checked={value === id}
              onChange={() => change(id)}
            />
            <span
              aria-hidden="true"
              className={`absolute inset-0 rounded-xs border-2 border-current opacity-0 peer-checked:opacity-100 ${categoryTone(id)}`}
            />
            <span className="relative">
              <CategoryIcon category={id} compact raised />
            </span>
            <span className="relative min-w-0 wrap-break-word">{name}</span>
          </label>
        ))}
      </div>
    </OptionGroup>
  )
}
