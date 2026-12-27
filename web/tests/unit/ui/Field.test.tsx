import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Field } from '../../../src/ui/Field'

const shown = (error?: string, describedBy?: string) => (
  <>
    <Field id="valor" label="Valor" error={error} {...(describedBy ? { describedBy } : {})}>
      {control => <input {...control} />}
    </Field>
    <p id="ajuda">Só números.</p>
  </>
)
const input = () => screen.getByLabelText<HTMLInputElement>('Valor')
// Os textos que o leitor de tela lê junto com o campo, na ordem.
const description = () =>
  (input().getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map(id => document.getElementById(id)?.textContent)

it('sem erro, liga só o rótulo e a ajuda', () => {
  const { rerender } = render(shown())
  expect(input().hasAttribute('aria-invalid')).toBe(false)
  expect(input().hasAttribute('aria-describedby')).toBe(false)
  expect(screen.queryByRole('alert')).toBeNull()
  rerender(shown(undefined, 'ajuda'))
  expect(description()).toEqual(['Só números.'])
})

it('com erro, marca o campo, anuncia a mensagem e a lê antes da ajuda', () => {
  const { rerender } = render(shown('Informe um valor.', 'ajuda'))
  expect(input().getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByRole('alert').textContent).toBe('Informe um valor.')
  expect(description()).toEqual(['Informe um valor.', 'Só números.'])
  rerender(shown('Informe um valor.'))
  expect(description()).toEqual(['Informe um valor.'])
})

it('o erro aparece e some sem trocar o campo nem mover o que foi digitado', () => {
  const { rerender } = render(shown())
  const field = input()
  field.value = '12'
  field.focus()
  rerender(shown('Informe um valor.'))
  rerender(shown())
  expect(input()).toBe(field)
  expect(field.value).toBe('12')
  expect(document.activeElement).toBe(field)
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each(['line', 'hero'] as const)('no formato %s, a ligação com o rótulo e o erro é a mesma', look => {
  render(
    <Field id="valor" label="Valor" error="Informe um valor." look={look}>
      {control => <input {...control} />}
    </Field>,
  )
  expect(input().getAttribute('aria-invalid')).toBe('true')
  expect(description()).toEqual(['Informe um valor.'])
})
