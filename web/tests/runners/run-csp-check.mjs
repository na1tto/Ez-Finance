// Jornadas de CSP. Sem argumento, constrói a web e a API, sobe a API numa porta livre e encerra tudo.
// Com uma URL, usa o servidor que já está no ar: node tests/runners/run-csp-check.mjs http://127.0.0.1:8080
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { spawnLocalBrowserProcess, stopLocalBrowserProcess } from '../../../scripts/browser-local.mjs'
import { browseCspJourney, browseFinanceCspJourney } from '../e2e/journey-csp.mjs'

const web = fileURLToPath(new URL('../../', import.meta.url))
const api = fileURLToPath(new URL('../../../api/', import.meta.url))
// Fictícios: as jornadas interceptam o Auth e /v1, e o banco aponta para uma porta fechada.
const authUrl = 'http://127.0.0.1:55321'
const publicKey = 'sb_publishable_csp_fixture'

async function browse(origin) {
  const browser = await chromium.launch()
  try {
    await browseCspJourney(browser, origin)
    console.log('OK CSP: acesso, cadastro e callback sem violações.')
    await browseFinanceCspJourney(browser, origin)
    console.log('OK CSP: Carteira, Análises, Planejamento, limite, editor e Toast sem violações.')
  } finally {
    await browser.close()
  }
}

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  server.close()
  await once(server, 'close')
  return port
}

async function waitHealthy(origin, child) {
  let failure
  child.once('error', error => (failure = error))
  for (let attempt = 0; attempt < 60; attempt++) {
    assert(!failure && child.exitCode === null && child.signalCode === null, 'A API encerrou antes de responder.')
    const response = await fetch(`${origin}/v1/health`, { signal: AbortSignal.timeout(500) }).catch(() => null)
    if (response?.ok) return
    await delay(250)
  }
  throw new Error('A API não respondeu em /v1/health.')
}

async function buildAndBrowse() {
  const temp = await mkdtemp(join(tmpdir(), 'ez-csp-'))
  let server
  try {
    const site = join(temp, 'web')
    const exe = join(temp, process.platform === 'win32' ? 'api.exe' : 'api')
    execFileSync(process.execPath, [join(web, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', site], {
      cwd: web,
      stdio: 'inherit',
      env: { ...process.env, VITE_SUPABASE_URL: authUrl, VITE_SUPABASE_PUBLIC_KEY: publicKey },
    })
    execFileSync('go', ['build', '-o', exe, './cmd/api'], { cwd: api, stdio: 'inherit' })
    const port = await freePort()
    server = spawnLocalBrowserProcess(exe, [], {
      cwd: temp,
      stdio: 'inherit',
      env: {
        ...process.env,
        API_ADDR: `127.0.0.1:${port}`,
        WEB_DIR: site,
        SUPABASE_URL: authUrl,
        SUPABASE_PUBLIC_KEY: publicKey,
        DATABASE_URL: 'postgres://fixture:invalid@127.0.0.1:1/postgres?sslmode=disable&connect_timeout=1',
      },
    })
    const origin = `http://127.0.0.1:${port}`
    await waitHealthy(origin, server)
    await browse(origin)
  } finally {
    try {
      if (server) await stopLocalBrowserProcess(server)
    } finally {
      await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
    }
  }
}

const target = process.argv[2]
if (target) await browse(new URL(target).origin)
else await buildAndBrowse()
