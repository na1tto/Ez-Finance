import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { CategoryPicker } from '../../../../src/finance/editor/CategoryPicker'

const catalog = vi.hoisted(() => ({
  expense: Object.fromEntries([
    ['longa', 'Supermercados e feira'],
    ['curta', 'Presentes de aniversário'],
    ...Array.from({ length: 18 }, (_, index) => [`c${String(index)}`, `Categoria ${String(index)}`]),
  ]) as Record<string, string>,
  income: { salario: 'Salário' },
}))
vi.mock('../../../../src/finance/model/categories', () => ({
  categoriesFor: (kind: 'expense' | 'income') => catalog[kind],
}))

const tile = (name: string) => screen.getByRole('radio', { name }).closest('label')
const rows = () =>
  tile(screen.getAllByRole('radio').length > 1 ? 'Categoria 0' : 'Salário')?.parentElement?.style.gridTemplateRows

it('mostra as 20 categorias, e receita reserva as mesmas linhas de despesa', () => {
  const { rerender } = render(<CategoryPicker kind="expense" value="" change={vi.fn()} />)
  expect(screen.getAllByRole('radio')).toHaveLength(20)
  const reserved = rows()
  expect(reserved).toContain('repeat(10,')
  rerender(<CategoryPicker kind="income" value="" change={vi.fn()} />)
  expect(screen.getAllByRole('radio')).toHaveLength(1)
  expect(rows()).toBe(reserved)
})

it('só palavra que não cabe em meia largura faz o bloco ocupar a linha no painel estreito', () => {
  render(<CategoryPicker kind="expense" value="" change={vi.fn()} />)
  expect(tile('Supermercados e feira')?.className).toContain('@max-xs:col-span-2')
  expect(tile('Presentes de aniversário')?.className).not.toContain('col-span-2')
})

it('o erro fica ligado ao grupo, e escolher avisa quem usa', async () => {
  const change = vi.fn()
  render(<CategoryPicker kind="expense" value="longa" error="Escolha uma categoria." change={change} />)
  const group = screen.getByRole('radiogroup', { name: 'Categoria' })
  expect(document.getElementById(group.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
    'Escolha uma categoria.',
  )
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Supermercados e feira' }).checked).toBe(true)
  await userEvent.click(screen.getByRole('radio', { name: 'Categoria 3' }))
  expect(change).toHaveBeenCalledWith('c3')
})
