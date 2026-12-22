// PreToolUse (Edit/Write/MultiEdit): bloqueia alterações em supabase/migrations/ e supabase/tests/ (regra 4 do AGENTS.md).
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { hookInput, projectRoot } from './shared.mjs'

// Sem diferenciar maiúsculas: no Windows e no macOS, `Supabase/Tests` é o mesmo diretório.
const PROTECTED = /^supabase\/(?:migrations|tests)(?:\/|$)/i

// Devolve a mensagem de bloqueio, ou undefined se o caminho é livre.
export function checkPath(file, root) {
  if (typeof file !== 'string' || !file) return undefined
  const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join('/')
  if (!PROTECTED.test(relative)) return undefined
  return (
    `Bloqueado: ${relative} é protegido. Nunca edite, crie nem renomeie arquivos em supabase/migrations/ ` +
    'ou supabase/tests/ (regra 4 do AGENTS.md: os hashes ficam em SHA256SUMS). Peça ao usuário se a tarefa exige isso.'
  )
}

async function main() {
  const input = await hookInput()
  const message = checkPath(input?.tool_input?.file_path, projectRoot(input))
  if (!message) process.exit(0)
  process.stderr.write(`${message}\n`)
  process.exit(2)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main()
