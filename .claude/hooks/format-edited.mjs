// PostToolUse (Edit/Write/MultiEdit): formata e corrige só o arquivo editado.
// .go → gofmt -w; web/ → prettier --write e, em JS/TS, eslint --fix.
// O que o eslint não corrige volta para o agente (exit 2 + stderr); o resto sai em silêncio.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { hookInput, projectRoot, formatFailure, run, tail } from './shared.mjs'

const input = await hookInput()
const file = input?.tool_input?.file_path
if (typeof file !== 'string' || !existsSync(file)) process.exit(0)

const root = projectRoot(input)
const web = path.join(root, 'web')
const absolute = path.resolve(root, file)
const relative = path.relative(root, absolute).split(path.sep).join('/')
if (relative.startsWith('..')) process.exit(0)

if (relative.endsWith('.go')) {
  const result = run('gofmt', ['-w', absolute], root)
  if (result.status !== 0) fail(`gofmt falhou em ${relative}:\n${tail(result.output)}`)
  process.exit(0)
}

if (!relative.startsWith('web/') || relative.startsWith('web/node_modules/')) process.exit(0)
const prettier = path.join(web, 'node_modules', 'prettier', 'bin', 'prettier.cjs')
const eslint = path.join(web, 'node_modules', 'eslint', 'bin', 'eslint.js')
if (!existsSync(prettier)) process.exit(0) // sem npm ci em web/, não há o que rodar.

// --ignore-unknown: arquivos sem parser e os da .prettierignore passam sem erro.
const formatted = run(process.execPath, [prettier, '--write', '--ignore-unknown', '--log-level=warn', absolute], web)
if (formatted.status !== 0) fail(`Prettier falhou em ${relative} (provável erro de sintaxe):\n${formatFailure(formatted.output)}`)

if (/\.(?:[cm]?[jt]sx?)$/.test(relative) && existsSync(eslint)) {
  const result = run(process.execPath, [eslint, '--fix', '--no-warn-ignored', '--max-warnings=0', absolute], web)
  if (result.status !== 0) fail(`ESLint ainda acusa problemas em ${relative} após --fix:\n${tail(result.output)}`)
}

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(2)
}
