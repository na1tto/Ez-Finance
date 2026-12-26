import assert from 'node:assert/strict'
import { createHash, createHmac, pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import {
  isLocalDockerEndpoint,
  saveBrowserFailure,
  spawnLocalBrowserProcess,
  startBrowserTrace,
  stopLocalBrowserProcess,
} from '../../../scripts/browser-local.mjs'
import { browseBudgetJourney } from '../e2e/journey-budget.mjs'
import { browseCoreJourney, checkDiagnostics } from '../e2e/journey-core.mjs'
import { browseEditDeleteJourney } from '../e2e/journey-edit-delete.mjs'
import { browseImportJourney } from '../e2e/journey-import.mjs'

const base = process.env.EZ_LOCAL_AUTH_URL
const dbHost = process.env.EZ_LOCAL_DB_HOST
assert(
  /^http:\/\/127\.0\.0\.1:\d+$/.test(base ?? '') && /^127\.0\.0\.1:\d+$/.test(dbHost ?? ''),
  'Endpoints locais ausentes; execute via PowerShell.',
)
const smokeOnly = process.env.EZ_WEB_TEST_SMOKE === '1'
// EZ_E2E_JOURNEY seleciona as jornadas: all (padrão), core, edit-delete, import ou budget (separadas por vírgula).
// As três últimas só rodam com EZ_WEB_TEST_STAGE2=1 (como em `all`). A jornada `import` assume uma
// conta logada: sem `core`/`edit-delete` antes, ela própria entra com a conta A. A `budget` entra com a B.
const journeyNames = ['core', 'edit-delete', 'import', 'budget']
const requested = (process.env.EZ_E2E_JOURNEY ?? 'all')
  .split(',')
  .map(name => name.trim())
  .filter(Boolean)
assert(
  requested.length > 0 && requested.every(name => name === 'all' || journeyNames.includes(name)),
  `EZ_E2E_JOURNEY inválido; use all ou: ${journeyNames.join(', ')}.`,
)
const journeys = new Set(requested.includes('all') ? journeyNames : requested)
const ports = (process.env.EZ_WEB_TEST_PORTS ?? (smokeOnly ? '5173,5174,5175,8084,8082' : '5173,5174,5175,8080,8082'))
  .split(',')
  .map(Number)
assert(
  ports.length === 5 &&
    new Set(ports).size === 5 &&
    ports.every(port => Number.isInteger(port) && port >= 1024 && port <= 65535),
  'Configure cinco portas locais distintas.',
)
const [webPort, degradedWebPort, brokenWebPort, apiPort, degradedApiPort] = ports
const origin = port => `http://127.0.0.1:${port}`
const publicKey = process.env.EZ_WEB_TEST_PUBLIC
const admin = process.env.EZ_WEB_TEST_ADMIN
// Never inherit the fixture admin key in the browser, Vite, Go or Docker.
delete process.env.EZ_WEB_TEST_ADMIN
assert(publicKey && admin, 'Execute via run-browser-suite.ps1 com o Supabase local.')
const screenshots = process.env.EZ_WEB_TEST_SCREENSHOTS
const scratch = process.env.EZ_WEB_TEST_TMP
assert(scratch, 'Diretório temporário não configurado.')
// PowerShell's shared guard verified the endpoint, clone ID and port bindings.
const endpoint = process.env.EZ_LOCAL_DOCKER_ENDPOINT
const db = process.env.EZ_LOCAL_DB_CONTAINER
assert(isLocalDockerEndpoint(endpoint), 'Execute via run-browser-suite.ps1 com o Docker local.')
assert(/^[0-9a-f]{64}$/.test(db ?? ''), 'ID imutável do banco local ausente.')
const docker = ['--host', endpoint]
const sql = input =>
  execFileSync(
    'docker',
    [
      ...docker,
      'exec',
      '-i',
      db,
      'psql',
      '-X',
      '-qAt',
      '-w',
      '-v',
      'ON_ERROR_STOP=1',
      '-h',
      '/var/run/postgresql',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
    ],
    { input, encoding: 'utf8' },
  ).trim()
const run = randomBytes(8).toString('hex')
const role = `ez_web_${run}`
const users = []
const jobs = []
const processLogs = []
let roleCreated = false
let browser

const MAX_LOG_BYTES = 16 * 1024

function createLogBuffer(maxBytes = MAX_LOG_BYTES) {
  const chunks = []
  let size = 0
  return {
    append(chunk) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      if (!buffer.length) return
      chunks.push(buffer)
      size += buffer.length
      while (size > maxBytes && chunks.length > 0) {
        const overflow = size - maxBytes
        if (chunks[0].length <= overflow) {
          size -= chunks[0].length
          chunks.shift()
        } else {
          chunks[0] = chunks[0].subarray(overflow)
          size -= overflow
        }
      }
    },
    read() {
      return size ? Buffer.concat(chunks).toString('utf8').trimEnd() : ''
    },
  }
}

