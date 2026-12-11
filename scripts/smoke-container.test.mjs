import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { smokeContainer } from './smoke-container.mjs'

const index = '<!doctype html><div id="root"></div><script type="module" src="/assets/index-abc.js"></script>'

// Servidor falso com o contrato da origem única; cada falha simula uma regressão da composição.
function fakeSite(fault) {
  return createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://fixture')
    const send = (status, type, body, cache) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' })
      res.end(body)
    }
    const api = (status, body, extra = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra })
      res.end(JSON.stringify(body))
    }
    if (pathname === '/v1/health') return api(200, { status: 'ok' })
    if (pathname === '/v1/ready') return fault === 'ready' ? api(200, { status: 'ready' }) : api(503, { status: 'unavailable' })
    if (pathname === '/v1/monthly') return api(401, { code: 'invalid_session' }, { 'WWW-Authenticate': 'Bearer' })
    if (pathname === '/v1' || pathname.startsWith('/v1/')) {
      if (fault === 'api fallback') return send(200, 'text/html', index, 'no-cache')
      return send(404, 'text/plain', 'not found', fault === 'cached 404' ? '' : 'no-store')
    }
    if (req.method !== 'GET') return send(405, 'text/plain', 'no', 'no-store')
    if (pathname === '/assets/index-abc.js') return send(200, 'text/javascript', '1', 'public, max-age=31536000, immutable')
    if ((pathname.includes('.') || pathname.startsWith('/assets/')) && fault !== 'asset fallback')
      return send(404, 'text/plain', 'not found', 'no-store')
    send(200, 'text/html', index, fault === 'cached index' ? 'public, max-age=31536000, immutable' : 'no-cache')
  })
}

for (const fault of ['', 'api fallback', 'cached 404', 'asset fallback', 'cached index']) {
  test(`smoke do container: ${fault || 'contrato correto'}`, async () => {
    const server = fakeSite(fault).listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const run = smokeContainer(`http://127.0.0.1:${server.address().port}`)
      if (fault) await assert.rejects(run, assert.AssertionError)
      else await run
    } finally {
      server.close()
    }
  })
}

test('smoke do serviço publicado exige /v1/ready 200', async () => {
  const server = fakeSite('ready').listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    await smokeContainer(base, { ready: 200 })
    await assert.rejects(smokeContainer(base), assert.AssertionError)
  } finally {
    server.close()
  }
})
