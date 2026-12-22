// Uso: node tests/runners/run-csp-check.mjs http://127.0.0.1:8080
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { browseCspJourney } from '../e2e/journey-csp.mjs'

const target = process.argv[2] ?? process.env.EZ_CSP_URL
assert(target, 'Informe a URL do servidor no ar (argumento ou EZ_CSP_URL).')
const browser = await chromium.launch()
try {
  await browseCspJourney(browser, new URL(target).origin)
  console.log('OK CSP: acesso, cadastro e callback sem violações.')
} finally {
  await browser.close()
}
