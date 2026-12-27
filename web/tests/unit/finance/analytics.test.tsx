import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../src/finance/FinanceScreen'
import { monthName, moveMonth, today } from '../../../src/finance/model/dates'
import type { Item } from '../../../src/finance/model/transaction'
import { media } from '../setup'
import { expense, income, monthly } from '../support/fixtures'
import { json, serveFetch } from '../support/http'

const month = today().slice(0, 7)
const name = monthName(month)
const previous = moveMonth(month, -1)
const entry = (digit: number, over: Partial<Item>): Item => ({
  ...expense,
  id: `3333333${String(digit)}-3333-4333-8333-333333333333`,
  occurredOn: `${month}-01`,
  ...over,
})
// Uma despesa em cada uma das seis categorias, e uma receita.
const items: Item[] = [
  { ...income, occurredOn: `${month}-01` },
  entry(1, { description: 'Aluguel', amountCents: 165000, categoryId: 'expense-other' }),
  entry(2, { description: 'Mercado', amountCents: 80000 }),
  entry(3, { description: 'Uber', amountCents: 9000, categoryId: 'expense-transport' }),
  entry(4, { description: 'Ônibus', amountCents: 6000, categoryId: 'expense-transport' }),
  entry(5, { description: 'Cinema', amountCents: 5000, categoryId: 'expense-leisure' }),
  entry(6, { description: 'Farmácia', amountCents: 4000, categoryId: 'expense-health' }),
  entry(7, { description: 'Curso', amountCents: 3000, categoryId: 'expense-education' }),
]

