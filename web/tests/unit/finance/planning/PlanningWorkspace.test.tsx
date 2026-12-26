import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { buildBudget, type Budget } from '../../../../src/finance/model/budget'
import { PlanningWorkspace } from '../../../../src/finance/planning/PlanningWorkspace'
import { limits, spending, usualSpending } from '../../support/budget'
import { monthly } from '../../support/fixtures'

type Options = {
  month?: string
  limits?: Budget['limits']
  spent?: Parameters<typeof spending>[1]
  now?: string
  state?: 'ready' | 'loading' | 'failed' | 'stale'
  editable?: boolean
}

function setup({
  month = '2026-12',
  limits: chosen = limits,
  spent = usualSpending,
  now = '2026-12-22',
  state = 'ready',
  editable = false,
}: Options = {}) {
  const shown = state === 'ready' || state === 'stale'
  const reload = vi.fn()
  const openCategory = vi.fn()
  const openLimit = vi.fn()
  render(
    <PlanningWorkspace
      budget={{
        query: { month, revision: 0, enabled: true },
        view: shown ? buildBudget(monthly(spending(month, spent), month), { month, limits: chosen }, now) : undefined,
        month: shown ? month : undefined,
        loading: state === 'loading',
        failed: state === 'failed' || state === 'stale',
        stale: state === 'stale',
        reload,
      }}
      openCategory={openCategory}
      openLimit={editable ? openLimit : undefined}
    />,
  )
  return { reload, openCategory, openLimit }
}

const text = (node: Element | null) => (node?.textContent ?? '').replace(/\s+/g, ' ')
const total = () => text(document.getElementById('budget-title')?.closest('section') ?? null)
const group = (name: string) => screen.getByRole('region', { name })
const rows = (name: string) => within(group(name)).getAllByRole('listitem').map(text)
const see = (category: string) => `Ver lançamentos de ${category}`

