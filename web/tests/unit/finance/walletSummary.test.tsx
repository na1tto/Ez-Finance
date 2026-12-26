import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FinanceScreen } from '../../../src/finance/FinanceScreen'
import { moveMonth, today } from '../../../src/finance/model/dates'
import { expense, income, monthly } from '../support/fixtures'
import { json, serveFetch } from '../support/http'

const month = today().slice(0, 7)
const previous = moveMonth(month, -1)

// Mês atual com uma receita e uma despesa; o anterior, no dia 1º, com uma despesa maior.
function setup(previousStatus = 200) {
  const server = serveFetch(call => {
    const query = new URLSearchParams(call.path.split('?')[1])
    const asked = query.get('month') ?? ''
    if (asked === previous && previousStatus !== 200) return json(previousStatus, {})
    const items =
      asked === month
        ? [expense, income].map(item => ({ ...item, occurredOn: today() }))
        : asked === previous
          ? [{ ...expense, amountCents: 5000, occurredOn: `${previous}-01` }]
          : []
    return json(200, monthly(items, asked))
  })
  const expire = vi.fn()
  render(
    <FinanceScreen
      token="token-a"
      userId="pessoa-1"
      lifetime={new AbortController().signal}
      expire={expire}
      signOut={vi.fn()}
    />,
  )
  return { ...server, expire }
}
const notes = () =>
  [...document.querySelectorAll('[data-comparison="ready"]')].map(note => (note.textContent ?? '').replace(/\s/g, ' '))

describe('Carteira', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'))

  // A comparação sai 400 ms depois do resumo. O relógio é do teste: com o real, uma máquina lenta passava da pausa.
  describe('pausa antes da comparação', () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => void vi.useRealTimers())
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

    it('mostra os totais sem esperar a comparação e depois a completa', async () => {
      const { calls } = setup()
      await wait(0)
      expect(screen.getByRole('button', { name: 'Almoço' })).toBeTruthy()
      expect(notes()).toHaveLength(0)
      await wait(400)
      expect(notes()).toHaveLength(1)
      expect(notes()[0]).toMatch(/^R\$ 5\.014,10 acima de .+ até aqui$/)
      expect(calls.map(call => call.path)).toEqual([`/v1/monthly?month=${month}`, `/v1/monthly?month=${previous}`])
    })

    it('folhear os meses não lê a comparação dos que ficaram para trás', async () => {
      const { calls } = setup()
      const settled = async () => {
        await wait(0)
        await wait(399)
        expect(document.querySelector('[data-comparison="pending"]')).toBeTruthy()
      }
      await settled()
      fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
      await settled()
      fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
      await wait(0)
      await wait(400)
      expect(notes()).toHaveLength(1)
      const before = moveMonth(previous, -1)
      const months = [month, previous, before, moveMonth(before, -1)]
      expect(calls.map(call => call.path)).toEqual(months.map(asked => `/v1/monthly?month=${asked}`))
    })
  })

  it('falha da comparação não vira erro da tela', async () => {
    setup(503)
    await screen.findByRole('button', { name: 'Almoço' })
    await waitFor(() => expect(document.querySelector('[data-comparison]')).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelector('.totals')?.textContent).toContain('35,90')
  })

  it('401 na comparação expira a sessão', async () => {
    const { expire } = setup(401)
    await waitFor(() => expect(expire).toHaveBeenCalledWith('token-a'))
  })

  it('mês futuro não tem comparação', async () => {
    const { calls } = setup()
    await waitFor(() => expect(notes()).toHaveLength(1))
    await userEvent.setup().click(screen.getByRole('button', { name: 'Próximo mês' }))
    await screen.findByText(/^Nada em .+ ainda$/)
    expect(document.querySelector('[data-comparison]')).toBeNull()
    expect(screen.queryByText(/saíram/)).toBeNull()
    expect(calls).toHaveLength(3)
  })

  it('a barra filtra só a lista, sem reler nem mexer no topo, e desfaz no segundo clique', async () => {
    const user = userEvent.setup()
    const { calls } = setup()
    const bar = within(await screen.findByRole('region', { name: 'Maiores gastos' })).getByRole('button')
    await waitFor(() => expect(notes()).toHaveLength(1))
    const top = document.querySelector('.totals')?.textContent
    const reads = calls.length
    await user.click(bar)
    expect(bar.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(bar)
    expect(screen.queryByRole('button', { name: 'Salário' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Almoço' })).toBeTruthy()
    expect(document.querySelector('.ledger')?.classList).toContain('go-to-target')
    expect(document.querySelector('.totals')?.textContent).toBe(top)
    await user.click(bar)
    expect(bar.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Salário' })).toBeTruthy()
    expect(calls).toHaveLength(reads)
  })

  it('oferece "Mês atual" só fora dele e mantém o filtro ao trocar de tela', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByRole('button', { name: 'Almoço' })
    expect(screen.queryByRole('button', { name: 'Mês atual' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    const nav = within(screen.getAllByRole('navigation', { name: 'Navegação financeira' })[0] as HTMLElement)
    await user.click(nav.getByRole('button', { name: 'Lançamentos' }))
    await user.click(screen.getByRole('button', { name: 'Mês atual' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Próximo mês' }))
    await screen.findByRole('button', { name: 'Almoço' })
    await user.click(nav.getByRole('button', { name: 'Configurações' }))
    expect(screen.queryByLabelText('Categoria do resumo')).toBeNull()
  })
})
