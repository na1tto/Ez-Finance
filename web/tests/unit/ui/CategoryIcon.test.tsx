import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { categories } from '../../../src/finance/model/categories'
import { categoryTone, CategoryIcon } from '../../../src/ui/CategoryIcon'

function draw(category: string, compact = false) {
  const { container, unmount } = render(<CategoryIcon category={category} compact={compact} />)
  const icon = container.firstElementChild
  const drawn = {
    hidden: icon?.getAttribute('aria-hidden'),
    classes: icon?.className.split(' ') ?? [],
    path: icon?.querySelector('path')?.getAttribute('d'),
  }
  unmount()
  return drawn
}
const other = draw('expense-other')

it('toda categoria do catálogo tem desenho próprio e fica fora da leitura de tela', () => {
  const icons = Object.keys(categories).map(id => draw(id))
  expect(new Set(icons.map(({ path }) => path)).size).toBe(icons.length)
  expect(icons.every(({ hidden }) => hidden === 'true')).toBe(true)
})

it.each(['cat_7f3a', '', 'constructor', '__proto__'])('id desconhecido "%s" sai como Outros', id => {
  expect(draw(id)).toEqual(other)
})

it('compacto muda só o tamanho', () => {
  expect(draw('income-salary').classes).toContain('size-10.5')
  expect(draw('income-salary', true).classes).toContain('size-9')
  expect(draw('income-salary', true).path).toBe(draw('income-salary').path)
})

it('a cor da categoria também sai sozinha, com a mesma regra para id desconhecido', () => {
  expect(draw('income-salary').classes).toEqual(expect.arrayContaining(categoryTone('income-salary').split(' ')))
  expect(categoryTone('cat_7f3a')).toBe(categoryTone('expense-other'))
})
