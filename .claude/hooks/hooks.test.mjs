// Testes dos hooks: `node --test .claude/hooks/hooks.test.mjs`
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { formatFailure, run } from './shared.mjs'
import { classifyChangedFiles, computeFingerprint, WEB_STEPS } from './stop-gate.mjs'

const dir = path.dirname(fileURLToPath(import.meta.url))

test('run separa stdout e stderr e mantém output', () => {
  const result = run(process.execPath, ['-e', "process.stdout.write('saida');process.stderr.write('erro');process.exit(3)"], dir)
  assert.equal(result.status, 3)
  assert.equal(result.stdout, 'saida')
  assert.equal(result.stderr, 'erro')
  assert.equal(result.output, 'saidaerro')
})

test('formatFailure prioriza linhas de erro em saída longa', () => {
  const noise = Array.from({ length: 200 }, (_, i) => `cobertura ${i}`)
  const text = [...noise.slice(0, 100), 'FAIL src/a.test.ts', 'Error: quebrou', ...noise.slice(100)].join('\n')
  const out = formatFailure(text, 20)
  assert.match(out, /FAIL src\/a\.test\.ts/)
  assert.match(out, /Error: quebrou/)
  assert.ok(out.split('\n').length <= 21)
})

test('computeFingerprint muda quando o conteúdo de um arquivo não rastreado muda', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'hooks-fp-'))
  try {
    const status = '?? web/novo.ts\n'
    const file = path.join(root, 'web')
    mkdirSync(file)
    writeFileSync(path.join(file, 'novo.ts'), 'um')
    const before = computeFingerprint(root, status, '')
    assert.equal(computeFingerprint(root, status, ''), before)
    writeFileSync(path.join(file, 'novo.ts'), 'dois')
    assert.notEqual(computeFingerprint(root, status, ''), before)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('classifyChangedFiles', () => {
  assert.deepEqual(classifyChangedFiles(['api/internal/x.go']), { web: false, go: ['api/internal/x.go'], repo: false })
  assert.equal(classifyChangedFiles(['web/src/App.tsx']).web, true)
  for (const file of ['contracts/openapi.yaml', 'scripts/dev.ps1', 'supabase/config.toml', '.claude/hooks/shared.mjs']) {
    assert.equal(classifyChangedFiles([file]).repo, true, file)
  }
  assert.deepEqual(classifyChangedFiles(['Makefile']), { web: false, go: [], repo: false })
})

function guard(file) {
  const input = JSON.stringify({ tool_input: { file_path: file } })
  return spawnSync(process.execPath, [path.join(dir, 'pre-tool-guard.mjs')], {
    input,
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: process.cwd() },
  })
}

test('os passos da web são scripts do package.json, que rodam dentro de web/', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../../web/package.json', import.meta.url), 'utf8'))
  for (const [command, args] of WEB_STEPS) {
    const [prefix, folder, ...rest] = args
    assert.deepEqual([command, prefix, folder], ['npm', '--prefix', 'web'])
    const name = rest[0] === 'run' ? rest[1] : rest[0]
    assert.ok(name in scripts, `npm ${args.join(' ')} não é um script de web/package.json`)
  }
})

test('pre-tool-guard bloqueia supabase/migrations e supabase/tests', () => {
  for (const file of ['supabase/migrations/001_x.sql', path.join(process.cwd(), 'supabase', 'tests', 'a.sql')]) {
    const result = guard(file)
    assert.equal(result.status, 2, file)
    assert.match(result.stderr, /Bloqueado/)
  }
})

test('pre-tool-guard permite outros arquivos', () => {
  for (const file of ['web/src/App.tsx', 'supabase/config.toml', 'docs/supabase/migrations/x.md']) {
    assert.equal(guard(file).status, 0, file)
  }
})

test('pre-tool-guard não diferencia maiúsculas', () => {
  for (const file of ['Supabase/Migrations/001_x.sql', 'SUPABASE/TESTS/a.sql', 'supabase/Migrations']) {
    assert.equal(guard(file).status, 2, file)
  }
})

test('o PreToolUse cobre Edit, Write e MultiEdit', () => {
  const settings = JSON.parse(readFileSync(new URL('../settings.json', import.meta.url), 'utf8'))
  const [entry] = settings.hooks.PreToolUse
  assert.deepEqual(entry.matcher.split('|').sort(), ['Edit', 'MultiEdit', 'Write'])
  assert.match(entry.hooks[0].command, /pre-tool-guard\.mjs/)
})
