import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../../src/finance/FinanceScreen'
import { budgetNow, limits, spending, usualSpending } from '../../support/budget'
import { monthly } from '../../support/fixtures'
import { json, serveFetch } from '../../support/http'

function setup(url = '/') {
  window.history.replaceState(null, '', url)
  const state = { failBudgets: false }
  const created: ReturnType<typeof spending> = []
  const server = serveFetch(call => {
    if (call.method === 'POST') {
      const item = {
        kind: call.path.endsWith('expenses') ? 'expense' : 'income',
        ...(call.body as object),
      } as ReturnType<typeof spending>[number]
      created.push(item)
      return json(201, item)
    }
    const query = new URLSearchParams(call.path.split('?')[1])
    const month = query.get('month') ?? ''
    if (call.path.startsWith('/v1/budgets')) return state.failBudgets ? json(503, {}) : json(200, { month, limits })
    const category = query.get('categoryId')
    const items = [...spending(month, usualSpending), ...created.filter(item => item.occurredOn.startsWith(month))]
    return json(200, monthly(category ? items.filter(item => item.categoryId === category) : items, month))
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
  return { ...server, state, user: userEvent.setup({ delay: null, pointerEventsCheck: 0 }) }
}

const nav = () => within(screen.getAllByRole('navigation', { name: 'Navegação financeira' })[0] as HTMLElement)
const go = (name: string) => nav().getByRole('button', { name })
const title = (name: string) => screen.getByRole('heading', { level: 1, name })
const total = () =>
  ['dt', '.sr-only']
    .map(part => document.querySelector(`[data-budget-total] ${part}`)?.textContent ?? '')
    .join(': ')
    .replace(/\s/g, ' ')
const budgetTotal = async (value: string) => waitFor(() => expect(total()).toBe(value))

describe('Planejamento na navegação', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(budgetNow) }))
  afterEach(() => void vi.useRealTimers())

  it('vem depois de Carteira, grava só a área na URL, foca o título e oferece "Registrar" com releitura do orçamento', async () => {
    const { user, calls } = setup()
    expect(
      nav()
        .getAllByRole('button')
        .map(button => button.textContent),
    ).toEqual(['Carteira', 'Planejamento', 'Análises', 'Lançamentos', 'Registrar', 'Configurações'])
    await user.click(go('Planejamento'))
    expect(document.activeElement).toBe(title('Planejamento'))
    expect(window.location.search).toBe('?area=planejamento')
    await budgetTotal('Restam para gastar: R$ 321,70')
    const register = screen.getByRole('button', { name: 'Registrar' })
    await user.click(register)
    const dialog = screen.getByRole('dialog', { name: 'Novo lançamento' })
    await user.type(within(dialog).getByLabelText('Descrição'), 'Café')
    await user.type(within(dialog).getByLabelText('Quanto foi?'), '2000')
    await user.click(within(dialog).getByRole('radio', { name: 'Alimentação' }))
    const readsBefore = calls.filter(call => call.path.startsWith('/v1/budgets')).length
    await user.click(within(dialog).getByRole('button', { name: 'Salvar despesa' }))
    await screen.findByText('Despesa salva.')
    await budgetTotal('Restam para gastar: R$ 301,70')
    expect(calls.filter(call => call.method === 'POST')).toHaveLength(1)
    expect(calls.filter(call => call.path.startsWith('/v1/budgets')).length).toBeGreaterThan(readsBefore)
    expect(document.activeElement).toBe(register)
    expect(window.location.search).toBe('?area=planejamento')
  })

  it('?area=planejamento abre o Planejamento e lê o orçamento', async () => {
    setup('/?area=planejamento')
    expect(title('Planejamento')).toBeTruthy()
    await budgetTotal('Restam para gastar: R$ 321,70')
  })

  it('?area=cartoes abre a Carteira', () => {
    setup('/?area=cartoes')
    expect(title('Carteira')).toBeTruthy()
  })

  it('usa o mês das outras áreas e ignora a categoria escolhida na Carteira', async () => {
    const { user, calls } = setup()
    await user.click(await screen.findByRole('button', { name: 'Filtrar lançamentos: Categorias' }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Alimentação' }))
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await user.click(go('Planejamento'))
    expect(screen.queryByLabelText('Categoria do resumo')).toBeNull()
    await budgetTotal('Sobrou do planejado: R$ 321,70')
    expect(calls.slice(-2).map(call => call.path)).toEqual(['/v1/monthly?month=2026-11', '/v1/budgets?month=2026-11'])
    await user.click(go('Carteira'))
    expect(await screen.findByRole('button', { name: 'Filtrar lançamentos: Alimentação' })).toBeTruthy()
  })

  it('não lê os limites fora da área', async () => {
    const { user, calls } = setup()
    await screen.findByRole('button', { name: 'Gasto 1' })
    await user.click(go('Análises'))
    expect(calls.some(call => call.path.startsWith('/v1/budgets'))).toBe(false)
  })

  it('"Ver lançamentos" abre Lançamentos no mês e na categoria, com foco no extrato e sem volta a Análises', async () => {
    const { user } = setup('/?area=planejamento')
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await user.click(await screen.findByRole('button', { name: 'Ver lançamentos de Lazer' }))
    expect(title('Lançamentos')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('ledger-title')))
    expect(document.activeElement).not.toBeNull()
    expect(document.getElementById('confirmed-scope')?.getAttribute('aria-label')).toBe(
      'Resumo de novembro de 2026 · Lazer',
    )
    expect(screen.queryByRole('button', { name: 'Voltar para Análises' })).toBeNull()
    expect(window.location.search).toBe('?area=lancamentos')
  })

  it('falha só nos limites não afeta a Carteira nem mostra "Ainda sem limite"', async () => {
    const { user, state } = setup()
    state.failBudgets = true
    await user.click(go('Planejamento'))
    await screen.findByText('Não deu para carregar dezembro')
    expect(screen.queryByText('Ainda sem limite')).toBeNull()
    expect(screen.queryByText('Quanto você quer gastar por mês?')).toBeNull()
    await user.click(go('Carteira'))
    expect(screen.getByRole('button', { name: 'Gasto 1' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('tentar novamente devolve o foco ao botão se falhar e ao total quando lê', async () => {
    const { user, state } = setup('/?area=planejamento')
    await budgetTotal('Restam para gastar: R$ 321,70')
    state.failBudgets = true
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect((await screen.findByRole('alert')).textContent).toContain('última versão de dezembro')
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Tentar de novo'))
    state.failBudgets = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await budgetTotal('Sobrou do planejado: R$ 321,70')
    expect(document.activeElement).toBe(document.getElementById('budget-summary'))
  })
})
