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
// são .exe e resolvem pelo PATH normalmente.
export function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? String(result.error) : ''}`
  return { status: result.error ? 1 : result.status, output }
}

// Últimas linhas, sem cores ANSI: o bastante para o agente achar a falha sem inundar o contexto.
export function tail(output, lines = 60) {
  // eslint-disable-next-line no-control-regex -- remove sequências ANSI (ESC [ ... m)
  const clean = output.replace(/\u001b\[[0-9;]*m/g, '').trimEnd()
  return clean.split(/\r?\n/).slice(-lines).join('\n')
}
