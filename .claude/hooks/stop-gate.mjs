// Stop: roda o gate rápido só do que mudou na árvore de trabalho e devolve as falhas ao agente.
// web/ alterado → make ci-web. Go alterado → gofmt -l nos arquivos e go vet/test em api/.
// Sem mudanças relevantes, sai na hora. Para não prender o agente em laço, se o gate já falhou
// para exatamente este mesmo estado da árvore, deixa parar (o agente não mudou nada desde então).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { hookInput, projectRoot, run, tail } from './shared.mjs'

const input = await hookInput()
const root = projectRoot(input)

const status = run('git', ['status', '--porcelain', '--untracked-files=all'], root)
if (status.status !== 0) process.exit(0)
const changed = status.output
  .split(/\r?\n/)
  .filter(Boolean)
  .map(line =>
    line
      .slice(3)
      .replace(/^.* -> /, '')
      .replace(/^"|"$/g, ''),
  )
const web = changed.some(file => file.startsWith('web/') || file === 'Makefile')
const go = changed.filter(file => file.endsWith('.go') || /^api\/go\.(mod|sum)$/.test(file))
if (!web && go.length === 0) process.exit(0)

const diff = run('git', ['diff', 'HEAD'], root).output
const fingerprint = createHash('sha256').update(status.output).update(diff).digest('hex')
const marker = path.resolve(root, run('git', ['rev-parse', '--git-path', 'claude-stop-gate'], root).output.trim())
if (input?.stop_hook_active && existsSync(marker) && readFileSync(marker, 'utf8') === fingerprint) process.exit(0)

const failures = []
if (web) {
  const result = run('make', ['ci-web'], root)
  if (result.status !== 0) failures.push(`make ci-web falhou:\n${tail(result.output)}`)
}
if (go.length > 0) {
  const files = go.filter(file => file.endsWith('.go') && existsSync(path.join(root, file)))
  const unformatted = files.length > 0 ? run('gofmt', ['-l', ...files], root).output.trim() : ''
  if (unformatted) failures.push(`gofmt -l acusa arquivos sem formatação:\n${unformatted}`)
  for (const args of [
    ['vet', './...'],
    ['test', './...'],
  ]) {
    const result = run('go', ['-C', 'api', ...args], root)
    if (result.status !== 0) failures.push(`go ${args.join(' ')} falhou:\n${tail(result.output)}`)
  }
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
