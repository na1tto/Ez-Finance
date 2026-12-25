import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { scanImage, scanner } from './scan-image.mjs'

function fake(failing) {
  const calls = []
  const run = args => {
    calls.push(args)
    return { status: args[0] === failing ? 1 : 0 }
  }
  return { calls, run }
}

test('varre o arquivo exportado da imagem com o scanner fixado por digest', () => {
  const { calls, run } = fake()
  scanImage('ez-finance:x', run)
  const [save, scan] = calls
  assert.equal(save[0], 'save')
  assert.equal(save.at(-1), 'ez-finance:x')
  assert.equal(scan[0], 'run')
  assert.match(scanner, /^anchore\/grype:v[\d.]+@sha256:[0-9a-f]{64}$/)
  assert(scan.includes(scanner))
  assert.deepEqual(scan.slice(scan.indexOf(scanner) + 1), ['docker-archive:/scan/image.tar', '--only-fixed', '--fail-on', 'high'])
  // O scanner não recebe o socket do Docker.
  assert(!scan.join(' ').includes('docker.sock'))
})

test('falha quando a exportação ou a varredura falham', () => {
  assert.throws(() => scanImage('x', fake('save').run), /exportar/)
  assert.throws(() => scanImage('x', fake('run').run), /HIGH ou CRITICAL/)
})

test('o gate do container roda a varredura', () => {
  const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  assert.match(read('Makefile'), /node scripts\/smoke-container\.mjs --scan/)
  assert.match(read('.github/workflows/check.yml'), /make ci-container/)
})
