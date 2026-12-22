// Decide quais jobs do Check precisam rodar para um diff e, nos workflows de deploy, se há o
// que publicar (`deploy`) e se há migrations a aplicar (`migrations`).
// Regra de segurança: arquivo que nenhuma regra conhece liga tudo; só o que está
// explicitamente listado como documentação não dispara nada.
//
// Uso no CI:
//   node scripts/ci-changes.mjs --base <sha> --head <sha>   (diff entre os dois commits)
//   node scripts/ci-changes.mjs --all                        (liga tudo)
// Escreve `job=true|false` em $GITHUB_OUTPUT e imprime o resultado.
import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const jobs = ['go', 'web', 'repo', 'windows', 'security', 'container', 'deploy', 'migrations']

// Arquivos que só documentam: não disparam nenhum job (o gitleaks e o commitlint rodam sempre).
const docs = [
  /^docs\//,
  /^assets\/readme\//,
  /^\.claude\/(?!hooks\/)/,
  /^\.github\/(pull_request_template\.md|CODEOWNERS)$/,
  // Markdown, menos em web/ (lá o Prettier confere) e no código Go (pode entrar por go:embed).
  /^(?!web\/|api\/(cmd|internal)\/)(.*\/)?[^/]+\.md$/,
]

// Contexto do build da imagem, espelhando a lista de permissão do .dockerignore.
const imageWeb = /^web\/(package\.json|package-lock\.json|index\.html|vite\.config\.ts|tsconfig\.json|public\/|src\/)/
const testFile = /(_test\.go|\.test\.tsx?)$/

// Primeira regra que casa decide. A ordem vai do mais específico ao mais geral.
const rules = [
  // Mudam o próprio gate ou a forma de rodá-lo: tudo.
  [/^(Makefile|\.gitattributes|\.github\/workflows\/check\.yml|scripts\/ci-changes\.mjs)$/, jobs],
  // O workflow de produção é disparado à mão: mudá-lo não precisa republicar staging.
  [/^\.github\/workflows\/deploy-(staging|environment)\.yml$/, ['repo', 'deploy']],
  [/^\.github\//, ['repo']],
  [/^\.claude\/hooks\//, ['repo']],

  [/^api\/tools\.(mod|sum)$/, ['go', 'security']],
  [/^api\/go\.(mod|sum)$/, ['go', 'security', 'container', 'deploy']],
  [/^api\/(internal\/integration\/|.*_test\.go$)/, ['go', 'windows']],
  // Serve a web e define a CSP: o job web-browser confere os dois juntos.
  [/^api\/internal\/server\/web[^/]*\.go$/, ['go', 'web', 'windows', 'security', 'container', 'deploy']],
  [/^api\/(cmd|internal)\/.*\.go$/, ['go', 'windows', 'security', 'container', 'deploy']],
  // Qualquer outro arquivo do código pode entrar no binário (go:embed).
  [/^api\/(cmd|internal)\//, ['go', 'container', 'deploy']],
  // CA do banco copiada para a imagem.
  [/^api\/certs\//, ['container', 'deploy']],
  [/^api\//, ['go']],

  [/^web\/package(-lock)?\.json$/, ['web', 'security', 'container', 'deploy']],
  [/^web\/tests\/(e2e|runners)\//, ['web', 'repo']],
  [/^web\/tests\//, ['web']],
  [file => imageWeb.test(file) && !testFile.test(file), ['web', 'container', 'deploy']],
  [/^web\//, ['web']],

  [/^scripts\/smoke-container\.mjs$/, ['repo', 'windows', 'container', 'deploy']],
  [/^scripts\/scan-image\.mjs$/, ['repo', 'windows', 'container']],
  [/^scripts\/(check-go-coverage|summarize-go-tests)\.ps1$/, ['go', 'repo', 'windows']],
  [/^scripts\//, ['repo', 'windows']],

  [/^supabase\/migrations\//, ['repo', 'deploy', 'migrations']],
  [/^supabase\//, ['repo']],
  [/^contracts\//, ['go', 'web', 'repo']],
  // O CLI do Supabase fixado na raiz aplica as migrations no deploy.
  [/^package(-lock)?\.json$/, ['repo', 'deploy']],
  [/^(Dockerfile|\.dockerignore)$/, ['container', 'deploy']],
]

const matches = (pattern, file) => (typeof pattern === 'function' ? pattern(file) : pattern.test(file))

export function classify(files) {
  const result = Object.fromEntries(jobs.map(job => [job, false]))
  for (const file of files) {
    if (docs.some(pattern => pattern.test(file))) continue
    const rule = rules.find(([pattern]) => matches(pattern, file))
    for (const job of rule ? rule[1] : jobs) result[job] = true
  }
  return result
}

export const everything = () => Object.fromEntries(jobs.map(job => [job, true]))

function changedFiles(base, head) {
  if (!base || /^0+$/.test(base) || !head) return null
  const diff = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--name-only', '--no-renames', base, head], {
    encoding: 'utf8',
  })
  if (diff.status !== 0) {
    console.warn(`git diff ${base} ${head} falhou; rodando tudo.\n${diff.stderr}`)
    return null
  }
  return diff.stdout.split('\n').filter(Boolean)
}

function main(argv) {
  const arg = name => {
    const index = argv.indexOf(name)
    return index === -1 ? '' : (argv[index + 1] ?? '')
  }
  const files = argv.includes('--all') ? null : changedFiles(arg('--base'), arg('--head'))
  const result = files ? classify(files) : everything()
  if (files) console.log(`Arquivos alterados (${files.length}):\n${files.map(file => `  ${file}`).join('\n')}`)
  console.log(`Jobs: ${JSON.stringify(result)}`)
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, jobs.map(job => `${job}=${result[job]}\n`).join(''))
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2))
