import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { maskCommands, pushArguments, splitCredential } from './push-migrations.mjs'

const password = `p@s:w/o%r?d#&=é $x"'`
const query = 'sslmode=verify-full&sslrootcert=api/certs/supabase-ca.crt'
const secret = `postgres://postgres.ref:${encodeURIComponent(password)}@pooler.example.test:5432/postgres?${query}`

test('separa a senha codificada e preserva o resto da URL', () => {
  const { url, password: decoded, encoded } = splitCredential(secret)
  assert.equal(decoded, password)
  assert.equal(decodeURIComponent(encoded), password)
  assert.equal(url, `postgres://postgres.ref@pooler.example.test:5432/postgres?${query}`)
})

test('os argumentos do CLI não têm a senha em nenhuma forma', () => {
  const { url, encoded } = splitCredential(secret)
  for (const mode of ['--dry-run', '--yes']) {
    const args = pushArguments(url, mode)
    assert.deepEqual(args, ['db', 'push', '--db-url', url, mode])
    for (const form of [password, encoded, encodeURIComponent(password)]) assert(!args.join(' ').includes(form))
  }
  assert.throws(() => pushArguments(url, undefined), /Uso:/)
})

test('mascara a senha crua e a codificada, com o % escapado do comando do Actions', () => {
  assert.equal(maskCommands(['a%b', 'a%25b', 'a%b']), '::add-mask::a%25b\n::add-mask::a%2525b\n')
})

test('recusa credencial fora do formato sem repetir o valor', () => {
  for (const value of [
    undefined,
    '',
    'segredo-solto',
    'postgres://u@host.test/postgres',
    'postgres://u:segredo/solto@host.test/postgres',
    'postgres://u:12/segredo@host.test/postgres',
    'postgres://u:segredo#solto@host.test/postgres',
    'postgres://u:segredo%zz@host.test/postgres',
    'postgres://u:segredo%0A@host.test/postgres',
    'postgres://u:segredo@host.test/postgres?password=segredo',
    'https://u:segredo@host.test/postgres',
  ]) {
    assert.throws(
      () => splitCredential(value),
      error => /MIGRATIONS_DATABASE_URL/.test(error.message) && !/segredo/.test(error.message),
      String(value),
    )
  }
})

test('exige um sslmode=verify-full e um sslrootcert, sem repetir a URL', () => {
  const ca = 'sslrootcert=ca.crt'
  const base = 'postgres://u:segredo@host.test/postgres'
  const message = /exatamente um sslmode=verify-full e um sslrootcert/
  for (const bad of [
    '',
    `?${ca}`,
    `?sslmode=require&${ca}`,
    `?sslmode=VERIFY-FULL&${ca}`,
    `?sslmode=verify-full&sslmode=verify-full&${ca}`,
    `?sslmode=verify-full&sslmode=disable&${ca}`,
    `?sslmode=verify-full&SSLMODE=disable&${ca}`,
    '?sslmode=verify-full',
    '?sslmode=verify-full&sslrootcert=',
    '?sslmode=verify-full&sslrootcert=%20',
    `?sslmode=verify-full&${ca}&sslrootcert=outra.crt`,
  ]) {
    assert.throws(
      () => splitCredential(base + bad),
      error => message.test(error.message) && !/segredo|host\.test/.test(error.message),
      bad,
    )
  }
  assert.equal(splitCredential(`${base}?a=1&sslmode=verify-full&${ca}`).password, 'segredo')

  const script = fileURLToPath(new URL('./push-migrations.mjs', import.meta.url))
  const env = { ...process.env, GITHUB_ACTIONS: 'true', MIGRATIONS_DATABASE_URL: `${base}?sslmode=require&${ca}` }
  const result = spawnSync(process.execPath, [script, '--dry-run'], { encoding: 'utf8', env })
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '', 'O script não pode passar da conferência')
  assert.match(result.stderr, message)
  assert.doesNotMatch(result.stderr, /segredo|host\.test/)
})

test('sem credencial válida o script falha antes de chamar o CLI', () => {
  const script = fileURLToPath(new URL('./push-migrations.mjs', import.meta.url))
  const env = { ...process.env, MIGRATIONS_DATABASE_URL: 'postgres://u:segredo%zz@127.0.0.1:1/postgres' }
  const result = spawnSync(process.execPath, [script, '--dry-run'], { encoding: 'utf8', env })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /percent-encoding/)
  assert.doesNotMatch(result.stdout + result.stderr, /segredo/)
})
