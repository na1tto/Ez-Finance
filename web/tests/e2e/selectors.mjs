// Contrato dos seletores das jornadas E2E (AGENTS.md, regra 6). Mudar aqui exige mudar a UI, e vice-versa;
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
  // Saldo final, receitas e despesas, nessa ordem.
  balanceSelector: '[data-balance-final], .totals > :not([data-balance]) dd',
  transactionDialog: `#${ids.transactionDialog}`,
  confirmedScope: `#${ids.confirmedScope}`,
}

export const entrySelector = id => `#entry-${id}`
export const categorySelector = id => `#category-${id}`
