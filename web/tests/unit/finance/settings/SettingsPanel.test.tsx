import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { categories } from '../../../../src/finance/model/categories'
import { SettingsPanel } from '../../../../src/finance/settings/SettingsPanel'

describe('SettingsPanel', () => {
  it('mostra as 10 categorias do app como lista não clicável, sem textos antigos nem recursos futuros', () => {
    render(<SettingsPanel email="voce@exemplo.com" busy={false} signOut={vi.fn()} />)

    const section = screen.getByRole('region', { name: 'Categorias' })
    expect(within(section).getByRole('heading', { level: 2, name: 'Categorias' })).toBeTruthy()
    expect(within(section).getByRole('heading', { level: 3, name: 'Do Ez Finance' })).toBeTruthy()

    const list = within(section).getByRole('list', { name: 'Do Ez Finance' })
    expect(list.tagName).toBe('UL')
    const items = within(list).getAllByRole('listitem')
    expect(items.map(item => item.textContent)).toEqual(Object.values(categories))
    expect(items).toHaveLength(10)
    for (const item of items) {
      expect(item.querySelector('svg')).not.toBeNull()
    }
    expect(within(section).queryAllByRole('button')).toHaveLength(0)
    expect(within(section).queryAllByRole('link')).toHaveLength(0)

    for (const absent of [
      'Preferências',
      'Minha conta',
      'Mais opções de configuração em breve.',
      'Nova categoria',
      'Criadas por você',
      /lançamentos?/i,
      'Sem uso ainda',
    ]) {
      expect(screen.queryByText(absent)).toBeNull()
    }
  })

  it('mostra Conta com e-mail, Sair funcional e link discreto de Diagnóstico local', async () => {
    const signOut = vi.fn()
    const longEmail = 'pessoa.com.endereco.muito.longo.sem.espacos@subdominio.exemplo.com.br'
    const { rerender } = render(<SettingsPanel email={longEmail} busy={false} signOut={signOut} />)

    const account = screen.getByRole('region', { name: 'Conta' })
    expect(within(account).getByRole('heading', { level: 2, name: 'Conta' })).toBeTruthy()

    const email = within(account).getByText(longEmail)
    expect(email.className).toContain('[overflow-wrap:anywhere]')
    expect(email.className).toContain('min-w-0')

    const exit = within(account).getByRole<HTMLButtonElement>('button', { name: 'Sair' })
    expect(exit.disabled).toBe(false)
    expect(exit.className).toContain('shrink-0')
    expect(email.parentElement).toBe(exit.parentElement)

    await userEvent.setup().click(exit)
    expect(signOut).toHaveBeenCalledOnce()

    const diagnostics = within(account).getByRole('link', { name: 'Diagnóstico local' })
    expect(diagnostics.getAttribute('href')).toBe('/diagnostico')
    expect(diagnostics.className).toContain('min-h-11')

    rerender(<SettingsPanel email={longEmail} busy signOut={signOut} />)
    expect(within(account).getByRole<HTMLButtonElement>('button', { name: 'Sair' }).disabled).toBe(true)
  })
})
