import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from '../../../src/finance/editor/ConfirmDialog'
import { SheetDialog } from '../../../src/ui/SheetDialog'

// Quem usa o painel com rascunho: pedir para fechar abre a confirmação por cima.
function Editor({ saving = false, dismiss }: { saving?: boolean; dismiss: () => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <SheetDialog
        open
        labelledBy="titulo"
        locked={saving}
        dismiss={() => {
          dismiss()
          setAsking(true)
        }}
      >
        <h2 id="titulo">Rascunho</h2>
        <input aria-label="Nota" />
        <input aria-label="Arquivo" type="file" />
      </SheetDialog>
      {asking ? (
        <ConfirmDialog
          exiting={false}
          uncertain={false}
          close={() => setAsking(false)}
          confirm={() => setAsking(false)}
        />
      ) : null}
    </>
  )
}

const openDialogs = () => [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')]
const names = () => openDialogs().map(dialog => dialog.getAttribute('aria-labelledby'))
const sheet = () => screen.getByRole('dialog', { name: 'Rascunho' })

// Como o Chromium: a tecla que ninguém impede vira `cancel` no diálogo de cima, e o painel, com a paciência
// do navegador esgotada, fecha à força sem `cancel`.
function pressEscape(options: KeyboardEventInit = {}) {
  const from = document.activeElement ?? document.body
  const key = createEvent.keyDown(from, { key: 'Escape', ...options })
  fireEvent(from, key)
  if (key.defaultPrevented) return
  const top = openDialogs().at(-1)
  if (top === sheet()) top.close()
  else if (top) fireEvent(top, new Event('cancel', { cancelable: true }))
}

describe('Escape no painel', () => {
  it('repetido com rascunho, alterna painel e confirmação sem fechar nem perder o que foi digitado', () => {
    const dismiss = vi.fn()
    render(<Editor dismiss={dismiss} />)
    const note = screen.getByLabelText<HTMLInputElement>('Nota')
    fireEvent.change(note, { target: { value: 'Almoço' } })
    note.focus()
    for (let round = 1; round <= 3; round++) {
      pressEscape()
      expect(names()).toEqual(['titulo', 'confirmation-title'])
      expect(dismiss).toHaveBeenCalledTimes(round)
      pressEscape()
      expect(names()).toEqual(['titulo'])
      expect(dismiss).toHaveBeenCalledTimes(round)
    }
    expect(note.value).toBe('Almoço')
  })

  it('com o foco fora dos controles, ainda pede o fechamento uma vez só', () => {
    const dismiss = vi.fn()
    render(<Editor dismiss={dismiss} />)
    expect(document.activeElement).toBe(document.body)
    pressEscape()
    expect(dismiss).toHaveBeenCalledOnce()
    expect(names()).toContain('titulo')
  })

  it('com a confirmação por cima e o foco fora dela, a tecla é da confirmação', () => {
    const dismiss = vi.fn()
    render(<Editor dismiss={dismiss} />)
    pressEscape()
    ;(document.activeElement as HTMLElement).blur()
    expect(document.activeElement).toBe(document.body)
    pressEscape()
    expect(names()).toEqual(['titulo'])
    expect(dismiss).toHaveBeenCalledOnce()
  })

  it('durante o envio, não fecha nem pede o fechamento', () => {
    const dismiss = vi.fn()
    render(<Editor saving dismiss={dismiss} />)
    for (let count = 0; count < 4; count++) pressEscape()
    fireEvent(sheet(), new Event('cancel', { cancelable: true }))
    expect(names()).toEqual(['titulo'])
    expect(dismiss).not.toHaveBeenCalled()
  })

  it('segurado, conta como um pedido só', () => {
    const dismiss = vi.fn()
    render(<Editor dismiss={dismiss} />)
    pressEscape()
    pressEscape({ repeat: true })
    pressEscape({ repeat: true })
    expect(names()).toEqual(['titulo'])
    expect(dismiss).toHaveBeenCalledOnce()
  })
})

it('pedido sem tecla passa por quem usa; cancelar a escolha de um arquivo não é um pedido', () => {
  const dismiss = vi.fn()
  render(<Editor dismiss={dismiss} />)
  fireEvent(screen.getByLabelText('Arquivo'), new Event('cancel', { bubbles: true }))
  expect(dismiss).not.toHaveBeenCalled()
  const request = new Event('cancel', { cancelable: true })
  fireEvent(sheet(), request)
  expect(request.defaultPrevented).toBe(true)
  expect(dismiss).toHaveBeenCalledOnce()
})

it('fechado, não captura Escape', () => {
  const dismiss = vi.fn()
  const panel = (open: boolean) => (
    <SheetDialog open={open} labelledBy="titulo" dismiss={dismiss}>
      <h2 id="titulo">Rascunho</h2>
    </SheetDialog>
  )
  const { rerender } = render(panel(true))
  rerender(panel(false))
  const key = createEvent.keyDown(document.body, { key: 'Escape' })
  fireEvent(document.body, key)
  expect(key.defaultPrevented).toBe(false)
  expect(dismiss).not.toHaveBeenCalled()
})

it('com cabeçalho, só o meio rola; sem ele, o painel segue inteiro rolável', () => {
  const panel = (header?: string) => (
    <SheetDialog
      open
      labelledBy="titulo"
      dismiss={vi.fn()}
      header={header}
      footer={<button className="acao">Salvar</button>}
    >
      <h2 id="titulo">Rascunho</h2>
    </SheetDialog>
  )
  const { rerender } = render(panel('Topo'))
  const body = () => document.querySelector('[data-sheet-body]')
  expect(body()?.textContent).toBe('Rascunho')
  expect(sheet().textContent).toBe('TopoRascunhoSalvar')
  rerender(panel())
  expect(body()).toBeNull()
  expect(sheet().textContent).toBe('Rascunho')
  expect(sheet().className).toContain('max-h-[88dvh]')
})
