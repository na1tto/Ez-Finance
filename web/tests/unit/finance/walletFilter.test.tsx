import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../src/finance/FinanceScreen'
import { categories, expenseCategories, type Category } from '../../../src/finance/model/categories'
import { dayHeading, today } from '../../../src/finance/model/dates'
import type { Item } from '../../../src/finance/model/transaction'
import { expense, income, monthly } from '../support/fixtures'
import { json, serveFetch } from '../support/http'

const month = today().slice(0, 7)
// Uma despesa em cada uma das seis categorias, da maior para a menor, e uma receita.
const everyExpense: Item[] = (Object.keys(expenseCategories) as Category[]).map((categoryId, index) => ({
  ...expense,
  id: `1111111${String(index)}-1111-4111-8111-111111111111`,
  description: `Gasto ${String(index + 1)}`,
  amountCents: 60000 - index * 10000,
  categoryId,
  occurredOn: today(),
}))

function setup(items: Item[] = [...everyExpense, { ...income, occurredOn: today() }], failing = false) {
  const { calls } = serveFetch(call => {
    if (failing) return json(503, {})
    const asked = new URLSearchParams(call.path.split('?')[1]).get('month') ?? ''
    return json(200, monthly(asked === month ? items : [], asked))
  })
  render(
    <FinanceScreen
      token="token-a"
      userId="pessoa-1"
      lifetime={new AbortController().signal}
      expire={vi.fn()}
      signOut={vi.fn()}
    />,
  )
  const reads = () => calls.filter(call => call.path === `/v1/monthly?month=${month}`).length
  return { user: userEvent.setup(), reads }
}

const filter = (name = 'Categorias') => screen.getByRole('button', { name: `Filtrar lançamentos: ${name}` })
const ready = () => screen.findByRole('button', { name: 'Gasto 1' })
const rows = () => [...document.querySelectorAll('.ledger li strong')].map(node => node.textContent)
const active = () => document.activeElement?.textContent

describe('filtro da lista', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it('percorre o menu pelo teclado e devolve o foco ao botão', async () => {
    const { user } = setup()
    await ready()
    filter().focus()
    await user.keyboard('{Enter}')
    expect(filter().getAttribute('aria-expanded')).toBe('true')
    expect(active()).toBe('Todas as categorias')
    await user.keyboard('{ArrowDown}')
    expect(active()).toBe('Alimentação')
    await user.keyboard('{End}')
    expect(active()).toBe('Outras receitas')
    await user.keyboard('{ArrowDown}')
    expect(active()).toBe('Todas as categorias')
    await user.keyboard('{ArrowUp}{Home}{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(filter())
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}')
    expect(document.activeElement).toBe(filter('Transporte'))
    expect(rows()).toEqual(['Gasto 2'])
  })

  it('reabre na opção marcada e fecha ao clicar fora ou sair com Tab', async () => {
    const { user } = setup()
    await ready()
    await user.click(filter())
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(Object.keys(categories).length + 1)
    await user.click(screen.getByRole('menuitemradio', { name: 'Lazer' }))
    await user.click(filter('Lazer'))
    expect(active()).toBe('Lazer')
    expect(screen.getByRole('menuitemradio', { name: 'Lazer' }).getAttribute('aria-checked')).toBe('true')
    await user.click(screen.getByRole('heading', { name: 'Maiores gastos' }))
    expect(screen.queryByRole('menu')).toBeNull()
    await user.click(filter('Lazer'))
    await user.tab()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Gasto 3' }))
  })

  it('não relê nem carrega; "Limpar" desfaz e devolve o foco', async () => {
    const { user, reads } = setup()
    await ready()
    // A comparação com o mês anterior chega depois e também muda o topo.
    await waitFor(() => expect(document.querySelector('[data-comparison="ready"]')).toBeTruthy())
    const top = document.querySelector('.wallet-hero')?.textContent
    await user.click(filter())
    await user.click(screen.getByRole('menuitemradio', { name: 'Rendimentos' }))
    expect(screen.getByText('Nenhum lançamento para este filtro.')).toBeTruthy()
    expect(document.querySelector('.ledger svg[viewBox="0 0 104 80"]')).toBeNull()
    expect(document.querySelector('.wallet-hero')?.textContent).toBe(top)
    await user.click(screen.getByRole('button', { name: 'Limpar' }))
    expect(document.activeElement).toBe(filter())
    expect(rows()).toHaveLength(7)
    expect(reads()).toBe(1)
  })

  it('o recorte escolhido na Carteira vale para os totais de Análises, sem reler', async () => {
    const { user, reads } = setup()
    await ready()
    await user.click(filter())
    await user.click(screen.getByRole('menuitemradio', { name: 'Transporte' }))
    const nav = within(screen.getAllByRole('navigation', { name: 'Navegação financeira' })[0] as HTMLElement)
    await user.click(nav.getByRole('button', { name: 'Análises' }))
    const finals = () => [...document.querySelectorAll('[data-total-final]')].map(node => node.textContent)
    expect(finals()).toEqual(['R$\u00a0500,00', 'R$\u00a0500,00'])
    await user.click(filter('Transporte'))
    await user.click(screen.getByRole('menuitemradio', { name: 'Todas as categorias' }))
    expect(finals()).toEqual(['R$\u00a02.100,00', 'R$\u00a05.000,00', 'R$\u00a02.900,00', 'R$\u00a0600,00'])
    expect(reads()).toBe(1)
  })
})

