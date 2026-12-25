// Regras do repositório que nenhum linter de linguagem enxerga: pastas, nomes, manifesto SQL, valores legados,
// links de documentação e o tamanho das instruções dos agentes. Sem dependências; roda no Stop, no
// `make check` e em todo PR (job `structure`), inclusive nos que só mudam documentação.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Pasta nova é decisão de arquitetura: inclua aqui no mesmo PR, com a justificativa.
const goPackages = ['auth', 'db', 'env', 'finance', 'httpapi', 'integration', 'receipts', 'server']
const financeAreas = ['cards', 'chart', 'editor', 'import', 'model', 'settings', 'shell', 'summary']
const webFolders = ['auth', 'diagnostics', 'finance', 'fonts', 'styles', 'ui', ...financeAreas.map(area => `finance/${area}`)]
const webRootFiles = ['App.tsx', 'main.tsx', 'routes.ts', 'vite-env.d.ts']

// Limpeza de execuções interrompidas depende destes nomes exatos (`-CleanupRun <id>`).
const legacyValues = {
  'scripts/integration/run.ps1': ['ez_expenses_probe', 'ez_rls_probe', 'EZ_RLS_PASSWORD', 'ez-finance-rls:', 'ez-finance-expenses:', 'ez-finance-monthly:', 'ez-finance-transactions:'],
  'scripts/integration/http-fixtures.ps1': ['ez-expense-a-', 'ez-expense-b-', 'EZ_EXPENSE_IDS', 'EZ_EXPENSE_DB_PASSWORD', 'EZ_EXPENSE_PUBLIC_KEY'],
  'api/internal/db/identity_integration_test.go': ['ez_rls_probe', 'EZ_RLS_PASSWORD'],
  'api/internal/integration/probe_helpers_integration_test.go': ['ez_expenses_probe'],
}

// O que entra aqui é pago em toda sessão. Antes de aumentar, veja se a regra cabe num lint ou teste.
export const instructionBudget = 2048

export function checkFolders(files) {
  const errors = []
  for (const file of files) {
    const go = /^api\/(.+)\/[^/]+\.go$/.exec(file)
    if (go && go[1] !== 'cmd/api' && !goPackages.some(name => go[1] === `internal/${name}`))
      errors.push(`${file}: pacote Go fora da estrutura (use cmd/api ou internal/{${goPackages.join(',')}})`)
    const web = /^web\/src\/(?:(.+)\/)?([^/]+)$/.exec(file)
    if (!web) continue
    const [, folder, name] = web
    if (folder ? !webFolders.includes(folder) : !webRootFiles.includes(name))
      errors.push(`${file}: fora da estrutura de web/src (use uma área existente, model/ para lógica pura ou ui/ para peça genérica)`)
  }
  return errors
}

export function checkNames(files) {
  return files.flatMap(file => {
    const name = path.posix.basename(file)
    if (/^web\/src\/.+\.tsx$/.test(file) && file !== 'web/src/main.tsx' && !/^[A-Z][A-Za-z0-9]*\.tsx$/.test(name))
      return [`${file}: componente em PascalCase`]
    if (/^web\/src\/.+\.ts$/.test(file) && !/^[a-z][A-Za-z0-9]*(\.d)?\.ts$/.test(name) && name !== 'vite-env.d.ts')
      return [`${file}: módulo em camelCase`]
    return []
  })
}

export function checkSqlManifest(files, manifest) {
  const listed = new Set(manifest.split(/\r?\n/).map(line => line.split('  ')[1]).filter(Boolean))
  return files
    .filter(file => /^supabase\/(migrations|tests)\/.+/.test(file) && !listed.has(file.slice('supabase/'.length)))
    .map(file => `${file}: sem hash em supabase/SHA256SUMS (migration nova entra no manifesto; as existentes não mudam)`)
}

export function checkLegacyValues(read) {
  return Object.entries(legacyValues).flatMap(([file, values]) => {
    const text = read(file) ?? ''
    return values.filter(value => !text.includes(value)).map(value => `${file}: valor legado "${value}" sumiu`)
  })
}

// Links relativos em Markdown e menções a `docs/*.md` em código precisam apontar para algo que existe.
export function checkLinks(file, text, exists) {
  const targets = file.endsWith('.md')
    ? [...text.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)]
        .map(([, target]) => target)
        .filter(target => !/^[a-z]+:/i.test(target))
        .map(target => path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURI(target))))
    : [...text.matchAll(/\bdocs\/[\w/-]+\.md\b/g)].map(([target]) => target)
  return [...new Set(targets)].filter(target => !exists(target)).map(target => `${file}: referência quebrada para ${target}`)
}

export function checkBudget(text) {
  const bytes = Buffer.byteLength(text.replaceAll('\r\n', '\n'))
  return bytes > instructionBudget
    ? [`AGENTS.md: ${bytes} bytes, limite ${instructionBudget}. Troque prosa por lint ou teste antes de aumentar o limite.`]
    : []
}

function main() {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const git = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
  if (git.status !== 0) throw new Error(`git ls-files falhou:\n${git.stderr}`)
  const exists = file => existsSync(path.join(root, file))
  const read = file => (exists(file) ? readFileSync(path.join(root, file), 'utf8') : undefined)
  const files = [...new Set(git.stdout.split('\n').filter(Boolean))].filter(exists)
  const linked = files.filter(
    file => /\.(md|mjs|js|ts|tsx|css|go|ps1|ya?ml|toml)$|(^|\/)(Dockerfile|Makefile)$/.test(file) && !/(\.test\.mjs|package-lock\.json)$/.test(file),
  )
  const errors = [
    ...checkFolders(files),
    ...checkNames(files),
    ...checkSqlManifest(files, read('supabase/SHA256SUMS') ?? ''),
    ...checkLegacyValues(read),
    ...linked.flatMap(file => checkLinks(file, read(file), exists)),
    ...checkBudget(read('AGENTS.md') ?? ''),
  ]
  if (errors.length) {
    console.error(`Estrutura do repositório:\n${errors.map(error => `  ${error}`).join('\n')}`)
    process.exit(1)
  }
  console.log(`Estrutura do repositório: OK (${files.length} arquivos).`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
