import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../src/finance/FinanceScreen'
import { today } from '../../../src/finance/model/dates'
import { media } from '../setup'
import { expense, monthly } from '../support/fixtures'
import { json, serveFetch } from '../support/http'

function renderShell() {
  const month = today().slice(0, 7)
  serveFetch(call => {
    if (call.path.startsWith('/v1/budgets')) return json(200, { month, limits: [] })
    return json(200, monthly([{ ...expense, occurredOn: today() }], month))
  })
  const signOut = vi.fn()
  render(
    <FinanceScreen
      email="pessoa@exemplo.test"
      token="token-a"
      userId="pessoa-1"
      lifetime={new AbortController().signal}
      expire={vi.fn()}
      signOut={signOut}
    />,
  )
  return { signOut, user: userEvent.setup() }
}

describe('casca do app', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('no computador expõe uma só navegação, sem Conta pessoal e com Registrar em todas as telas', async () => {
    const { user } = renderShell()
    const navs = screen.getAllByRole('navigation', { name: 'Navegação financeira' })
    expect(navs).toHaveLength(1)
    expect(screen.queryByText('Conta pessoal')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir navegação' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull()
    const nav = within(navs[0] as HTMLElement)
    expect(nav.getAllByRole('button').map(node => node.textContent)).toEqual([
      'Carteira',
      'Planejamento',
      'Análises',
      'Lançamentos',
      'Registrar',
      'Configurações',
    ])
    expect(nav.getByRole('button', { name: 'Carteira' }).getAttribute('aria-current')).toBe('page')
    for (const [label, title] of [
      ['Análises', 'Análises financeiras'],
      ['Configurações', 'Configurações'],
    ] as const) {
      await user.click(nav.getByRole('button', { name: label }))
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Registrar' })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Sair' })).toBeTruthy()
  })

  it('no celular expõe uma só barra de baixo na ordem visual, Configurações no topo e sem gaveta', async () => {
    media.matches.add('(width < 64rem)')
    const { user, signOut } = renderShell()
    const navs = screen.getAllByRole('navigation', { name: 'Navegação financeira' })
    expect(navs).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Abrir navegação' })).toBeNull()
    const nav = within(navs[0] as HTMLElement)
    expect(nav.getAllByRole('button').map(node => node.textContent)).toEqual([
      'Carteira',
      'Planejamento',
      'Registrar',
      'Análises',
      'Lançamentos',
    ])
    const settings = screen.getByRole('button', { name: 'Configurações' })
    await user.click(settings)
    expect(settings.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('heading', { level: 1, name: 'Configurações' })).toBeTruthy()
    expect(screen.getByText('pessoa@exemplo.test')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('bloqueia Sair durante envio e não perde o foco ao salvar quando o gatilho sai da tela', async () => {
    const month = today().slice(0, 7)
    let releasePost = () => {}
    serveFetch(call => {
      if (call.method === 'POST') {
        const item = { kind: 'expense', ...(call.body as object) }
        return new Promise<Response>(resolve => {
          releasePost = () => resolve(json(201, item))
        })
      }
      if (call.path.startsWith('/v1/budgets')) return json(200, { month, limits: [] })
      return json(200, monthly([], month))
    })
    const signOut = vi.fn()
    render(
      <FinanceScreen
        email="pessoa@exemplo.test"
        token="token-a"
        userId="pessoa-1"
        lifetime={new AbortController().signal}
        expire={vi.fn()}
        signOut={signOut}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Configurações' }))
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
    await user.type(within(dialog).getByLabelText('Descrição'), 'Livro')
    await user.type(within(dialog).getByLabelText('Quanto foi?'), '3000')
    await user.click(within(dialog).getByRole('radio', { name: 'Educação' }))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar despesa' }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sair' }).disabled).toBe(true)
    releasePost()
    await screen.findByText('Despesa salva.')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sair' }).disabled).toBe(false)
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })
})
