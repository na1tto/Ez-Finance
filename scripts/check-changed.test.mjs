import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeFiles, parseArgs, parseDiffNames, parseStatusPorcelain, selectTargets } from './check-changed.mjs'

test('parseArgs aceita --dry-run e --base', () => {
  assert.deepEqual(parseArgs([]), { dryRun: false, base: '' })
  assert.deepEqual(parseArgs(['--dry-run']), { dryRun: true, base: '' })
  assert.deepEqual(parseArgs(['--base', 'origin/main', '--dry-run']), { dryRun: true, base: 'origin/main' })
  assert.throws(() => parseArgs(['--base']), /--base/)
  assert.throws(() => parseArgs(['--desconhecido']), /desconhecido/)
})

test('parseStatusPorcelain extrai modificados, untracked e renomeados sem perder o primeiro caractere', () => {
  const output = [
    ' M scripts/dev.ps1',
    '?? scripts/check-changed.mjs',
    'A  api/internal/finance/money.go',
    'R  web/src/old.ts -> web/src/new.ts',
    '?? scripts/check-changed.mjs',
  ].join('\r\n')
  assert.deepEqual(parseStatusPorcelain(output), [
    'scripts/dev.ps1',
    'scripts/check-changed.mjs',
    'api/internal/finance/money.go',
    'web/src/old.ts',
    'web/src/new.ts',
  ])
})

test('parseDiffNames normaliza separadores e remove vazios e duplicados', () => {
  const output = 'api\\internal\\db\\pool.go\r\n\r\napi/internal/db/pool.go\nREADME.md\n'
  assert.deepEqual(parseDiffNames(output), ['api/internal/db/pool.go', 'README.md'])
})

test('mergeFiles deduplica listas preservando a ordem', () => {
  assert.deepEqual(mergeFiles(['a', 'b'], ['b', 'c', '']), ['a', 'b', 'c'])
})

test('selectTargets mapeia classificação do CI para alvos locais', () => {
  assert.deepEqual(selectTargets([]), [])
  assert.deepEqual(selectTargets(['README.md', 'docs/contexto/CI.md']), [])
  assert.deepEqual(selectTargets(['api/internal/finance/money.go']), ['ci-go'])
  assert.deepEqual(selectTargets(['web/src/App.tsx']), ['ci-web'])
  assert.deepEqual(selectTargets(['contracts/openapi.yaml']), ['ci-go', 'ci-web', 'ci-repo'])
  assert.deepEqual(selectTargets(['scripts/dev.ps1']), ['ci-repo'])
  assert.deepEqual(selectTargets(['scripts/check-go-coverage.ps1']), ['ci-go', 'ci-repo'])
  assert.deepEqual(selectTargets(['Makefile']), ['ci-go', 'ci-web', 'ci-repo'])
})