function dumpProcessLogs(entries = processLogs) {
  for (const entry of entries) {
    if (entry.dumped) continue
    const stdout = entry.stdout.read()
    const stderr = entry.stderr.read()
    if (!stdout && !stderr) continue
    entry.dumped = true
    console.error(`\n--- Últimos logs: ${entry.label} ---`)
    if (stdout) console.error(`[stdout]\n${stdout}`)
    if (stderr) console.error(`[stderr]\n${stderr}`)
  }
}

function scram(password) {
  const salt = randomBytes(16)
  const key = pbkdf2Sync(password, salt, 4096, 32, 'sha256')
  const hmac = name => createHmac('sha256', key).update(name).digest()
  const stored = createHash('sha256').update(hmac('Client Key')).digest('base64')
  return `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${hmac('Server Key').toString('base64')}`
}

async function auth(method, path, body) {
  return fetch(`${base}/auth/v1/admin/users${path}`, {
    method,
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { apikey: admin, Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
  })
}

async function start(command, args, env, url, cwd = process.cwd()) {
  const child = spawnLocalBrowserProcess(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const entry = { label: `${command} (${url})`, stdout: createLogBuffer(), stderr: createLogBuffer(), dumped: false }
  child.stdout?.on('data', chunk => entry.stdout.append(chunk))
  child.stderr?.on('data', chunk => entry.stderr.append(chunk))
  jobs.push(child)
  processLogs.push(entry)
  let error
  child.on('error', value => {
    error = value
  })
  for (let n = 0; n < 80; n++) {
    if (error || child.exitCode !== null || child.signalCode !== null) {
      dumpProcessLogs([entry])
      throw new Error(`Processo local não iniciou (${url}; status ${child.exitCode}).`)
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(500) }).catch(() => null)
    if (response) return
    await delay(250)
  }
  dumpProcessLogs([entry])
  throw new Error(`Processo local não respondeu em ${url}.`)
}

// O /v1/ready guarda o resultado por 2 s: espera a validade passar, mas exige o status novo dentro do prazo.
async function waitReady(api, expected, message) {
  const deadline = Date.now() + 8000
  let status
  do {
    status = (await fetch(`${api}/v1/ready`, { signal: AbortSignal.timeout(5000) })).status
    if (status === expected) return
    await delay(250)
  } while (Date.now() < deadline)
  assert.equal(status, expected, message)
}

async function cleanup() {
  let stopped
  try {
    await browser?.close()
  } finally {
    stopped = await Promise.allSettled(jobs.reverse().map(stopLocalBrowserProcess))
    if (roleCreated) {
      const verified = []
      for (const { id, email } of users) {
        const response = await auth('GET', `/${id}`)
        assert.equal(response.status, 200)
        const user = await response.json()
        assert(
          user.id === id && user.email === email && user.app_metadata?.web_fixture === run,
          'Fixture divergente; limpeza interrompida.',
        )
        verified.push(id)
      }
      if (verified.length) {
        const ids = verified.map(id => `'${id}'::uuid`).join(',')
        const guard = `user_id IN (${ids}) AND user_id IN (SELECT id FROM auth.users WHERE raw_app_meta_data->>'web_fixture' = '${run}')`
        sql(`DELETE FROM public.transactions WHERE ${guard};`)
        assert.equal(sql(`SELECT count(*) FROM public.transactions WHERE user_id IN (${ids});`), '0')
        for (const id of verified) {
          const response = await auth('DELETE', `/${id}`)
          assert(response.ok, `Não foi possível remover uma conta fictícia: HTTP ${response.status}.`)
          assert.equal((await auth('GET', `/${id}`)).status, 404)
        }
        // O login da API não apaga limites: eles saem em cascata com a conta.
        assert.equal(sql(`SELECT count(*) FROM public.budget_limits WHERE user_id IN (${ids});`), '0')
      }
      assert.equal(sql(`SELECT shobj_description(to_regrole('${role}'), 'pg_authid');`), run)
      assert.equal(sql(`DROP ROLE ${role}; SELECT count(*) FROM pg_roles WHERE rolname = '${role}';`), '0')
      console.log(`Limpeza: ${verified.length} contas (404), lançamentos, limites e papel efêmero ausentes.`)
    }
  }
  if (stopped.some(result => result.status === 'rejected')) throw new Error('Falha ao encerrar um processo local.')
}

for (const port of smokeOnly ? [apiPort] : ports) {
  const result = await fetch(origin(port), { signal: AbortSignal.timeout(700) }).catch(() => null)
  assert(!result, `A porta ${port} já está em uso. Não encerraremos processos existentes.`)
}
await mkdir(scratch, { recursive: true })
const temp = await mkdtemp(join(scratch, 'ez-stage1-'))
try {
  console.log(`Fixture web local: ${run}`)
  const exe = join(temp, process.platform === 'win32' ? 'api.exe' : 'api')
  execFileSync('go', ['build', '-o', exe, './cmd/api'], { cwd: resolve('../api'), stdio: 'inherit' })
  const password = randomBytes(24).toString('hex')
  sql(
    `BEGIN; CREATE ROLE ${role} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${scram(password)}'; GRANT authenticated TO ${role}; COMMENT ON ROLE ${role} IS '${run}'; COMMIT;`,
  )
  roleCreated = true
  for (const side of ['a', 'b']) {
    const email = `ez-web-${side}-${run}@example.com`
    const password = randomBytes(20).toString('hex') + '!Aa1'
    const response = await auth('POST', '', {
      email,
      password,
      email_confirm: true,
      app_metadata: { web_fixture: run },
    })
    assert(response.ok, `Criação de fixture Auth falhou: HTTP ${response.status}.`)
    const user = await response.json()
    assert(/^[0-9a-f-]{36}$/.test(user.id) && user.email === email && user.app_metadata?.web_fixture === run)
    users.push({ id: user.id, email, password })
  }
  const goEnv = { SUPABASE_URL: base, SUPABASE_PUBLIC_KEY: publicKey }
  const viteEnv = { VITE_SUPABASE_URL: base, VITE_SUPABASE_PUBLIC_KEY: publicKey }
  await start(
    exe,
    [],
    {
      ...goEnv,
      API_ADDR: `127.0.0.1:${apiPort}`,
      DATABASE_URL: `postgres://${role}:${password}@${dbHost}/postgres?sslmode=disable&connect_timeout=2`,
    },
    `${origin(apiPort)}/v1/health`,
    resolve('../api'),
  )
  if (smokeOnly) {
    const { smokeHttp } = await import('../../../scripts/smoke-http.mjs')
    await smokeHttp({ authBase: base, apiBase: origin(apiPort), publicKey, user: users[0] })
    console.log('OK: smoke HTTP real — login, lançamento persistido e resumo mensal exato.')
  }
  if (!smokeOnly) {
    if (process.env.EZ_WEB_TEST_STAGE2 === '1') {
      const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { apikey: publicKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: users[0].email, password: users[0].password }),
      })
      assert.equal(response.status, 200)
      const headers = {
        Authorization: `Bearer ${(await response.json()).access_token}`,
        'Content-Type': 'application/json',
      }
      const api = origin(apiPort)
      const monthly = async () => (await fetch(`${api}/v1/monthly?month=2026-01`, { headers })).status
      await waitReady(api, 200, 'Prontidão deve aceitar o login dedicado.')
      assert.equal(await monthly(), 200)
      sql(`ALTER ROLE ${role} INHERIT;`)
      try {
        assert.equal((await fetch(`${api}/v1/health`)).status, 200)
        assert.equal(await monthly(), 503, 'A leitura também recusa o papel inseguro.')
        for (const [path, extra] of [
          ['expenses', { categoryId: 'expense-food' }],
          ['incomes', { kind: 'income', categoryId: 'income-salary' }],
        ]) {
          const body = JSON.stringify({
            id: randomUUID(),
            description: 'Fixture do papel inválido',
            amountCents: 100,
            occurredOn: '2026-01-01',
            ...extra,
          })
          assert.equal((await fetch(`${api}/v1/${path}`, { method: 'POST', headers, body })).status, 503)
        }
        await waitReady(api, 503, 'Prontidão deve detectar um login recusado pela API.')
      } finally {
        sql(`ALTER ROLE ${role} NOINHERIT;`)
      }
      await waitReady(api, 200, 'Prontidão deve se recuperar com o login dedicado.')
      assert.equal(await monthly(), 200)
      console.log(
        'OK: papel incompatível retorna 503 na leitura, nas duas criações e no ready; leitura e prontidão recuperadas com login dedicado válido.',
      )
    }
    const vite = resolve('node_modules/vite/bin/vite.js')
    // Três servidores no mesmo projeto (API normal, degradada e quebrada) são intencionais;
    // desde o Vite 8 a CLI recusa um segundo processo de dev sem --bypass-lock.
    const startVite = (port, target) =>
      start(
        process.execPath,
        [vite, '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock'],
        { ...viteEnv, EZ_API_TARGET: origin(target) },
        origin(port),
      )
    await startVite(webPort, apiPort)
    await start(
      exe,
      [],
      {
        ...goEnv,
        API_ADDR: `127.0.0.1:${degradedApiPort}`,
        DATABASE_URL: 'postgres://fixture:invalid@127.0.0.1:1/postgres?sslmode=disable&connect_timeout=1',
      },
      `${origin(degradedApiPort)}/v1/health`,
      resolve('../api'),
    )
    await startVite(degradedWebPort, degradedApiPort)
    await startVite(brokenWebPort, 1)

    const extension = join(temp, 'zoom')
    await mkdir(extension)
    await writeFile(
      join(extension, 'manifest.json'),
      JSON.stringify({
        manifest_version: 3,
        name: 'Stage 1 zoom check',
        version: '1.0',
        permissions: ['tabs'],
        background: { service_worker: 'zoom.js' },
      }),
    )
    await writeFile(join(extension, 'zoom.js'), 'chrome.runtime.onInstalled.addListener(() => {});')
    browser = await chromium.launchPersistentContext(join(temp, 'profile'), {
      channel: 'chromium',
      viewport: { width: 1280, height: 900 },
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    })
    await startBrowserTrace(browser, screenshots)
    if (journeys.has('core')) {
      await browseCoreJourney(browser, users, screenshots, origin(webPort))
      await checkDiagnostics(browser, [webPort, degradedWebPort, brokenWebPort])
    }
    if (process.env.EZ_WEB_TEST_STAGE2 === '1') {
      if (journeys.has('edit-delete')) await browseEditDeleteJourney(browser, users, screenshots, origin(webPort))
      if (journeys.has('import')) {
        // Sem as jornadas anteriores a página está em branco: abre a origem para a jornada poder entrar sozinha.
        if (!journeys.has('core') && !journeys.has('edit-delete')) await browser.pages()[0].goto(origin(webPort))
        await browseImportJourney(browser, users)
      }
      if (journeys.has('budget')) await browseBudgetJourney(browser, users, screenshots, origin(webPort))
    }
  }
} catch (error) {
  dumpProcessLogs()
  await saveBrowserFailure(browser, screenshots, 'finance')
  throw error
} finally {
  try {
    await cleanup()
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
  }
}
