// Gate incremental local: roda apenas os alvos do Makefile afetados pelos arquivos alterados.
// Reutiliza o classificador de scripts/ci-changes.mjs para manter a mesma regra do CI.
//
// Uso:
//   node scripts/check-changed.mjs                 (working tree + untracked)
//   node scripts/check-changed.mjs --base <ref>    (inclui diff <ref>...HEAD)
//   node scripts/check-changed.mjs --dry-run       (só imprime os alvos selecionados)
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { classify } from './ci-changes.mjs'

const targetMap = [
  ['go', 'ci-go'],
  ['web', 'ci-web'],
  ['repo', 'ci-repo'],
]

export function parseArgs(argv) {
  let dryRun = false
  let base = ''
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--base') {
      const value = argv[i + 1]
      if (!value || value.startsWith('--')) {
        throw new Error('Uso: --base <ref>')
      }
      base = value
      i++
    } else {
      throw new Error(`Argumento desconhecido: ${arg}`)
    }
  }
  return { dryRun, base }
}

export function parseStatusPorcelain(output) {
  const files = []
  for (const rawLine of output.split(/\r?\n/)) {
    if (rawLine.length < 4) continue
    const code = rawLine.slice(0, 2)
    const entry = rawLine.slice(3)
    if ((code.includes('R') || code.includes('C')) && entry.includes(' -> ')) {
      for (const part of entry.split(' -> ')) {
        if (part) files.push(part.replaceAll('\\', '/'))
      }
    } else if (entry) {
      files.push(entry.replaceAll('\\', '/'))
    }
  }
  return [...new Set(files)]
}

export function parseDiffNames(output) {
  return [...new Set(output.split(/\r?\n/).map(line => line.trim().replaceAll('\\', '/')).filter(Boolean))]
}

export function mergeFiles(...lists) {
  return [...new Set(lists.flat().filter(Boolean))]
}

export function selectTargets(files) {
  const result = classify(files)
  return targetMap.filter(([job]) => result[job]).map(([, target]) => target)
}

function runGit(args) {
  const res = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { encoding: 'utf8' })
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} falhou (exit ${res.status}):\n${res.stderr}`)
  }
  return res.stdout
}

function main(argv) {
  const { dryRun, base } = parseArgs(argv)
  const workingTree = parseStatusPorcelain(runGit(['status', '--porcelain', '--untracked-files=all']))
  const fromBase = base ? parseDiffNames(runGit(['diff', '--name-only', `${base}...HEAD`])) : []
  const files = mergeFiles(workingTree, fromBase)
  const targets = selectTargets(files)

  if (files.length === 0) {
    console.log('Nenhum arquivo alterado; nada a executar.')
    return
  }

  console.log(`Arquivos alterados (${files.length}):\n${files.map(file => `  ${file}`).join('\n')}`)

  if (targets.length === 0) {
    console.log('Nenhum alvo local afetado; nada a executar.')
    return
  }

  console.log(`Alvos selecionados: ${targets.join(' ')}`)
  if (dryRun) return

  const res = spawnSync('make', targets, { stdio: 'inherit' })
  if (res.error) throw res.error
  if (res.status !== 0) process.exit(res.status ?? 1)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2))
