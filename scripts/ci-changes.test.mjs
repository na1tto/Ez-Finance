import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classify, everything, jobs } from './ci-changes.mjs'

const only = (...on) => Object.fromEntries(jobs.map(job => [job, on.includes(job)]))

test('diff vazio não liga nada', () => {
  assert.deepEqual(classify([]), only())
})

test('documentação não dispara jobs nem deploy', () => {
  assert.deepEqual(
    classify([
      'README.md',
      'AGENTS.md',
      'docs/contexto/CI.md',
      'docs/historico/x.png',
      'supabase/README.md',
      'assets/readme/hero.png',
      '.claude/settings.json',
      '.github/pull_request_template.md',
      '.github/CODEOWNERS',
    ]),
    only(),
  )
})

test('Markdown dentro de web/ passa pelo Prettier', () => {
  assert.deepEqual(classify(['web/README.md']), only('web'))
})

test('arquivo desconhecido liga tudo', () => {
  assert.deepEqual(classify(['.gitignore']), everything())
  assert.deepEqual(classify(['novo/arquivo.txt']), everything())
})

test('o gate e o classificador ligam tudo', () => {
  for (const file of ['Makefile', '.gitattributes', '.github/workflows/check.yml', 'scripts/ci-changes.mjs']) {
    assert.deepEqual(classify([file]), everything(), file)
  }
})

test('código Go de produção vai para a imagem', () => {
  assert.deepEqual(
    classify(['api/internal/finance/money.go']),
    only('go', 'windows', 'security', 'container', 'deploy'),
  )
})

test('a CSP e o servidor da web também acionam as jornadas de navegador', () => {
  for (const file of ['api/internal/server/web_security.go', 'api/internal/server/web.go']) {
    assert.deepEqual(classify([file]), only('go', 'web', 'windows', 'security', 'container', 'deploy'), file)
  }
  assert.deepEqual(classify(['api/internal/server/web_security_test.go']), only('go', 'windows'))
})

test('testes Go não reconstroem nem publicam a imagem', () => {
  assert.deepEqual(classify(['api/internal/finance/money_test.go']), only('go', 'windows'))
  assert.deepEqual(classify(['api/internal/integration/rls.go']), only('go', 'windows'))
})

test('módulos Go', () => {
  assert.deepEqual(classify(['api/go.sum']), only('go', 'security', 'container', 'deploy'))
  assert.deepEqual(classify(['api/tools.mod']), only('go', 'security'))
  assert.deepEqual(classify(['api/.golangci.yml']), only('go'))
})

test('web: produção, testes e configuração', () => {
  assert.deepEqual(classify(['web/src/App.tsx']), only('web', 'container', 'deploy'))
  assert.deepEqual(classify(['web/src/finance/model/money.test.ts']), only('web'))
  assert.deepEqual(classify(['web/tests/unit/x.test.ts']), only('web'))
  assert.deepEqual(classify(['web/tests/e2e/journey.mjs']), only('web', 'repo'))
  assert.deepEqual(classify(['web/eslint.config.js']), only('web'))
  assert.deepEqual(classify(['web/package-lock.json']), only('web', 'security', 'container', 'deploy'))
})

test('scripts', () => {
  assert.deepEqual(classify(['scripts/local.ps1']), only('repo', 'windows'))
  assert.deepEqual(classify(['scripts/smoke-container.mjs']), only('repo', 'windows', 'container', 'deploy'))
  assert.deepEqual(classify(['scripts/smoke-container.test.mjs']), only('repo', 'windows'))
  assert.deepEqual(classify(['scripts/check-go-coverage.ps1']), only('go', 'repo', 'windows'))
})

test('hooks do Claude passam pela verificação do repositório', () => {
  assert.deepEqual(classify(['.claude/hooks/stop-gate.mjs']), only('repo'))
  assert.deepEqual(classify(['.claude/hooks/format-edited.mjs']), only('repo'))
})

test('banco, contrato, imagem e workflows', () => {
  assert.deepEqual(classify(['supabase/migrations/2026_x.sql']), only('repo', 'deploy', 'migrations'))
  assert.deepEqual(classify(['supabase/tests/x.sql']), only('repo'))
  assert.deepEqual(classify(['contracts/openapi.yaml']), only('go', 'web', 'repo'))
  assert.deepEqual(classify(['package-lock.json']), only('repo', 'deploy'))
  assert.deepEqual(classify(['Dockerfile']), only('container', 'deploy'))
  assert.deepEqual(classify(['.github/workflows/deploy-environment.yml']), only('repo', 'deploy'))
  assert.deepEqual(classify(['.github/workflows/deploy-staging.yml']), only('repo', 'deploy'))
  assert.deepEqual(classify(['.github/workflows/deploy-production.yml']), only('repo'))
  assert.deepEqual(classify(['.github/workflows/codeql.yml']), only('repo'))
  assert.deepEqual(classify(['.github/dependabot.yml']), only('repo'))
})

test('só migrations ligam migrations', () => {
  assert.deepEqual(classify(['supabase/migrations/2026_x.sql', 'api/internal/finance/money.go']).migrations, true)
  for (const file of [
    'api/internal/finance/money.go',
    'web/src/App.tsx',
    'Dockerfile',
    'package.json',
    'package-lock.json',
    'supabase/SHA256SUMS',
    'supabase/tests/x.sql',
    'scripts/smoke-container.mjs',
    '.github/workflows/deploy-staging.yml',
    '.github/workflows/deploy-environment.yml',
    '.github/workflows/deploy-production.yml',
  ]) {
    assert.equal(classify([file]).migrations, false, file)
  }
})

test('o que liga tudo também liga migrations', () => {
  assert.equal(everything().migrations, true)
  for (const file of ['Makefile', '.github/workflows/check.yml', 'scripts/ci-changes.mjs', 'novo/arquivo.txt']) {
    assert.equal(classify([file]).migrations, true, file)
  }
})

test('o resultado é a união dos arquivos', () => {
  assert.deepEqual(classify(['docs/x.md', 'contracts/openapi.yaml', 'web/tests/unit/a.test.ts']), only('go', 'repo', 'web'))
})

test('arquivo não Go embutível em api/cmd ou api/internal vai para a imagem', () => {
  for (const file of ['api/internal/db/query.sql', 'api/cmd/api/banner.txt', 'api/internal/httpapi/modelo.md']) {
    assert.deepEqual(classify([file]), only('go', 'container', 'deploy'), file)
  }
  assert.deepEqual(classify(['api/internal/integration/dados.json']), only('go', 'windows'))
})

test('a CA do banco e a varredura da imagem reconstroem o container', () => {
  assert.deepEqual(classify(['api/certs/supabase-ca.crt']), only('container', 'deploy'))
  assert.deepEqual(classify(['scripts/scan-image.mjs']), only('repo', 'windows', 'container'))
})
