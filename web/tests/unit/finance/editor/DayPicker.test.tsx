import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DayPicker } from '../../../../src/finance/editor/DayPicker'
import { dayBefore, today } from '../../../../src/finance/model/dates'

const native = () => document.getElementById('expense-date') as HTMLInputElement
const pressed = () => screen.getAllByRole('button', { pressed: true }).map(button => button.textContent)

it('Hoje e Ontem marcam o dia civil e mostram qual está escolhido', async () => {
  const change = vi.fn()
  const { rerender } = render(<DayPicker value={today()} change={change} />)
  expect(pressed()).toEqual(['Hoje'])
  await userEvent.click(screen.getByRole('button', { name: 'Ontem' }))
  expect(change).toHaveBeenCalledWith(dayBefore(today()))
  rerender(<DayPicker value={dayBefore(today())} change={change} />)
  expect(pressed()).toEqual(['Ontem'])
})

it('"Outro dia" abre o seletor nativo, limitado a hoje, e passa a mostrar o dia', async () => {
  const change = vi.fn()
  const showPicker = vi.fn()
  const { rerender } = render(<DayPicker value={today()} change={change} />)
  Object.assign(native(), { showPicker })
  await userEvent.click(screen.getByRole('button', { name: 'Outro dia' }))
  expect(showPicker).toHaveBeenCalledOnce()
  expect(native().max).toBe(today())
  fireEvent.change(native(), { target: { value: '2020-12-12' } })
  expect(change).toHaveBeenCalledWith('2020-12-12')
  rerender(<DayPicker value="2020-12-12" change={change} />)
  expect(pressed()).toEqual(['Outro dia: 12 dez 2020'])
})

it('sem showPicker, foca o campo nativo; limpar o seletor mantém o dia', async () => {
  const change = vi.fn()
  render(<DayPicker value={today()} change={change} />)
  await userEvent.click(screen.getByRole('button', { name: 'Outro dia' }))
  expect(document.activeElement).toBe(native())
  fireEvent.change(native(), { target: { value: '' } })
  expect(change).not.toHaveBeenCalled()
})