describe('PlanningWorkspace', () => {
  it('mês atual: total, contexto e linhas com situação, valor e ritmo por dia', () => {
    setup()
    expect(total()).toBe('Restam R$ 321,70de R$ 1.700,00 em 5 categorias com limite · 10 dias até o fim do mês')
    const [leisure, education, food, transport, health] = rows('Com limite')
    expect(leisure).toContain('LazerR$ 40,00 acimaR$ 240,00 de R$ 200,00')
    expect(leisure).not.toContain('por dia')
    expect(education).toContain('EducaçãoLimite atingidoRestam R$ 0,00R$ 150,00 de R$ 150,00')
    expect(education).not.toContain('por dia')
    expect(food).toContain('AlimentaçãoPerto do limiteRestam R$ 87,60R$ 712,40 de R$ 800,00')
    expect(food).toContain('cerca de R$ 8,76 por dia')
    expect(transport).toContain('TransporteRestam R$ 114,00R$ 186,00 de R$ 300,00')
    expect(health).toContain('cerca de R$ 16,01 por dia')
    expect(rows('Sem limite')).toEqual([`OutrosR$ 1.345,00${see('Outros')}`])
  })

  it('acima no total e singular de categoria e dia', () => {
    setup({ limits: limits.slice(0, 1), spent: { 'expense-education': 23000 }, now: '2026-12-31' })
    expect(total()).toBe('R$ 80,00 acimade R$ 150,00 em 1 categoria com limite · 1 dia até o fim do mês')
  })

  it('a barra é decorativa e marca o limite dentro dela quando o gasto passa', () => {
    setup({ limits: limits.slice(3, 4), spent: { 'expense-leisure': 40000 } })
    const bars = [...document.querySelectorAll('[data-budget-bar]')]
    expect(bars).toHaveLength(2)
    for (const bar of bars) {
      expect(bar.getAttribute('aria-hidden')).toBe('true')
      expect([...bar.querySelectorAll<HTMLElement>('[style]')].map(part => part.getAttribute('style'))).toEqual([
        'width: 50%;',
        'width: 50%;',
        'left: 50%;',
      ])
    }
  })

  it('mês encerrado: "Sobraram", sem ritmo, com os lançamentos à mão', () => {
    setup({ month: '2026-11', editable: true })
    expect(total()).toBe('Sobraram R$ 321,70de R$ 1.700,00 em 5 categorias com limite · mês encerrado')
    expect(text(group('Com limite'))).toContain('Sobraram R$ 87,60')
    expect(text(group('Com limite'))).not.toMatch(/Restam|por dia/)
    expect(screen.getAllByRole('button')).toHaveLength(6)
    expect(screen.getByRole('button', { name: see('Outros') })).toBeTruthy()
  })

  it('mês futuro: só os limites, sem barra, sem "Sem limite" e sem ações', () => {
    setup({ month: '2027-01', spent: {}, editable: true })
    expect(total()).toBe('Limite de R$ 1.700,00em 5 categorias · Ainda sem gastos')
    expect(rows('Com limite')).toEqual([
      'AlimentaçãoLimite de R$ 800,00',
      'TransporteLimite de R$ 300,00',
      'SaúdeLimite de R$ 250,00',
      'LazerLimite de R$ 200,00',
      'EducaçãoLimite de R$ 150,00',
    ])
    expect(document.querySelector('[data-budget-bar]')).toBeNull()
    expect(screen.queryByText('Sem limite')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('nenhum limite no mês atual: convite e categorias por gasto', () => {
    setup({ limits: [] })
    expect(screen.getByRole('heading', { name: 'Defina um limite para saber quanto ainda pode gastar.' })).toBeTruthy()
    expect(rows('Categorias por gasto').map(row => row.split('R$')[0])).toEqual([
      'Outros',
      'Alimentação',
      'Lazer',
      'Transporte',
      'Educação',
      'Saúde',
    ])
    expect(screen.queryByRole('region', { name: 'Com limite' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Definir limite/ })).toBeNull()
  })

  it('nenhum limite fora do mês atual: o encerrado mantém o gasto; o futuro, não', () => {
    setup({ month: '2026-11', limits: [], editable: true })
    expect(screen.getByRole('heading', { name: 'Nenhum limite neste mês' })).toBeTruthy()
    expect(rows('Categorias por gasto')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: /Definir limite/ })).toBeNull()
  })

  it('nenhum limite no mês futuro: só o aviso', () => {
    setup({ month: '2027-01', limits: [], spent: {} })
    expect(screen.getByRole('heading', { name: 'Nenhum limite neste mês' })).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('todas as categorias com limite: sem o grupo "Sem limite"', () => {
    setup({ limits: [...limits, { categoryId: 'expense-other', limitCents: 200000 }] })
    expect(rows('Com limite')).toHaveLength(6)
    expect(screen.queryByText('Sem limite')).toBeNull()
  })

  it('carregando: avisa sem mostrar número', () => {
    setup({ state: 'loading' })
    expect(screen.getByRole('status').textContent).toBe('Carregando orçamento…')
    expect(document.body.textContent).not.toContain('R$')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('falha sem leitura anterior: só o erro e a nova tentativa', async () => {
    const { reload } = setup({ state: 'failed' })
    expect(screen.getByRole('alert').textContent).toBe('Não foi possível carregar o orçamento.')
    expect(document.body.textContent).not.toMatch(/R\$|limite|dados anteriores/i)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('falha com dado anterior: identifica o mês e não oferece ação sobre ele', () => {
    setup({ state: 'stale', editable: true })
    expect(screen.getByRole('alert').textContent).toBe('Não foi possível carregar o orçamento.')
    expect(document.body.textContent).toContain('Exibindo dados anteriores: dezembro de 2026.')
    expect(total()).toContain('Restam R$ 321,70')
    expect(rows('Com limite')).toHaveLength(5)
    expect(screen.getAllByRole('button').map(text)).toEqual(['Tentar novamente'])
  })

  it('"Ver lançamentos" sempre diz a categoria e abre a dela', async () => {
    const { openCategory } = setup()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: see('Lazer') }))
    await user.click(screen.getByRole('button', { name: see('Outros') }))
    expect(openCategory.mock.calls).toEqual([['expense-leisure'], ['expense-other']])
    expect(screen.getAllByRole('button')).toHaveLength(6)
  })

  it('com openLimit, a linha e "Definir limite" abrem o limite da categoria', async () => {
    const { openLimit } = setup({ editable: true })
    const user = userEvent.setup()
    const named = (name: string) =>
      screen.getByRole('button', { name: (value: string) => value.replace(/\s/g, ' ') === name })
    const food = named('Alimentação, perto do limite, restam R$ 87,60, gasto de R$ 712,40 de R$ 800,00')
    expect(named('Lazer, R$ 40,00 acima, gasto de R$ 240,00 de R$ 200,00')).toBeTruthy()
    expect(named('Educação, limite atingido, restam R$ 0,00, gasto de R$ 150,00 de R$ 150,00')).toBeTruthy()
    expect(named('Transporte, restam R$ 114,00, gasto de R$ 186,00 de R$ 300,00')).toBeTruthy()
    await user.click(food)
    const define = screen.getByRole('button', { name: 'Definir limite de Outros' })
    await user.click(define)
    expect(openLimit.mock.calls).toEqual([
      ['expense-food', food],
      ['expense-other', define],
    ])
  })
})
