// Guardas de segurança de workflows, imagem e repositório: `node --test scripts/repo-guards.test.mjs`
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { X509Certificate, createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n')
const workflows = ['check.yml', 'integration.yml', 'deploy-environment.yml']
const deploy = read('.github/workflows/deploy-environment.yml')

// Os blocos bash rodam de verdade aqui. No Windows, o `bash` do PATH pode ser o do WSL, que não recebe
// as variáveis de ambiente nem os caminhos daqui: usa o do Git for Windows, na raiz da instalação do git.
function findBash() {
  if (process.platform !== 'win32') return 'bash'
  // <raiz>/<mingw64|ucrt64|clangarm64>/libexec/git-core
  const { stdout } = spawnSync('git', ['--exec-path'], { encoding: 'utf8' })
  const file = stdout ? path.resolve(stdout.trim(), '../../../bin/bash.exe') : ''
  return file && existsSync(file) ? file : null
}
const bashPath = findBash()
const skip = bashPath ? false : 'Git Bash não encontrado na instalação do git'

// Corpo do `run: |` do passo com o nome dado, sem a indentação do YAML.
function runBlock(name) {
  const step = deploy.split(/^ {6}- /m).find(text => text.includes(`name: ${name}\n`))
  assert(step, `Passo ausente: ${name}`)
  const body = step.split(/^ {8}run: \|\n/m)[1]
  assert(body, `Passo sem bloco run: ${name}`)
  const lines = []
  for (const line of body.split('\n')) {
    if (line && !line.startsWith(' '.repeat(10))) break
    lines.push(line.slice(10))
  }
  return lines.join('\n')
}

function bash(script, { cwd = root, env = {} } = {}) {
  return spawnSync(bashPath, ['-e', '-o', 'pipefail', '-c', script], { cwd, encoding: 'utf8', env: { ...process.env, ...env } })
}

function job(name) {
  const text = deploy.split(new RegExp(`^ {2}${name}:\\n`, 'm'))[1]
  assert(text, `Job ausente: ${name}`)
  return text.split(/^ {2}[a-z-]+:\n/m)[0]
}

test('Cloud Run com limites explícitos', () => {
  for (const flag of ['--timeout 30', '--concurrency 80', '--memory 512Mi', '--cpu 1']) {
    assert.match(deploy, new RegExp(`${flag}(\\s|$)`, 'm'), flag)
  }
})

test('DATABASE_URL usa uma versão explícita, validada antes de qualquer deploy', () => {
  assert.doesNotMatch(deploy, /:latest/)
  assert.match(deploy, /DATABASE_URL=ez-database-url-\$ENVIRONMENT:\$DATABASE_URL_SECRET_VERSION/)
  const step = 'Exigir a versão do segredo DATABASE_URL'
  for (const name of ['migrate', 'deploy']) {
    const text = job(name)
    assert.match(text, /DATABASE_URL_SECRET_VERSION: \$\{\{ vars\.DATABASE_URL_SECRET_VERSION \}\}/, name)
    // Primeiro passo do job: nada roda antes dele.
    assert(text.split(/^ {6}- /m)[1].includes(step), `${name}: a validação deve ser o primeiro passo`)
  }
})

test('versão do segredo precisa ser inteiro positivo', { skip }, () => {
  const script = runBlock('Exigir a versão do segredo DATABASE_URL')
  const run = value => bash(script, { env: { DATABASE_URL_SECRET_VERSION: value, ENVIRONMENT: 'staging' } })
  for (const value of ['1', '27']) assert.equal(run(value).status, 0, value)
  for (const value of ['', '0', '01', '-1', '1.5', 'latest', '1 2', '1\nx']) {
    const result = run(value)
    assert.notEqual(result.status, 0, JSON.stringify(value))
    assert.match(result.stdout + result.stderr, /DATABASE_URL_SECRET_VERSION/)
  }
})

test('a tag candidate é removida ao final, só se o deploy tentou criá-la', () => {
  const create = runBlock('Criar a revisão candidata sem tráfego')
  // O marcador vem antes do gcloud: cobre falha no deploy ou na leitura da revisão.
  assert(create.indexOf('CANDIDATE_ATTEMPTED=true') < create.indexOf('gcloud run deploy'))
  assert(create.indexOf('CANDIDATE_ATTEMPTED=true') >= 0)
  assert.match(deploy, /name: Remover a tag candidate\n {8}if: always\(\) && env\.CANDIDATE_ATTEMPTED == 'true'\n/)
})

// gcloud falso: a tag existe enquanto o arquivo de estado existir.
function cleanup({ tagged, describeFails = false, removeFails = false, ineffective = false }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'candidate-'))
  try {
    if (tagged) writeFileSync(path.join(dir, 'tag'), '')
    const fake = `gcloud() {
      echo "$*" >> calls
      case "$*" in
        *"services describe"*) [ "$DESCRIBE_FAILS" = 1 ] && return 1; [ -f tag ] && echo 'candidate;candidate' || echo '';;
        *"--remove-tags candidate"*) [ "$REMOVE_FAILS" = 1 ] && return 1; [ "$INEFFECTIVE" = 1 ] || rm -f tag;;
        *) return 9;;
      esac
    }`
    const result = bash(`${fake}\n${runBlock('Remover a tag candidate')}`, {
      cwd: dir,
      env: {
        SERVICE: 's', PROJECT: 'p', REGION: 'r',
        DESCRIBE_FAILS: describeFails ? '1' : '0',
        REMOVE_FAILS: removeFails ? '1' : '0',
        INEFFECTIVE: ineffective ? '1' : '0',
      },
    })
    const calls = readFileSync(path.join(dir, 'calls'), 'utf8')
    return { status: result.status, output: result.stdout + result.stderr, removed: calls.includes('--remove-tags') }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('limpeza da tag candidate', { skip }, () => {
  assert.deepEqual([cleanup({ tagged: true }).status, cleanup({ tagged: true }).removed], [0, true])
  assert.deepEqual([cleanup({ tagged: false }).status, cleanup({ tagged: false }).removed], [0, false])
  for (const failure of [{ describeFails: true }, { removeFails: true }, { ineffective: true }]) {
    const result = cleanup({ tagged: true, ...failure })
    assert.notEqual(result.status, 0, JSON.stringify(failure))
    assert.match(result.output, /::error::/, JSON.stringify(failure))
  }
})

test('o job de migrations recusa SQL fora do SHA256SUMS', { skip }, () => {
  const script = runBlock('Conferir os hashes das migrations')
  const dir = mkdtempSync(path.join(tmpdir(), 'sums-'))
  try {
    mkdirSync(path.join(dir, 'migrations'))
    mkdirSync(path.join(dir, 'tests'))
    const put = (file, text) => writeFileSync(path.join(dir, file), text)
    const line = (file, text) => `${createHash('sha256').update(text).digest('hex')}  ${file}\n`
    put('migrations/1.sql', 'select 1;\n')
    put('tests/1.sql', 'select 2;\n')
    const manifest = line('migrations/1.sql', 'select 1;\n') + line('tests/1.sql', 'select 2;\n')
    put('SHA256SUMS', manifest)
    const run = () => bash(script, { cwd: dir }).status
    assert.equal(run(), 0)

    for (const extra of ['migrations/2.sql', 'tests/x.SQL']) {
      put(extra, 'drop table x;\n')
      assert.notEqual(run(), 0, extra)
      rmSync(path.join(dir, extra))
    }
    put('SHA256SUMS', manifest + line('migrations/ausente.sql', 'x'))
    assert.notEqual(run(), 0, 'arquivo listado e ausente')
    put('SHA256SUMS', manifest)
    put('migrations/1.sql', 'select 3;\n')
    assert.notEqual(run(), 0, 'conteúdo alterado')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('no Check, a agenda e o disparo manual não cancelam o push na main', () => {
  const block = read('.github/workflows/check.yml').split(/^concurrency:\n/m)[1].split(/^\S/m)[0]
  assert.match(block, /^ {2}cancel-in-progress: true$/m)
  const template = /^ {2}group: (.+)$/m.exec(block)[1]
  const group = (event, ref) => {
    const values = { 'github.workflow': 'Check', 'github.event_name': event, 'github.ref': ref }
    return template.replace(/\$\{\{ (\S+) \}\}/g, (_, name) => {
      assert(name in values, `Expressão desconhecida no grupo: ${name}`)
      return values[name]
    })
  }
  const main = 'refs/heads/main'
  const groups = ['push', 'schedule', 'workflow_dispatch'].map(event => group(event, main))
  assert.equal(new Set(groups).size, groups.length, groups.join(', '))
  // Em PR, um grupo por PR: o commit novo cancela a execução do anterior, e só dele.
  assert.notEqual(group('pull_request', 'refs/pull/1/merge'), group('pull_request', 'refs/pull/2/merge'))
})

test('no Deploy staging, só quem publica entra na fila do deploy', () => {
  const staging = read('.github/workflows/deploy-staging.yml')
  const concurrency = staging.split(/^concurrency:\n/m)[1].split(/^\S/m)[0]
  assert.match(concurrency, /^ {2}cancel-in-progress: false$/m)
  const group = /group: >-\n\s+\$\{\{([\s\S]+?)\}\}/.exec(concurrency)[1]
  const condition = /^ {4}if: >-\n([\s\S]+?)^ {4}\S/m.exec(staging.split(/^ {2}source:\n/m)[1])[1]
  // As duas expressões usam só operadores e literais que valem igual em JavaScript.
  const format = (text, value) => text.replace('{0}', value)
  const evaluate = (expression, github) => new Function('github', 'format', `return (${expression})`)(github, format)
  const run = (id, event, changes = {}) => ({
    event_name: 'workflow_run',
    repository: 'dono/repo',
    run_id: id,
    event: { workflow_run: { event, conclusion: 'success', head_repository: { full_name: 'dono/repo' }, ...changes } },
  })
  const publishes = [
    run(1, 'push'),
    { event_name: 'workflow_dispatch', repository: 'dono/repo', run_id: 2, event: { workflow_run: {} } },
  ]
  const skipped = [
    run(3, 'schedule'),
    run(4, 'schedule'),
    run(5, 'workflow_dispatch'),
    run(6, 'push', { conclusion: 'failure' }),
    run(7, 'push', { conclusion: 'cancelled' }),
    run(8, 'push', { head_repository: { full_name: 'outro/repo' } }),
  ]
  for (const github of publishes) {
    assert.equal(evaluate(condition, github), true)
    assert.equal(evaluate(group, github), 'deploy-staging')
  }
  for (const github of skipped) {
    assert.equal(evaluate(condition, github), false)
    assert.equal(evaluate(group, github), `deploy-staging-pulado-${github.run_id}`)
  }
})

test('a credencial de migrations só chega ao CLI pelo script que a separa', () => {
  const migrate = job('migrate')
  assert.doesNotMatch(deploy, /--db-url/)
  assert.equal(migrate.match(/secrets\.MIGRATIONS_DATABASE_URL/g).length, 2)
  assert.deepEqual(
    [...migrate.matchAll(/run: node scripts\/push-migrations\.mjs (\S+)/g)].map(([, mode]) => mode),
    ['--dry-run', '--yes'],
  )
})

test('npm ci nos workflows nunca roda scripts de instalação', () => {
  for (const name of workflows) {
    for (const [command] of read(`.github/workflows/${name}`).matchAll(/npm ci\b.*$/gm)) {
      assert.match(command, /--ignore-scripts/, `${name}: ${command}`)
    }
  }
})

test('o job com a credencial do banco não usa cache npm nem telemetria', () => {
  const text = job('migrate')
  assert.doesNotMatch(text, /cache: npm|cache-dependency-path/)
  assert.match(text, /package-manager-cache: false/)
  assert.match(text, /SUPABASE_TELEMETRY_DISABLED: '1'/)
})

test('Dockerfile sem frontend em tag móvel e com toda base fixada por digest', () => {
  const dockerfile = read('Dockerfile')
  assert.doesNotMatch(dockerfile, /^#\s*syntax\s*=(?!.*@sha256:)/m)
  for (const [from] of dockerfile.matchAll(/^FROM .*$/gm)) assert.match(from, /@sha256:[0-9a-f]{64}/, from)
  assert.match(dockerfile, /^COPY api\/certs\/supabase-ca\.crt \/app\/certs\/supabase-ca\.crt$/m)
  assert.match(read('.dockerignore'), /^!api\/certs\/supabase-ca\.crt$/m)
})

test('a CA do banco é a raiz pública do Supabase', () => {
  const pem = read('api/certs/supabase-ca.crt')
  assert.equal(pem.match(/BEGIN /g).length, 1)
  assert.doesNotMatch(pem, /PRIVATE/)
  const certificate = new X509Certificate(pem)
  assert.equal(certificate.ca, true)
  assert.match(certificate.subject, /CN=Supabase Root 2021 CA/)
  assert.equal(
    certificate.fingerprint256,
    '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA',
  )
})

test('credenciais e chaves são ignoradas sem esconder arquivo versionado', () => {
  for (const file of ['gha-creds-abc123.json', 'sub/chave.pem', 'sub/server.key']) {
    assert.equal(spawnSync('git', ['check-ignore', '-q', '--no-index', file], { cwd: root }).status, 0, file)
  }
  const hidden = spawnSync('git', ['ls-files', '-ci', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  assert.equal(hidden.stdout.trim(), '')
})

test('o oasdiff segue em WARN e só ignora o limite de 500 da descrição', () => {
  assert.match(
    read('.github/workflows/check.yml'),
    /breaking --fail-on WARN --allow-external-refs=false \\\n\s+--err-ignore scripts\/oasdiff-err-ignore\.txt/,
  )
  const entries = read('scripts/oasdiff-err-ignore.txt').split('\n').filter(line => line && !line.startsWith('#'))
  const change = "the `description` request property's maxLength was set to `500`"
  assert.deepEqual(
    entries,
    ['POST /v1/expenses', 'POST /v1/incomes', 'PUT /v1/transactions/{id}'].map(route => `${route} ${change}`),
  )
})
