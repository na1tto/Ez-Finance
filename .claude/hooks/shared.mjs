// Utilitários dos hooks do Claude Code: leitura do JSON de entrada e execução de comandos.
import { spawnSync } from 'node:child_process'

export async function hookInput() {
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function projectRoot(input) {
  return process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd()
}

// Roda sem shell (argumentos não passam por interpretação). No Windows, `make`, `go` e `gofmt`
// são .exe e resolvem pelo PATH; `npm` é .cmd, por isso o nome muda.
export function run(command, args, cwd) {
  const exe = command === 'npm' && process.platform === 'win32' ? 'npm.cmd' : command
  const result = spawnSync(exe, args, {
    cwd,
    encoding: 'utf8',
    shell: exe.endsWith('.cmd'),
    env: { ...process.env, FORCE_COLOR: '0' },
  })
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  const error = result.error ? String(result.error) : ''
  return { status: result.error ? 1 : result.status, stdout, stderr: `${stderr}${error}`, output: `${stdout}${stderr}${error}` }
}

// Sequências ANSI de cor (ESC [ ... m).
const ANSI = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g')

function clean(output) {
  return output.replace(ANSI, '').trimEnd()
}

// Últimas linhas, sem cores ANSI.
export function tail(output, lines = 60) {
  return clean(output).split(/\r?\n/).slice(-lines).join('\n')
}

const ERROR_LINE = /\bFAIL\b|Error|error TS|✖|×/

// Até `maxLines` linhas: com saída maior, prioriza as linhas de erro (com a linha seguinte de contexto);
// sem nenhuma, devolve início + fim. Evita que a tabela de cobertura esconda o erro real.
export function formatFailure(output, maxLines = 60) {
  const lines = clean(output).split(/\r?\n/)
  if (lines.length <= maxLines) return lines.join('\n')
  const keep = new Set()
  lines.forEach((line, index) => {
    if (ERROR_LINE.test(line)) {
      keep.add(index)
      if (index + 1 < lines.length) keep.add(index + 1)
    }
  })
  const picked = [...keep].sort((a, b) => a - b)
  if (picked.length === 0) {
    const head = Math.ceil(maxLines / 3)
    const rest = maxLines - head
    return [...lines.slice(0, head), `… (${lines.length - maxLines} linhas omitidas) …`, ...lines.slice(-rest)].join('\n')
  }
  const out = []
  let previous = -1
  for (const index of picked.slice(0, maxLines)) {
    if (previous >= 0 && index > previous + 1) out.push('…')
    out.push(lines[index])
    previous = index
  }
  if (picked.length > maxLines) out.push(`… (${picked.length - maxLines} linhas de erro omitidas) …`)
  return out.join('\n')
}
