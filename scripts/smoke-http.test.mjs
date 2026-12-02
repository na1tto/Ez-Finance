import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { smokeHttp } from './smoke-http.mjs'

// Local fake HTTP service: tests the smoke contract, not the real Supabase stack.
for (const scenario of ['success', 'wrong identity', 'wrong summary']) {
  test(`smoke contract: ${scenario}`, async () => {
    let expense
    const paths = []
    const server = createServer(async (req, res) => {
      paths.push(req.url)
      res.setHeader('Content-Type', 'application/json')
      if (req.url.startsWith('/auth/v1/token')) {
        assert.equal(req.headers.apikey, 'fixture-public')
        const chunks = []; for await (const chunk of req) chunks.push(chunk)
        assert.deepEqual(JSON.parse(Buffer.concat(chunks)), { email: 'fixture@example.invalid', password: 'fixture-only' })
        res.end(JSON.stringify({ user: { id: scenario === 'wrong identity' ? 'other' : 'fixture-user' }, access_token: 'fixture-token' }))
      } else if (req.url === '/v1/ready') {
        res.end('{"status":"ok"}')
      } else if (req.url === '/v1/expenses') {
        assert.equal(req.headers.authorization, 'Bearer fixture-token')
        const chunks = []; for await (const chunk of req) chunks.push(chunk)
        expense = { ...JSON.parse(Buffer.concat(chunks)), kind: 'expense' }
        res.statusCode = 201
        res.end(JSON.stringify(expense))
      } else if (req.url === '/v1/monthly?month=2026-01') {
        res.end(JSON.stringify({ month: '2026-01', items: [expense], totals: { incomeCents: 0, expenseCents: scenario === 'wrong summary' ? 1 : 1234, balanceCents: -1234 } }))
      } else { res.statusCode = 404; res.end('{}') }
    })
    server.listen(0, '127.0.0.1'); await once(server, 'listening')
    const base = `http://127.0.0.1:${server.address().port}`
    try {
      const run = () => smokeHttp({ authBase: base, apiBase: base, publicKey: 'fixture-public', user: { id: 'fixture-user', email: 'fixture@example.invalid', password: 'fixture-only' } })
      if (scenario === 'success') {
        await run()
        assert.deepEqual(paths, ['/auth/v1/token?grant_type=password', '/v1/ready', '/v1/expenses', '/v1/monthly?month=2026-01'])
      } else { await assert.rejects(run, assert.AssertionError) }
    } finally { await new Promise(resolve => server.close(resolve)) }
  })
}