describe('painel "Para onde foi"', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it('mostra cinco no topo e todas no painel; escolher filtra e leva até a lista', async () => {
    const { user } = setup()
    await ready()
    const top = within(screen.getByRole('region', { name: 'Maiores gastos' }))
    expect(top.getAllByRole('listitem')).toHaveLength(5)
    await user.click(top.getByRole('button', { name: 'Ver todas as 6' }))
    const panel = screen.getByRole('dialog', { name: 'Para onde foi' })
    expect(within(panel).getAllByRole('listitem')).toHaveLength(6)
    expect(panel.textContent).toContain('R$\u00a02.100,00 em 6 categorias')
    await user.click(within(panel).getByRole('button', { name: /^Outros/ }))
    expect((panel as HTMLDialogElement).open).toBe(false)
    expect(rows()).toEqual(['Gasto 6'])
    expect(document.activeElement).toBe(filter('Outros'))
    expect(document.querySelector('.ledger')?.classList).toContain('go-to-target')
  })

  it('com até cinco categorias não oferece o painel', async () => {
    setup(everyExpense.slice(0, 5))
    await ready()
    expect(screen.queryByRole('button', { name: /^Ver todas/ })).toBeNull()
  })
})

describe('situações da Carteira', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  it.each([
    [[income], 'Sobraram em'],
    [[expense], 'Faltaram em'],
    [[{ ...income, amountCents: expense.amountCents }, expense], 'Nem sobrou nem faltou em'],
  ])('diz em palavras a situação do saldo (%#)', async (items, phrase) => {
    setup(items.map(item => ({ ...item, occurredOn: today() })))
    expect(await screen.findByText(new RegExp(`^${phrase} `))).toBeTruthy()
  })

  it('mês vazio abre o painel já na importação', async () => {
    const { user } = setup([])
    await user.click(await screen.findByRole('button', { name: 'Importar extrato' }))
    const dialog = screen.getByRole('dialog', { name: 'Importar extrato' })
    expect(within(dialog).getByLabelText('Escolha o arquivo do extrato')).toBeTruthy()
  })

  it('falha sem leitura anterior não mostra valor nenhum', async () => {
    setup([], true)
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Não deu para carregar .+continuam salvos/)
    expect(document.querySelector('.totals')).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy())
  })
})

it('dayHeading usa Hoje, Ontem e o dia por extenso, também na virada do ano', () => {
  expect(dayHeading('2027-01-01', '2027-01-01')).toBe('Hoje')
  expect(dayHeading('2026-12-31', '2027-01-01')).toBe('Ontem')
  expect(dayHeading('2026-12-24', '2026-12-26')).toBe('Quinta-feira, 24 de dezembro')
})
