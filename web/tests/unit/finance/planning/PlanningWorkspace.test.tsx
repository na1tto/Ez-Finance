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
  asked?: string
  wrote?: string
  editable?: boolean
}

function setup({
  month = '2026-12',
  limits: chosen = limits,
  spent = usualSpending,
  now = '2026-12-22',
  state = 'ready',
  editable = false,
  asked = month,
  wrote,
}: Options = {}) {
  const shown = state === 'ready' || state === 'stale'
  const reload = vi.fn()
  const openCategory = vi.fn()
  const openLimit = vi.fn()
  render(
    <PlanningWorkspace
      budget={{
        query: { month: asked, revision: 0, enabled: true },
        view: shown ? buildBudget(monthly(spending(month, spent), month), { month, limits: chosen }, now) : undefined,
        month: shown ? month : undefined,
        loading: state === 'loading',
        failed: state === 'failed' || state === 'stale',
        stale: state === 'stale',
        wrote,
        reload,
      }}
      openCategory={openCategory}
      openLimit={editable ? openLimit : undefined}
    />,
  )
  return { reload, openCategory, openLimit }
}

const text = (node: Element | null) => (node?.textContent ?? '').replace(/\s+/g, ' ')
// O valor aparece duas vezes: para leitor de tela e nas partes desenhadas. Aqui conta só o primeiro.
const total = () => {
  const copy = document.getElementById('budget-summary')?.cloneNode(true) as Element | undefined
  copy?.querySelector('[data-budget-total] [aria-hidden]')?.remove()
  return text(copy ?? null)
}
const shares = () =>
  [...document.querySelectorAll('[data-ring]')].map(
    ring => ring.querySelector('[data-ring-share]')?.getAttribute('data-ring-share') ?? null,
  )
const group = (name: string) => screen.getByRole('region', { name })
const rows = (name: string) => within(group(name)).getAllByRole('listitem').map(text)
const see = (category: string) => `Ver lançamentos de ${category}`

