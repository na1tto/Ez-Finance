// Contrato dos seletores das jornadas E2E. Mudar aqui exige mudar a UI, e vice-versa;
// `tests/unit/e2eContractSelectors.test.tsx` confere offline que a UI renderizada ainda os expõe.
export const exact = { exact: true }
export const clean = text => text.trim().replace(/\s/g, ' ')

export const ids = {
  monthlyTitle: 'monthly-title',
  ledgerTitle: 'ledger-title',
  periodReadingTitle: 'period-reading-title',
  transactionDialog: 'transaction-dialog',
  confirmedScope: 'confirmed-scope',
  summaryCategory: 'summary-category',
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
  // Saldo final, receitas e despesas, nessa ordem; a linha de comparação não é um total.
  balanceSelector: '[data-balance-final], .totals > :not([data-balance]) dd:not([data-comparison])',
  comparisonPending: '[data-comparison="pending"]',
  transactionDialog: `#${ids.transactionDialog}`,
  confirmedScope: `#${ids.confirmedScope}`,
}

// A Carteira lê o mês anterior depois do recorte. Espere essa leitura antes de observar ou interceptar
// o próximo `/v1/monthly`, senão a resposta da comparação passa pela do recorte.
export const comparisonSettled = page =>
  page.waitForFunction(selector => !document.querySelector(selector), selectors.comparisonPending)

export const entrySelector = id => `#entry-${id}`
export const categorySelector = id => `#category-${id}`

// "Sair" fica no cartão da conta em Configurações.
export async function signOut(page) {
  const exit = page.getByRole('button', { name: 'Sair', ...exact })
  if (!(await exit.isVisible())) {
    await page.getByRole('button', { name: 'Configurações', ...exact }).click()
    await exit.waitFor()
  }
  await exit.click()
}
