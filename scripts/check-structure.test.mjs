import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkBudget,
  checkFolders,
  checkLegacyValues,
  checkLinks,
  checkNames,
  checkSqlManifest,
  instructionBudget,
} from './check-structure.mjs'

test('pastas: recusa camada nova e aceita as existentes', () => {
  assert.deepEqual(
    checkFolders([
      'api/cmd/api/main.go',
      'api/internal/finance/month.go',
      'web/src/routes.ts',
      'web/src/finance/api.ts',
      'web/src/finance/summary/Ledger.tsx',
    ]),
    [],
  )
  const refused = ['api/internal/service/x.go', 'api/pkg/x.go', 'web/src/utils/csv.ts', 'web/src/finance/export/x.ts', 'web/src/helpers.ts']
  assert.equal(checkFolders(refused).length, refused.length)
})

test('nomes: componente em PascalCase e módulo em camelCase', () => {
  assert.deepEqual(checkNames(['web/src/main.tsx', 'web/src/ui/Icon.tsx', 'web/src/finance/useMonthly.ts', 'web/src/vite-env.d.ts']), [])
  assert.equal(checkNames(['web/src/ui/icon-button.tsx', 'web/src/finance/model/CsvExport.ts']).length, 2)
})

test('manifesto SQL: migration sem hash falha', () => {
  const manifest = `${'a'.repeat(64)}  migrations/1_a.sql\n`
  assert.deepEqual(checkSqlManifest(['supabase/migrations/1_a.sql', 'supabase/config.toml'], manifest), [])
  assert.equal(checkSqlManifest(['supabase/migrations/2_b.sql'], manifest).length, 1)
})

test('valores legados: renomear falha', () => {
  assert.ok(checkLegacyValues(() => 'ez_api_probe').length > 0)
})

test('links: arquivo ausente falha; URL, âncora e bloco de código não contam', () => {
  const exists = file => file === 'docs/a.md'
  assert.deepEqual(checkLinks('README.md', '[a](docs/a.md#x) [b](https://x.test/y) [c](#z)\n```\n[d](nada.md)\n```', exists), [])
  assert.equal(checkLinks('docs/a.md', '[b](../README.md)', exists).length, 1)
  assert.equal(checkLinks('web/src/x.ts', '// ver docs/contexto/B.md', exists).length, 1)
})

test('AGENTS.md: passa no limite e falha um byte acima', () => {
  assert.deepEqual(checkBudget('a'.repeat(instructionBudget)), [])
  assert.equal(checkBudget('a'.repeat(instructionBudget + 1)).length, 1)
})
