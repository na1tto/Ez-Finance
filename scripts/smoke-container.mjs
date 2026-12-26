// Smoke da imagem de deploy: sobe o container sem banco nem Auth reais e confere o contrato
// de roteamento da origem única (SPA + /v1), os cabeçalhos de cache e o usuário não root.
// Uso: node scripts/smoke-container.mjs [--image <ref>]  (sem --image, constrói do Dockerfile)
//      node scripts/smoke-container.mjs --url <https://serviço>  (serviço publicado, com banco: ready = 200)
// Com --scan, a imagem aprovada no smoke ainda passa pela varredura de scripts/scan-image.mjs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { scanImage } from './scan-image.mjs'

const html = res => (res.headers.get('content-type') ?? '').startsWith('text/html')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const caPath = '/app/certs/supabase-ca.crt'

// Valor exato de cada diretiva exigida; as demais (connect-src, style-src…) são livres.
const spaPolicy = { 'default-src': "'self'", 'script-src': "'self'", 'object-src': "'none'", 'frame-ancestors': "'none'" }
const apiPolicy = { 'default-src': "'none'", 'frame-ancestors': "'none'" }

function securityHeaders(res, path, policy, { secure }) {
  const directives = new Map()
  for (const part of (res.headers.get('content-security-policy') ?? '').split(';')) {
    const [name, ...values] = part.trim().split(/\s+/)
    // Como no navegador: diretiva repetida vale a primeira.
    if (name && !directives.has(name.toLowerCase())) directives.set(name.toLowerCase(), values.join(' '))
  }
  for (const [name, value] of Object.entries(policy)) {
    assert.equal(directives.get(name), value, `${path}: Content-Security-Policy precisa de ${name} ${value}.`)
  }
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff', `${path}: falta X-Content-Type-Options.`)
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer', `${path}: falta Referrer-Policy.`)
  if (policy === spaPolicy) assert.equal(res.headers.get('x-frame-options'), 'DENY', `${path}: falta X-Frame-Options.`)
  if (secure) {
    const hsts = res.headers.get('strict-transport-security') ?? ''
    assert.match(hsts, /max-age=[1-9]/i, `${path}: falta Strict-Transport-Security.`)
  }
}

// Asserções sobre um servidor já no ar; exportada para os testes com servidor falso.
export async function smokeContainer(base, { ready: readyStatus = 503, secure = base.startsWith('https://') } = {}) {
  const get = (path, init = {}) => fetch(base + path, { redirect: 'error', signal: AbortSignal.timeout(5000), ...init })

  const health = await get('/v1/health')
  assert.equal(health.status, 200, '/v1/health deve responder 200.')
  assert.deepEqual(await health.json(), { status: 'ok' })
  assert.equal(health.headers.get('cache-control'), 'no-store', '/v1/health não pode ser cacheado.')
  securityHeaders(health, '/v1/health', apiPolicy, { secure })

  const ready = await get('/v1/ready')
  assert.equal(ready.status, readyStatus, `/v1/ready deve responder ${readyStatus}.`)
  assert.equal(ready.headers.get('cache-control'), 'no-store')
  securityHeaders(ready, '/v1/ready', apiPolicy, { secure })

  const session = await get('/v1/monthly?month=2026-01')
  assert.equal(session.status, 401, 'Sem sessão, a API deve responder 401.')
  assert.equal(session.headers.get('www-authenticate'), 'Bearer')
  securityHeaders(session, '/v1/monthly', apiPolicy, { secure })

  for (const path of ['/v1', '/v1/nao-existe', '/v1/diagnostico']) {
    const res = await get(path)
    assert.equal(res.status, 404, `${path} deve ser 404 da API.`)
    assert(!html(res), `${path} não pode cair no fallback da SPA.`)
    assert.equal(res.headers.get('cache-control'), 'no-store', `${path} não pode ser cacheado.`)
    securityHeaders(res, path, apiPolicy, { secure })
  }

  const index = await get('/')
  assert.equal(index.status, 200)
  assert(html(index), 'A raiz deve servir o index.html.')
  assert.equal(index.headers.get('cache-control'), 'no-cache', 'O index.html deve ser revalidado.')
  securityHeaders(index, '/', spaPolicy, { secure })
  const document = await index.text()
  assert.match(document, /<div id="root"><\/div>/)
  const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(document)?.[1]
  assert(script, 'O index.html deve referenciar um bundle em /assets/.')

  for (const path of ['/diagnostico', '/auth/callback?token_hash=x&type=signup', '/?area=planejamento']) {
    const res = await get(path)
    assert.equal(res.status, 200, `${path} deve abrir a SPA.`)
    securityHeaders(res, path, spaPolicy, { secure })
    assert.equal(await res.text(), document, `${path} deve servir o mesmo index.html.`)
  }

  const asset = await get(script)
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('content-type') ?? '', /javascript/)
  assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable')

  for (const path of ['/assets/nao-existe.js', '/favicon.ico']) {
    const res = await get(path)
    assert.equal(res.status, 404, `${path} ausente deve ser 404.`)
    assert(!html(res), `${path} ausente não pode virar index.html.`)
  }

  assert.equal((await get('/', { method: 'POST' })).status, 405, 'A SPA só aceita GET e HEAD.')
}

