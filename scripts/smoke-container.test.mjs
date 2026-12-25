import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { checkCaCertificate, smokeContainer } from './smoke-container.mjs'

const index = '<!doctype html><div id="root"></div><script type="module" src="/assets/index-abc.js"></script>'

const webHeaders = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; connect-src 'self' https://x.supabase.co; object-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
}
const apiHeaders = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}
const without = (headers, name) => Object.fromEntries(Object.entries(headers).filter(([key]) => key !== name))
const csp = (headers, from, to) => ({
  ...headers,
  'Content-Security-Policy': headers['Content-Security-Policy'].replace(from, to),
})

// Falhas de cabeçalho: cada uma troca os cabeçalhos da SPA ou da API.
const webFaults = {
  'spa sem csp': without(webHeaders, 'Content-Security-Policy'),
  'spa com script inline': csp(webHeaders, "script-src 'self'", "script-src 'self' 'unsafe-inline'"),
  'spa sem default-src': csp(webHeaders, "default-src 'self'; ", ''),
  'spa sem object-src': csp(webHeaders, "object-src 'none'; ", ''),
  'spa em iframe': csp(webHeaders, "frame-ancestors 'none'", "frame-ancestors *"),
  'spa sem nosniff': without(webHeaders, 'X-Content-Type-Options'),
  'spa sem x-frame-options': without(webHeaders, 'X-Frame-Options'),
  'spa sem referrer-policy': without(webHeaders, 'Referrer-Policy'),
}
const apiFaults = {
  'api sem csp': without(apiHeaders, 'Content-Security-Policy'),
  'api com csp frouxa': csp(apiHeaders, "default-src 'none'", "default-src 'self'"),
  'api em iframe': csp(apiHeaders, "; frame-ancestors 'none'", ''),
  'api sem nosniff': without(apiHeaders, 'X-Content-Type-Options'),
  'api sem referrer-policy': without(apiHeaders, 'Referrer-Policy'),
}
const hsts = { 'Strict-Transport-Security': 'max-age=31536000' }

// Servidor falso com o contrato da origem única; cada falha simula uma regressão da composição.
function fakeSite(fault) {
  return createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://fixture')
    const send = (status, type, body, cache) => {
      res.writeHead(status, {
        ...(webFaults[fault] ?? webHeaders),
        ...(fault === 'hsts' ? hsts : {}),
        'Content-Type': type,
        'Cache-Control': cache,
      })
      res.end(body)
    }
    const api = (status, body, extra = {}) => {
      res.writeHead(status, {
        ...(apiFaults[fault] ?? apiHeaders),
        ...(fault === 'hsts' ? hsts : {}),
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...extra,
      })
      res.end(JSON.stringify(body))
    }
    if (pathname === '/v1/health') return api(200, { status: 'ok' })
    if (pathname === '/v1/ready') return fault === 'ready' ? api(200, { status: 'ready' }) : api(503, { status: 'unavailable' })
    if (pathname === '/v1/monthly') return api(401, { code: 'invalid_session' }, { 'WWW-Authenticate': 'Bearer' })
    if (pathname === '/v1' || pathname.startsWith('/v1/')) {
      if (fault === 'api fallback') return send(200, 'text/html', index, 'no-cache')
      return api(404, { code: 'not_found' }, fault === 'cached 404' ? { 'Cache-Control': '' } : {})
    }
    if (req.method !== 'GET') return send(405, 'text/plain', 'no', 'no-store')
    if (pathname === '/assets/index-abc.js') return send(200, 'text/javascript', '1', 'public, max-age=31536000, immutable')
    if ((pathname.includes('.') || pathname.startsWith('/assets/')) && fault !== 'asset fallback')
      return send(404, 'text/plain', 'not found', 'no-store')
    send(200, 'text/html', index, fault === 'cached index' ? 'public, max-age=31536000, immutable' : 'no-cache')
  })
}

const faults = ['', 'api fallback', 'cached 404', 'asset fallback', 'cached index']
for (const fault of [...faults, ...Object.keys(webFaults), ...Object.keys(apiFaults)]) {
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

async function against(fault, options) {
  const server = fakeSite(fault).listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await smokeContainer(`http://127.0.0.1:${server.address().port}`, options)
  } finally {
    server.close()
  }
}

test('serviço em HTTPS precisa enviar HSTS', async () => {
  await against('hsts', { secure: true })
  await assert.rejects(against('', { secure: true }), /Strict-Transport-Security/)
})

test('a CA do banco precisa estar na imagem, igual à do repositório', () => {
  const expected = readFileSync(new URL('../api/certs/supabase-ca.crt', import.meta.url), 'utf8')
  // `docker cp` falso: grava o conteúdo no destino, ou falha como para um arquivo ausente.
  const copy = content => args => {
    assert.deepEqual(args.slice(0, 2), ['cp', 'abc:/app/certs/supabase-ca.crt'])
    if (content === undefined) throw new Error('docker cp falhou')
    writeFileSync(args[2], content)
  }
  checkCaCertificate('abc', copy(expected.replaceAll('\n', '\r\n')))
  assert.throws(() => checkCaCertificate('abc', copy(undefined)), /docker cp/)
  assert.throws(() => checkCaCertificate('abc', copy('outro')), /CA/)
})
