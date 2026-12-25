// Stop: roda o gate rápido só do que mudou na árvore de trabalho e devolve as falhas ao agente.
// web/ → format:check, lint, tsc e vitest (sem cobertura nem build; o `make ci-web` completo é o gate final).
// api/ .go → gofmt -l e go vet/test. contracts/scripts/supabase/.claude/hooks → scripts/check-repo.ps1.
// Qualquer arquivo → scripts/check-structure.mjs (pastas, nomes, links, manifesto SQL).
// Sem mudanças, sai na hora. Para não prender o agente em laço, se o gate já falhou
// para exatamente este mesmo estado da árvore, deixa parar (o agente não mudou nada desde então).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { formatFailure, hookInput, projectRoot, run } from './shared.mjs'

// Linhas do `git status --porcelain`: [{ code, file }].
export function parseStatus(stdout) {
  return stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map(line => ({
      code: line.slice(0, 2),
      file: line
        .slice(3)
        .replace(/^.* -> /, '')
        .replace(/^"|"$/g, ''),
    }))
}

export function classifyChangedFiles(files) {
  const go = files.filter(file => (file.endsWith('.go') && file.startsWith('api/')) || /^api\/go\.(mod|sum)$/.test(file))
  return {
    web: files.some(file => file.startsWith('web/')),
    go,
    repo: files.some(file => /^(?:contracts|scripts|supabase)\//.test(file) || file.startsWith('.claude/hooks/')),
  }
}

// Inclui o conteúdo dos arquivos não rastreados: `git diff HEAD` não os enxerga.
export function computeFingerprint(root, statusStdout, diff) {
  const hash = createHash('sha256').update(statusStdout).update('\0').update(diff)
  for (const { code, file } of parseStatus(statusStdout)) {
    if (code !== '??') continue
    hash.update('\0').update(file).update('\0')
    try {
      hash.update(createHash('sha256').update(readFileSync(path.join(root, file))).digest())
    } catch {
      hash.update('<ilegível>')
    }
  }
  return hash.digest('hex')
}

// Só scripts do package.json: `npm --prefix web exec` mantém a raiz como diretório atual, e o tsc não acha o tsconfig.
export const WEB_STEPS = [
  ['npm', ['--prefix', 'web', 'run', 'format:check']],
  ['npm', ['--prefix', 'web', 'run', 'lint']],
  ['npm', ['--prefix', 'web', 'run', 'typecheck']],
  ['npm', ['--prefix', 'web', 'test']],
]

const GO_STEPS = [
  ['vet', './...'],
  ['vet', '-tags=integration', './...'],
  ['test', '-tags=integration', '-run', '^$', './...'],
  ['test', './...'],
]

async function main() {
  const input = await hookInput()
  const root = projectRoot(input)

  const status = run('git', ['-c', 'core.quotepath=false', 'status', '--porcelain', '--untracked-files=all'], root)
  if (status.status !== 0) process.exit(0)
  const changed = parseStatus(status.stdout).map(entry => entry.file)
  if (changed.length === 0) process.exit(0)
  const { web, go, repo } = classifyChangedFiles(changed)

  const diff = run('git', ['diff', 'HEAD'], root).stdout
  const fingerprint = computeFingerprint(root, status.stdout, diff)
  const rev = run('git', ['rev-parse', '--git-path', 'claude-stop-gate'], root)
  if (rev.status !== 0 || !rev.stdout.trim()) process.exit(0)
  const marker = path.resolve(root, rev.stdout.trim())
  if (input?.stop_hook_active && existsSync(marker) && readFileSync(marker, 'utf8') === fingerprint) process.exit(0)

  const failures = []
  const structure = run(process.execPath, ['scripts/check-structure.mjs'], root)
  if (structure.status !== 0) failures.push(formatFailure(structure.output))
  if (web) {
    for (const [command, args] of WEB_STEPS) {
      const result = run(command, args, root)
      if (result.status !== 0) {
        failures.push(`${command} ${args.join(' ')} falhou:\n${formatFailure(result.output)}`)
        break
      }
    }
  }
  if (go.length > 0) {
    const files = go.filter(file => file.endsWith('.go') && existsSync(path.join(root, file)))
    const unformatted = files.length > 0 ? run('gofmt', ['-l', ...files], root).stdout.trim() : ''
    if (unformatted) failures.push(`gofmt -l acusa arquivos sem formatação:\n${unformatted}`)
    for (const args of GO_STEPS) {
      const result = run('go', ['-C', 'api', ...args], root)
      if (result.status !== 0) failures.push(`go ${args.join(' ')} falhou:\n${formatFailure(result.output)}`)
    }
  }
  if (repo) {
    const result = run('pwsh', ['-NoLogo', '-NoProfile', '-File', 'scripts/check-repo.ps1'], root)
    if (result.status !== 0) failures.push(`scripts/check-repo.ps1 falhou:\n${formatFailure(result.output)}`)
  }

  if (failures.length === 0) {
    rmSync(marker, { force: true })
    process.exit(0)
  }
  writeFileSync(marker, fingerprint)
  process.stderr.write(
    'Gate rápido falhou. Corrija antes de encerrar as falhas em arquivos que você criou ou alterou; ' +
      'falha em arquivo que você não tocou (ex.: rascunho não rastreado do usuário) relate ao usuário, sem editá-lo.' +
      `\n\n${failures.join('\n\n')}\n`,
  )
  process.exit(2)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main()
