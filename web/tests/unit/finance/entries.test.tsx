import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../src/finance/FinanceScreen'
import { today } from '../../../src/finance/model/dates'
import type { Item } from '../../../src/finance/model/transaction'
import { AnalyticsReturn } from '../../../src/finance/summary/AnalyticsReturn'
import { media } from '../setup'
import { expense, income, monthly } from '../support/fixtures'
import { json, serveFetch } from '../support/http'

const month = today().slice(0, 7)
const items: Item[] = [
  { ...income, occurredOn: `${month}-02` },
  { ...expense, occurredOn: `${month}-02` },
  {
    ...expense,
    id: '33333333-3333-4333-8333-333333333333',
    description: 'Ônibus',
    categoryId: 'expense-transport',
    occurredOn: `${month}-01`,
  },
]

function setup(listed: Item[] = items, failing = false) {
  const state = { failing }
  const { calls } = serveFetch(call => {
    if (state.failing) return json(503, {})
    const asked = new URLSearchParams(call.path.split('?')[1]).get('month') ?? ''
    return json(200, monthly(asked === month ? listed : [], asked))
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
  return { user: userEvent.setup(), calls, state }
}

const filter = (name = 'Categorias') => screen.getByRole('button', { name: `Filtrar lançamentos: ${name}` })
const title = () => document.getElementById('ledger-title')?.textContent
const finals = () => [...document.querySelectorAll('[data-total-final]')].map(node => node.textContent)
async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(document.getElementById('wallet-category') as HTMLElement)
  await user.click(screen.getByRole('menuitemradio', { name }))
}

describe('Lançamentos', () => {
  beforeEach(() => window.history.replaceState(null, '', '/?area=lancamentos'))

  it('conta os lançamentos no título e soma só o dia com mais de um', async () => {
    setup()
    await screen.findByRole('button', { name: 'Ônibus' })
    expect(title()).toBe('3 lançamentos')
    expect(finals()).toEqual(['R$\u00a05.000,00', 'R$\u00a071,80'])
    const sums = screen.getAllByText('Soma do dia:')
    expect(sums.map(node => node.parentElement?.textContent)).toEqual(['Soma do dia: R$\u00a04.964,10'])
    expect(screen.queryByText('Exportação em breve')).toBeNull()
  })

  it('o filtro muda a lista e os totais sem reler; "Limpar" devolve o foco', async () => {
    const { user, calls } = setup()
    await screen.findByRole('button', { name: 'Ônibus' })
    const reads = calls.length
    await choose(user, 'Transporte')
    expect(title()).toBe('1 lançamento')
    expect(finals()).toEqual(['R$\u00a00,00', 'R$\u00a035,90'])
    expect(screen.queryByRole('button', { name: 'Importar extrato' })).toBeNull()
    await choose(user, 'Rendimentos')
    expect(title()).toBe('0 lançamentos')
    expect(screen.getByText('Nenhum lançamento para este filtro.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Limpar' }))
    expect(document.activeElement).toBe(filter())
    expect(title()).toBe('3 lançamentos')
    expect(calls).toHaveLength(reads)
  })

  it('com movimento, os totais contam do valor anterior ao novo', async () => {
    media.matches = new Set(['(prefers-reduced-motion: no-preference)'])
    const { user } = setup()
    await screen.findByRole('button', { name: 'Ônibus' })
    expect(document.querySelector('[data-counting]')).toBeNull()
    await choose(user, 'Transporte')
    expect(document.querySelectorAll('[data-counting]')).toHaveLength(2)
    expect(finals()).toEqual(['R$\u00a00,00', 'R$\u00a035,90'])
    await waitFor(() => expect(document.querySelector('[data-counting]')).toBeNull())
    const visible = [...document.querySelectorAll('.totals dd > [aria-hidden]')].map(node => node.textContent)
    expect(visible).toEqual(finals())
  })

  it('mês vazio oferece registrar e importar, e lê o mês anterior só nesse caso', async () => {
    const { user, calls } = setup()
    await screen.findByRole('button', { name: 'Ônibus' })
    await new Promise(resolve => setTimeout(resolve, 500))
    expect(calls).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await screen.findByText(/^Nada em .+ ainda$/)
    expect(document.querySelector('.totals')).toBeNull()
    expect(screen.getByRole('button', { name: 'Registrar lançamento' })).toBeTruthy()
    await waitFor(() => expect(calls).toHaveLength(3))
    await user.click(screen.getByRole('button', { name: 'Importar extrato' }))
    const dialog = screen.getByRole('dialog', { name: 'Importar extrato' })
    expect(within(dialog).getByLabelText('Escolha o arquivo do extrato')).toBeTruthy()
  })

  it('falha mantém o dado anterior sem abrir linhas; tentar de novo leva o foco ao resumo', async () => {
    const { user, state } = setup()
    await screen.findByRole('button', { name: 'Ônibus' })
    state.failing = true
    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Esta é a última versão de .+ que chegou\.$/)
    expect(title()).toBe('3 lançamentos')
    expect(screen.queryByRole('button', { name: 'Ônibus' })).toBeNull()
    state.failing = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByText(/^Nada em .+ ainda$/)
    expect(document.activeElement?.id).toBe('confirmed-scope')
  })

  it('falha sem dado não mostra total nem lista', async () => {
    setup(items, true)
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Não deu para carregar /)
    expect(document.querySelector('.totals, .ledger')).toBeNull()
  })
})

it('operação pendente trava a volta e explica ao lado do botão', () => {
  render(<AnalyticsReturn busy={false} pending back={vi.fn()} />)
  const back = screen.getByRole('button', { name: 'Voltar para Análises' })
  expect((back as HTMLButtonElement).disabled).toBe(true)
  const help = document.getElementById(back.getAttribute('aria-describedby') ?? '')
  expect(help?.textContent).toBe('Resolva a operação primeiro.')
  expect(help?.parentElement).toBe(back.parentElement)
})
