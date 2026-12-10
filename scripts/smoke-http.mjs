import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Called only with disposable, run-marked accounts prepared by run-browser-suite.ps1.
export async function smokeHttp({ authBase, apiBase, publicKey, user }) {
  const request = (url, options = {}) => fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) })
  const login = await request(`${authBase}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: user.password }),
  })
  assert.equal(login.status, 200, 'Login HTTP deve retornar 200.')
  const session = await login.json()
  assert.equal(session.user.id, user.id, 'Login deve preservar a identidade da fixture.')
  assert(session.access_token, 'Token de sessão ausente.')
  const headers = { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }
  assert.equal((await request(`${apiBase}/v1/ready`)).status, 200)
  const expense = { id: randomUUID(), description: 'Smoke HTTP local', amountCents: 1234, occurredOn: '2026-01-02', categoryId: 'expense-food' }
  const created = await request(`${apiBase}/v1/expenses`, { method: 'POST', headers, body: JSON.stringify(expense) })
  assert.equal(created.status, 201, 'Criação do lançamento deve retornar 201.')
  assert.deepEqual(await created.json(), { ...expense, kind: 'expense' })
  const monthly = await request(`${apiBase}/v1/monthly?month=2026-01`, { headers })
  assert.equal(monthly.status, 200)
  const summary = await monthly.json()
  assert.equal(summary.month, '2026-01')
  assert.deepEqual(summary.items, [{ ...expense, kind: 'expense' }])
  assert.deepEqual(summary.totals, { incomeCents: 0, expenseCents: 1234, balanceCents: -1234 })
}