function setup(listed: Item[] = items, failing = false) {
  const state = { failing }
  const { calls } = serveFetch(call => {
    if (state.failing) return json(503, {})
    const asked = new URLSearchParams(call.path.split('?')[1]).get('month') ?? ''
    if (asked === previous) return json(200, monthly([{ ...expense, amountCents: 389737 }], asked))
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

const plain = (node?: Element | null) => (node?.textContent ?? '').replace(/\s/g, ' ')
const hero = () => document.getElementById('confirmed-scope') as HTMLElement
const finals = () => [...document.querySelectorAll('.analytics-hero [data-total-final]')].map(plain)
const facts = () => [...document.querySelectorAll('.analytics-hero .totals dt')].map(plain)
const ready = () => screen.findByRole('button', { name: 'Ver lançamentos' })
const spent = () => within(screen.getByRole('region', { name: 'Para onde foi' }))
const weeks = () => within(screen.getByRole('region', { name: 'Semana a semana' }))
const firstWeek = () => weeks().getAllByRole('listitem')[0] as HTMLElement
async function choose(user: ReturnType<typeof userEvent.setup>, option: string) {
  await user.click(document.getElementById('wallet-category') as HTMLElement)
  await user.click(screen.getByRole('menuitemradio', { name: option }))
}

describe('Análises', () => {
  beforeEach(() => window.history.replaceState(null, '', '/?area=analises'))

  it('mostra o gasto do mês, os fatos e o mês anterior inteiro', async () => {
    setup()
    await ready()
    expect(screen.getByText(`Você gastou em ${name}`)).toBeTruthy()
    expect(facts()).toEqual(['Entraram', 'Sobraram', 'Maior gasto: Aluguel'])
    expect(finals()).toEqual(['R$ 2.720,00', 'R$ 5.000,00', 'R$ 2.280,00', 'R$ 1.650,00'])
    const note = document.querySelector('[data-comparison="pending"]')
    expect(note?.textContent).toBe('')
    await waitFor(() => expect(plain(note)).toBe(`Em ${monthName(previous)} inteiro, saíram R$ 3.897,37.`))
  })

  it('a barra filtra a tela, leva ao bloco lilás e desfaz no segundo toque, sem reler', async () => {
    const { user, calls } = setup()
    await ready()
    await waitFor(() => expect(document.querySelector('[data-comparison="ready"]')).toBeTruthy())
    const reads = calls.length
    const list = spent()
      .getAllByRole('listitem')
      .map(node => plain(node))
    expect(list).toHaveLength(5)
    expect(list[0]).toBe('Outros R$ 1.650,00')
    const bar = spent().getByRole('button', { name: /^Transporte/ })
    await user.click(bar)
    expect(bar.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(bar)
    expect(hero().classList).toContain('go-to-target')
    expect(plain(within(hero()).getByRole('status'))).toBe(`Transporte em ${name}: R$ 150,00`)
    expect(facts()).toEqual(['Maior gasto: Uber'])
    expect(finals()).toEqual(['R$ 150,00', 'R$ 90,00'])
    expect(plain(document.querySelector('[data-comparison]'))).toBe('')
    // "Para onde foi" continua o do mês inteiro; as semanas ficam só com a categoria.
    expect(spent().getAllByRole('listitem').map(plain)).toEqual(list)
    expect(plain(firstWeek())).toMatch(/Saiu R\$ 150,00$/)
    expect(firstWeek().querySelectorAll('.category-bar')).toHaveLength(1)
    await user.click(bar)
    expect(finals()).toHaveLength(4)
    expect(calls).toHaveLength(reads)
  })

  it('escolher no painel "Ver todas" filtra, fecha e leva o foco ao filtro', async () => {
    const { user } = setup()
    await ready()
    await user.click(spent().getByRole('button', { name: 'Ver todas as 6' }))
    const panel = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Para onde foi' })
    await user.click(within(panel).getByRole('button', { name: /^Educação/ }))
    expect(panel.open).toBe(false)
    expect(document.activeElement?.id).toBe('wallet-category')
    expect(hero().classList).toContain('go-to-target')
    expect(finals()).toEqual(['R$ 30,00', 'R$ 30,00'])
  })

  it('categoria de receita usa o que entrou; sem lançamento, diz isso', async () => {
    const { user } = setup()
    await ready()
    await choose(user, 'Salário')
    expect(within(hero()).getByText(`Salário em ${name}`)).toBeTruthy()
    expect(facts()).toEqual(['Maior entrada: Salário'])
    expect(finals()).toEqual(['R$ 5.000,00', 'R$ 5.000,00'])
    expect(weeks().getByText(/^100% do que entrou foi /)).toBeTruthy()
    await choose(user, 'Rendimentos')
    expect(finals()).toEqual(['R$ 0,00'])
    expect(weeks().getByText('Nenhum lançamento para este filtro.')).toBeTruthy()
  })

  it('mês só com receita não inventa gasto nem porcentagem', async () => {
    setup([{ ...income, occurredOn: `${month}-01` }])
    await ready()
    expect(facts()).toEqual(['Entraram', 'Sobraram'])
    expect(finals()).toEqual(['R$ 0,00', 'R$ 5.000,00', 'R$ 5.000,00'])
    expect(screen.getAllByText(`Nenhum gasto em ${name}.`)).toHaveLength(2)
    expect(weeks().queryByText(/%/)).toBeNull()
    expect(plain(firstWeek())).toMatch(/Entrou R\$ 5\.000,00 ?Saiu R\$ 0,00$/)
  })

  it('saldo negativo diz "Faltaram"', async () => {
    setup(items.slice(1))
    await ready()
    expect(facts()).toContain('Faltaram')
    expect(finals()[2]).toBe('-R$ 2.720,00')
    expect(weeks().getByText(/^100% do que saiu foi /)).toBeTruthy()
  })

  it('com movimento, valor e barras partem do que estava na tela', async () => {
    media.matches = new Set(['(prefers-reduced-motion: no-preference)'])
    const { user } = setup()
    await ready()
    const settled = () => waitFor(() => expect(document.querySelector('[data-counting]')).toBeNull())
    expect(document.querySelector('[data-main-total] [data-counting]')).toBeTruthy()
    await settled()
    // Na primeira faixa, a saída ocupa 54,4% da maior barra, que é a receita.
    await choose(user, 'Transporte')
    expect(document.querySelectorAll('[data-counting]')).toHaveLength(2)
    const bar = firstWeek().querySelector<HTMLElement>('.category-bar')
    expect(Number.parseFloat(bar?.style.getPropertyValue('--bar-from') ?? '')).toBeCloseTo(54.4)
    expect(bar?.style.width).toBe('100%')
    await settled()
    expect(plain(document.querySelector('[data-main-total] dd > [aria-hidden]'))).toBe('R$ 150,00')
  })

  it('"Ver lançamentos" leva a categoria e o mês; voltar restaura os dois e o foco', async () => {
    const { user } = setup()
    await ready()
    await choose(user, 'Transporte')
    await user.click(await ready())
    expect(document.activeElement?.id).toBe('ledger-title')
    expect(document.getElementById('ledger-title')?.textContent).toBe('2 lançamentos')
    await choose(user, 'Todas as categorias')
    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    await screen.findByText(/^Nada em .+ ainda$/)
    await user.click(screen.getByRole('button', { name: 'Voltar para Análises' }))
    const back = await ready()
    await waitFor(() => expect(document.activeElement).toBe(back))
    expect(finals()).toEqual(['R$ 150,00', 'R$ 90,00'])
  })

  it('falha mantém o dado anterior sem "Ver lançamentos"; tentar de novo leva o foco ao resumo', async () => {
    const { user, state } = setup()
    await ready()
    state.failing = true
    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Esta é a última versão de .+ que chegou\.$/)
    expect(finals()[0]).toBe('R$ 2.720,00')
    expect(screen.queryByRole('button', { name: 'Ver lançamentos' })).toBeNull()
    state.failing = false
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await screen.findByText(/^Nada em .+ ainda$/)
    expect(document.activeElement?.id).toBe('confirmed-scope')
    expect(document.getElementById('wallet-category')).toBeTruthy()
  })

  it('falha sem dado não mostra valor nenhum', async () => {
    setup(items, true)
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Não deu para carregar /)
    expect(document.querySelector('.analytics-hero, .totals')).toBeNull()
  })
})