function docker(args, { check = true } = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8' })
  if (check && result.status !== 0) throw new Error(`docker ${args[0]} falhou:\n${result.stderr}`)
  return result
}

// A imagem não tem shell: o arquivo é copiado para fora e comparado com o do repositório.
export function checkCaCertificate(container, run = docker) {
  const dir = mkdtempSync(join(tmpdir(), 'ez-ca-'))
  try {
    const copy = join(dir, 'ca.crt')
    run(['cp', `${container}:${caPath}`, copy])
    const text = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
    assert.equal(text(copy), text(join(root, 'api/certs/supabase-ca.crt')), `A CA em ${caPath} difere da do repositório.`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function waitHealthy(base) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      if ((await fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(1000) })).ok) return
    } catch {
      // O processo ainda está subindo.
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('O container não respondeu /v1/health em 10 s.')
}

async function main() {
  const urlArg = process.argv.indexOf('--url')
  if (urlArg >= 0) {
    const base = process.argv[urlArg + 1]
    if (!base?.startsWith('https://')) throw new Error('Informe a URL HTTPS do serviço depois de --url.')
    await smokeContainer(base.replace(/\/+$/, ''), { ready: 200 })
    console.log(`OK smoke do serviço: ${base}`)
    return
  }
  const host = process.env.DOCKER_HOST ?? ''
  if (host && !/^(unix|npipe):\/\//.test(host)) throw new Error('Recusado: DOCKER_HOST aponta para um daemon remoto.')
  const imageArg = process.argv.indexOf('--image')
  const built = imageArg < 0
  const image = built ? `ez-finance:smoke-${randomBytes(4).toString('hex')}` : process.argv[imageArg + 1]
  if (!image) throw new Error('Informe a imagem depois de --image.')
  if (built) {
    const build = spawnSync('docker', ['build', '--tag', image, root], { stdio: 'inherit' })
    if (build.status !== 0) throw new Error('docker build falhou.')
  }
  let container = ''
  try {
    const user = docker(['image', 'inspect', '--format', '{{.Config.User}}', image]).stdout.trim()
    assert(user && !/^(root|0)(:|$)/.test(user), `A imagem deve rodar sem root (USER=${user || 'vazio'}).`)
    const shell = docker(['run', '--rm', '--entrypoint', '/bin/sh', image, '-c', 'true'], { check: false })
    assert.notEqual(shell.status, 0, 'A imagem de runtime não deve conter shell.')

    container = docker([
      'run', '--detach', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
      '--publish', '127.0.0.1::8080',
      // Mesma forma exigida em produção: a API só sobe se conseguir ler a CA como 65532.
      '--env', `DATABASE_URL=postgres://smoke@127.0.0.1:1/postgres?sslmode=verify-full&sslrootcert=${caPath}&connect_timeout=1`,
      '--env', 'SUPABASE_URL=http://127.0.0.1:9',
      '--env', 'SUPABASE_PUBLIC_KEY=sb_publishable_smoke',
      image,
    ]).stdout.trim()
    checkCaCertificate(container)
    const port = docker(['port', container, '8080/tcp']).stdout.trim().split('\n')[0]
    const base = `http://${port}`
    await waitHealthy(base)
    await smokeContainer(base)
    console.log(`OK smoke do container: ${image}`)
    if (process.argv.includes('--scan')) scanImage(image)
  } catch (error) {
    if (container) process.stderr.write(docker(['logs', container], { check: false }).stdout)
    throw error
  } finally {
    if (container) docker(['rm', '--force', container], { check: false })
    if (built) docker(['image', 'rm', image], { check: false })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message)
    process.exit(1)
  })
}