describe('PlanningWorkspace', () => {
  it('mês atual: total, contexto e linhas com situação, valor e ritmo por dia', () => {
    setup()
    expect(total()).toBe(
      'Restam para gastarR$ 321,70Até 31 de dezembro, em 5 categoriasJá usouR$ 1.378,30PlanejouR$ 1.700,0010 dias para virar o mês',
    )
    const [leisure, education, food, transport, health] = rows('Com limite')
    expect(leisure).toContain('LazerPassou R$ 40,00R$ 240,00 de R$ 200,00')
    expect(leisure).not.toContain('por dia')
    expect(education).toContain('EducaçãoLimite atingidoRestam R$ 0,00R$ 150,00 de R$ 150,00')
    expect(education).not.toContain('por dia')
    expect(food).toContain('AlimentaçãoPerto do limiteRestam R$ 87,60R$ 8,76 por diaR$ 712,40 de R$ 800,00')
    expect(transport).toContain('TransporteRestam R$ 114,00R$ 11,40 por diaR$ 186,00 de R$ 300,00')
    expect(health).toContain('R$ 16,01 por dia')
    expect(rows('Ainda sem limite')).toEqual(['Outros Gastou R$ 1.345,00'])
  })

  it('acima no total e singular de categoria e dia', () => {
    setup({ limits: limits.slice(0, 1), spent: { 'expense-education': 23000 }, now: '2026-12-31' })
    expect(total()).toBe(
      'Passou do planejado-R$ 80,00Até 31 de dezembro, em 1 categoriaJá usouR$ 230,00PlanejouR$ 150,00Último dia do mês',
    )
  })

  it('os anéis são decorativos, mostram a parte usada e param no cheio quando o gasto passa', () => {
    setup()
    expect(shares()).toEqual(['81', '100', '100', '89', '62', '36'])
    for (const ring of document.querySelectorAll('[data-ring] > svg'))
      expect(ring.getAttribute('aria-hidden')).toBe('true')
  })

  it('sem gasto, o anel fica só com o trilho', () => {
    setup({ limits: limits.slice(0, 1), spent: {} })
    expect(shares()).toEqual([null, null])
  })

  it.each([
    [14999, '99%'],
    [15000, '100%'],
    [15001, '101%'],
    [99999999, '+999%'],
  ])('mês encerrado com %i centavos de R$ 150,00: %s do planejado', (cents, percent) => {
    setup({ month: '2026-11', limits: limits.slice(0, 1), spent: { 'expense-education': cents } })
    expect(total().endsWith(`${percent} do planejado`)).toBe(true)
  })

  it('mês encerrado: "Sobraram", sem ritmo, com os lançamentos à mão', () => {
    setup({ month: '2026-11', editable: true })
    expect(total()).toBe(
      'Sobrou do planejadoR$ 321,70Mês encerrado, em 5 categoriasJá usouR$ 1.378,30PlanejouR$ 1.700,0081% do planejado',
    )
    expect(text(group('Com limite'))).toContain('Sobraram R$ 87,60')
    expect(text(group('Com limite'))).not.toMatch(/Restam|por dia/)
    expect(screen.getAllByRole('button')).toHaveLength(6)
    expect(screen.getByRole('button', { name: see('Outros') })).toBeTruthy()
  })

  it('mês futuro: só os limites, com o anel vazio, sem "Ainda sem limite" e sem ações', () => {
    setup({ month: '2027-01', spent: {}, editable: true })
    expect(total()).toBe('Planejado para janeiroR$ 1.700,00Em 5 categorias, ainda sem gastosJaneiro ainda não começou')
    expect(rows('Com limite')).toEqual([
      'AlimentaçãoLimite de R$ 800,00',
      'TransporteLimite de R$ 300,00',
      'SaúdeLimite de R$ 250,00',
      'LazerLimite de R$ 200,00',
      'EducaçãoLimite de R$ 150,00',
    ])
    expect(shares()).toEqual([null, null, null, null, null, null])
    expect(screen.queryByText('Ainda sem limite')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('nenhum limite no mês atual: convite e categorias por gasto', () => {
    setup({ limits: [] })
    expect(screen.getByRole('heading', { name: 'Quanto você quer gastar por mês?' })).toBeTruthy()
    expect(rows('Ainda sem limite').map(row => row.split(' ')[0])).toEqual([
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
    expect(screen.getByRole('heading', { name: 'Nenhum limite em novembro' })).toBeTruthy()
    expect(rows('Ainda sem limite')).toHaveLength(6)
    expect(screen.queryByRole('button', { name: /Definir limite/ })).toBeNull()
  })

  it('nenhum limite no mês futuro: só o aviso', () => {
    setup({ month: '2027-01', limits: [], spent: {} })
    expect(screen.getByRole('heading', { name: 'Nenhum limite em janeiro' })).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('todas as categorias com limite: sem o grupo "Ainda sem limite"', () => {
    setup({ limits: [...limits, { categoryId: 'expense-other', limitCents: 200000 }] })
    expect(rows('Com limite')).toHaveLength(6)
    expect(screen.queryByText('Ainda sem limite')).toBeNull()
  })

  it('carregando: avisa sem mostrar número', () => {
    setup({ state: 'loading' })
    expect(screen.getByRole('status').textContent).toBe('Carregando dezembro…')
    expect(document.body.textContent).not.toContain('R$')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('falha sem leitura anterior: só o erro e a nova tentativa', async () => {
    const { reload } = setup({ state: 'failed' })
    expect(text(screen.getByRole('alert'))).toBe(
      'Não deu para carregar dezembroSeus limites continuam salvos. Confira a internet e tente de novo.',
    )
    expect(document.body.textContent).not.toMatch(/R\$|última versão/i)
    expect(document.getElementById('budget-summary')).toBeNull()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('falha com dado anterior: identifica o mês e não oferece ação sobre ele', () => {
    setup({ state: 'stale', editable: true, asked: '2027-01' })
    expect(text(screen.getByRole('alert'))).toBe(
      'Não deu para carregar janeiroEsta é a última versão de dezembro que chegou.',
    )
    expect(total()).toContain('Restam para gastarR$ 321,70')
    expect(rows('Com limite')).toHaveLength(5)
    expect(screen.getAllByRole('button').map(text)).toEqual(['Tentar de novo'])
  })

  it('falha ao reler o mesmo mês: diz que não atualizou e não convida a definir limite', () => {
    setup({ state: 'stale', editable: true, limits: [] })
    expect(text(screen.getByRole('alert'))).toContain('Não deu para atualizar agora')
    expect(screen.getByRole('heading', { name: 'Nenhum limite em dezembro' })).toBeTruthy()
    expect(screen.getAllByRole('button').map(text)).toEqual(['Tentar de novo'])
  })

  it.each(['failed', 'stale'] as const)('falha (%s) depois de salvar: diz os dois resultados', state => {
    setup({ state, wrote: 'Limite salvo.' })
    const alert = text(screen.getByRole('alert'))
    expect(alert).toContain('Limite salvo. Não deu para atualizar a tela')
    expect(alert).toContain('Tentar de novo só atualiza a tela; não é preciso salvar outra vez.')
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
    expect(named('Lazer, passou R$ 40,00, gasto de R$ 240,00 de R$ 200,00')).toBeTruthy()
    expect(named('Educação, limite atingido, restam R$ 0,00, gasto de R$ 150,00 de R$ 150,00')).toBeTruthy()
    expect(named('Transporte, restam R$ 114,00, gasto de R$ 186,00 de R$ 300,00')).toBeTruthy()
    expect(document.querySelector('button button')).toBeNull()
    await user.click(food)
    const define = screen.getByRole('button', { name: 'Definir limite de Outros' })
    await user.click(define)
    expect(openLimit.mock.calls).toEqual([
      ['expense-food', food],
      ['expense-other', define],
    ])
  })
})
