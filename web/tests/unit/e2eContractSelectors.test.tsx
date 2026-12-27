import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/App'
import { today } from '../../src/finance/model/dates'
import { json, serveFetch } from './support/http'
import { expense, monthly } from './support/fixtures'

// As jornadas são .mjs sem tipos (fora do tsc): o módulo é carregado por caminho e tipado aqui.
type Contract = {
  ids: Record<'monthlyTitle' | 'ledgerTitle' | 'confirmedScope' | 'analyticsEntries' | 'walletCategory', string>
  selectors: Record<
    | 'stage'
    | 'ledger'
    | 'ledgerRows'
    | 'totals'
    | 'report'
    | 'balanceSurface'
    | 'authCard'
    | 'balance'
    | 'balanceFinal'
    | 'balanceSelector'
    | 'ledgerTotals'
    | 'analyticsTotals'
    | 'analyticsMain'
    | 'weeks'
    | 'transactionDialog',
    string
  >
  entrySelector: (id: string) => string
  categoryTile: (id: string) => string
}
const contractPath = '../e2e/selectors.mjs'
const { ids, selectors, entrySelector, categoryTile } = (await import(contractPath)) as Contract

// Contrato offline com as jornadas Playwright: se a UI perder um destes seletores,
// o `make check` falha sem precisar de Docker nem do Supabase local.
const session = vi.hoisted(() => ({ signedIn: false }))

vi.mock('../../src/auth/client', () => ({ configurationError: '' }))
vi.mock('../../src/auth/useSession', () => ({
  useSession: () => ({
    identity: session.signedIn
      ? {
          session: { access_token: 'token-a', user: { id: 'pessoa-1', email: 'pessoa@exemplo.test' } },
          lifetime: new AbortController(),
          epoch: 1,
        }
      : null,
    pending: false,
    verifyingError: false,
    failure: '',
    signIn: vi.fn(() => Promise.resolve('')),
    signUp: vi.fn(() => Promise.resolve({ kind: 'verified' })),
    verify: vi.fn(),
    retry: vi.fn(),
    expire: vi.fn(),
    signOut: vi.fn(() => Promise.resolve()),
  }),
}))

const css = (selector: string) => document.querySelector(selector)
const found = (selector: string) => expect(css(selector), `seletor ausente: ${selector}`).not.toBeNull()

describe('contrato de seletores das jornadas E2E', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
    session.signedIn = false
  })

  it('a tela de acesso expõe .stage e .auth-card', () => {
    render(<App />)
    found(selectors.stage)
    found(selectors.authCard)
  })

  it('a tela de acesso não tem moldura em volta do fundo nem rodapé repetido', () => {
    render(<App />)
    expect(css(selectors.stage)?.className).not.toMatch(/(^|\s)p[xytrbse]?-/)
    expect(screen.getAllByRole('link', { name: 'Diagnóstico local' })).toHaveLength(1)
  })

  it('o resumo mensal expõe os ids, as classes e os atributos de saldo', async () => {
    session.signedIn = true
    const item = { ...expense, occurredOn: today() }
    serveFetch(call =>
      call.path.startsWith('/v1/monthly') ? json(200, monthly([item], today().slice(0, 7))) : json(404, {}),
    )
    render(<App />)
    await waitFor(() => found(entrySelector(item.id)))
    found(selectors.stage)
    for (const id of [ids.monthlyTitle, ids.ledgerTitle, ids.confirmedScope, ids.walletCategory]) found(`#${id}`)
    for (const selector of [
      selectors.ledger,
      selectors.ledgerRows,
      selectors.totals,
      selectors.report,
      selectors.balanceSurface,
      selectors.balance,
      selectors.balanceFinal,
    ])
      found(selector)
    expect(document.querySelectorAll(selectors.balanceSelector)).toHaveLength(3)
    const nav = within(screen.getAllByRole('navigation', { name: 'Navegação financeira' })[0] as HTMLElement)
    await userEvent.setup().click(nav.getByRole('button', { name: 'Lançamentos' }))
    for (const selector of [`#${ids.ledgerTitle}`, `#${ids.confirmedScope}`, `#${ids.walletCategory}`]) found(selector)
    expect(document.querySelectorAll(selectors.ledgerTotals)).toHaveLength(2)
    await userEvent.setup().click(nav.getByRole('button', { name: 'Análises' }))
    for (const id of [ids.confirmedScope, ids.analyticsEntries, ids.walletCategory]) found(`#${id}`)
    found(selectors.analyticsMain)
    found(`${selectors.weeks} [data-flow="expense"]`)
    expect(document.querySelectorAll(selectors.analyticsTotals)).toHaveLength(4)
  })

  it('o editor abre com #transaction-dialog e os campos que as jornadas medem e preenchem', async () => {
    session.signedIn = true
    serveFetch(call => (call.path.startsWith('/v1/monthly') ? json(200, monthly([])) : json(404, {})))
    render(<App />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Registrar' }))
    found(selectors.transactionDialog)
    found(categoryTile('expense-food'))
    for (const place of [
      '#expense-amount',
      '#expense-description',
      '#expense-category',
      '#expense-day',
      '#expense-date',
    ])
      found(`${selectors.transactionDialog} [data-sheet-body] ${place}`)
    found(`${selectors.transactionDialog} [name="date"]`)
  })
})
