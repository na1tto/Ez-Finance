// Contrato dos seletores das jornadas E2E. Mudar aqui exige mudar a UI, e vice-versa;
// `tests/unit/e2eContractSelectors.test.tsx` confere offline que a UI renderizada ainda os expõe.
export const exact = { exact: true }
export const clean = text => text.trim().replace(/\s/g, ' ')

export const ids = {
  monthlyTitle: 'monthly-title',
  ledgerTitle: 'ledger-title',
  transactionDialog: 'transaction-dialog',
  confirmedScope: 'confirmed-scope',
  analyticsEntries: 'analytics-entries',
  walletCategory: 'wallet-category',
}

export const selectors = {
  stage: '.stage',
  ledger: '.ledger',
  ledgerRows: '.ledger li',
  totals: '.totals',
  totalsValues: '.totals dd',
  report: '.report',
  balanceSurface: '.balance-surface',
  authCard: '.auth-card',
  balance: '[data-balance]',
  balanceFinal: '[data-balance-final]',
  // Saldo final, entradas e saídas, nessa ordem; a linha de comparação não é um total.
  balanceSelector: '[data-balance-final], .totals > :not([data-balance]) dd:not([data-comparison])',
  // Entradas e saídas do que está na lista, em Lançamentos.
  ledgerTotals: '.totals [data-total-final]',
  // Análises: o valor principal e, depois dele, os fatos do mês (entraram, sobraram ou faltaram, maior gasto).
  analyticsTotals: '.analytics-hero [data-total-final]',
  analyticsMain: '.analytics-hero [data-main-total]',
  weeks: '[aria-labelledby="weeks-title"] li',
  comparisonPending: '[data-comparison="pending"]',
  transactionDialog: `#${ids.transactionDialog}`,
  confirmedScope: `#${ids.confirmedScope}`,
}

// A Carteira e Análises leem o mês anterior depois do recorte. Espere essa leitura antes de observar ou interceptar
// o próximo `/v1/monthly`, senão a resposta da comparação passa pela do recorte.
export const comparisonSettled = page =>
  page.waitForFunction(selector => !document.querySelector(selector), selectors.comparisonPending)

// Em Análises e Lançamentos, mais de um valor conta ao mesmo tempo.
export const countingDone = page => page.waitForFunction(() => !document.querySelector('[data-counting]'))

export const entrySelector = id => `#entry-${id}`

// "Sair" fica no cartão da conta em Configurações.
export async function signOut(page) {
  const exit = page.getByRole('button', { name: 'Sair', ...exact })
  if (!(await exit.isVisible())) {
    await page.getByRole('button', { name: 'Configurações', ...exact }).click()
    await exit.waitFor()
  }
  await exit.click()
}

// Formulário de lançamento. O rótulo do valor muda com o tipo ("Quanto foi?" ou "Quanto entrou?").
export const categoryTile = id => `${selectors.transactionDialog} label:has(input[name="category"][value="${id}"])`
export const chooseCategory = (page, id) => page.locator(categoryTile(id)).click()
export const amountField = page => page.getByLabel(/^Quanto (foi|entrou)\?$/)
// O campo nativo por trás de "Outro dia": o seletor do navegador escreve nele.
export const dateField = page => page.locator('#expense-date')
export const discardQuestion = page => page.getByRole('group', { name: 'Descartar o que você mudou?', exact: true })
export const deleteQuestion = page => page.getByRole('group', { name: 'Excluir de vez este lançamento?', exact: true })

// Altura do painel e lugar de cada campo, sem contar a rolagem: erro, envio e pergunta não podem mudar nada aqui.
export const formGeometry = page =>
  page.locator(selectors.transactionDialog).evaluate(async panel => {
    await Promise.all(panel.getAnimations().map(animation => animation.finished))
    const { scrollTop } = panel.querySelector('[data-sheet-body]')
    const places = ['#expense-amount', '#expense-description', '#expense-category', '#expense-day', '[name="date"]']
    return {
      panel: Math.round(panel.getBoundingClientRect().height),
      ...Object.fromEntries(
        places.map(place => {
          const { x, y, width, height } = panel.querySelector(place).getBoundingClientRect()
          return [place, [x, y + scrollTop, width, height].map(Math.round)]
        }),
      ),
    }
  })

// Filtro de categoria da tela aberta. Trocar não relê o mês: a tela já muda no mesmo instante.
export const categoryFilter = page => page.locator(`#${ids.walletCategory}`)
export async function filterCategory(page, id) {
  await categoryFilter(page).click()
  await page.locator(`[role="menuitemradio"][data-category="${id}"]`).click()
}
export const chosenCategory = page => categoryFilter(page).getAttribute('data-category')

// Uma faixa de "Semana a semana": o texto lido e, em centavos, o que entrou e o que saiu.
export const readWeeks = page =>
  page.locator(selectors.weeks).evaluateAll(rows =>
    rows.map(row => {
      const cents = kind => Number(row.querySelector(`[data-flow="${kind}"]`)?.textContent.replace(/\D/g, '') ?? 0)
      return { days: row.firstElementChild.textContent, income: cents('income'), expense: cents('expense') }
    }),
  )
